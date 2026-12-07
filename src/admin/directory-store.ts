/**
 * Portable `SiteSettingsTable`-backed Admin Mode stores:
 * - Directory profiles (`firstName`, `lastName`, `title`, and split `user-avatar:<hash>` blobs)
 * - Privacy-safe first-party usage ledger (`lastSeenAt` + 30-day rolling visits, throttled per account)
 * - Editable Invite email welcome note override
 *
 * All records live inside the existing `SiteSettingsTable` (`auth-kit/admin/cdk`), keeping profile
 * metadata compact while storing 160×160 cropped avatars in separate `user-avatar:<sha256>` items.
 */
import { createHash } from 'node:crypto';
import { SITE_SETTING, userAvatarSettingKey } from '../accounts/schema.js';
import type { SiteSettingsStore } from '../accounts/stores.js';
import { cleanProfileText, type AvatarMimeType } from '../shared/admin-types.js';
import { ACCOUNT_AUDIT_ACTIONS } from './audit-actions.js';
import { recordChange, type AuditLogStore } from './audit.js';

// ---- Directory Profiles & Cropped Avatars -------------------------------------------------------

export const AVATAR_CROP_SIZE_PX = 160;
export const MAX_AVATAR_DATA_URL_LENGTH = 65_536;
export const MAX_AVATAR_DECODED_BYTES = 49_152;

const AVATAR_DATA_URL_RE = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/;
const AVATAR_HASH_RE = /^[a-f0-9]{24}$/;
const MAX_NAME_LEN = 80;
const MAX_TITLE_LEN = 120;

export interface DirectoryProfile {
  readonly firstName: string;
  readonly lastName: string;
  readonly title: string;
  readonly email?: string;
  readonly avatarHash?: string;
  readonly avatarUpdatedAt?: string;
  readonly updatedAt?: string;
  readonly updatedBy?: string;
}

export type DirectoryProfileMap = Readonly<Record<string, DirectoryProfile>>;

export type AvatarValidationResult =
  | { readonly ok: true; readonly value: { readonly dataUrl: string; readonly mimeType: AvatarMimeType; readonly bytes: Uint8Array; readonly hash: string } | null }
  | { readonly ok: false; readonly error: string };

/** Computes the 24-character hex SHA-256 hash prefix identifying an avatar payload. */
export function computeAvatarHash(dataUrl: string): string {
  return createHash('sha256').update(dataUrl).digest('hex').slice(0, 24);
}

/** Strictly validates a cropped WebP/JPEG/PNG data URL (rejecting SVG, HTML, or oversized payloads). */
export function validateAvatarDataUrl(raw: unknown): AvatarValidationResult {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid photo payload.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) {
    return { ok: false, error: 'Headshot image is too large (max 48 KB after crop). Try another photo.' };
  }
  const m = AVATAR_DATA_URL_RE.exec(trimmed);
  if (!m) {
    return { ok: false, error: 'Headshot must be a cropped WebP, JPEG, or PNG data URL.' };
  }
  const mimeType = m[1] as AvatarMimeType;
  const bytes = Uint8Array.from(Buffer.from(m[2]!, 'base64'));
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_AVATAR_DECODED_BYTES) {
    return { ok: false, error: 'Headshot image is empty or exceeds the 48 KB size cap.' };
  }
  return {
    ok: true,
    value: { dataUrl: trimmed, mimeType, bytes, hash: computeAvatarHash(trimmed) },
  };
}

/** Builds a cache-busting internal avatar URL when a profile has a `avatarHash`. */
export function buildAvatarServeUrl(
  basePath: string,
  hash: string | undefined,
  updatedAt?: string,
): string | null {
  if (!hash || !AVATAR_HASH_RE.test(hash)) return null;
  const sep = basePath.includes('?') ? '&' : '?';
  const v = updatedAt ? `&v=${encodeURIComponent(updatedAt)}` : '';
  return `${basePath}${sep}h=${encodeURIComponent(hash)}${v}`;
}

function parseProfiles(raw: unknown): Record<string, DirectoryProfile> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, DirectoryProfile> = {};
  for (const [sub, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!sub || !value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const firstName = cleanProfileText(item.firstName, MAX_NAME_LEN);
    const lastName = cleanProfileText(item.lastName, MAX_NAME_LEN);
    const title = cleanProfileText(item.title, MAX_TITLE_LEN);
    const email = typeof item.email === 'string' && item.email.includes('@') ? item.email.trim().toLowerCase() : undefined;
    const avatarHash = typeof item.avatarHash === 'string' && AVATAR_HASH_RE.test(item.avatarHash) ? item.avatarHash : undefined;
    const avatarUpdatedAt = typeof item.avatarUpdatedAt === 'string' ? item.avatarUpdatedAt : undefined;
    const updatedAt = typeof item.updatedAt === 'string' ? item.updatedAt : undefined;
    const updatedBy = typeof item.updatedBy === 'string' ? item.updatedBy : undefined;
    if (!firstName && !lastName && !title && !avatarHash) continue;
    out[sub] = {
      firstName,
      lastName,
      title,
      ...(email !== undefined && { email }),
      ...(avatarHash !== undefined && { avatarHash }),
      ...(avatarUpdatedAt !== undefined && { avatarUpdatedAt }),
      ...(updatedAt !== undefined && { updatedAt }),
      ...(updatedBy !== undefined && { updatedBy }),
    };
  }
  return out;
}

export interface SetDirectoryProfileInput {
  sub: string;
  email?: string;
  firstName: string;
  lastName: string;
  title: string;
  avatarDataUrl?: string | null;
  removeAvatar?: boolean;
  actor: { sub: string; email?: string };
  now?: Date;
}

export interface DirectoryProfileStore {
  getAll(): Promise<DirectoryProfileMap>;
  getProfile(target: { sub?: string; email?: string }): Promise<DirectoryProfile | null>;
  getAvatarByHash(hash: string): Promise<{ readonly bytes: Uint8Array; readonly mimeType: AvatarMimeType; readonly dataUrl: string } | null>;
  setProfile(input: SetDirectoryProfileInput): Promise<DirectoryProfile>;
  setOwnProfile(input: SetDirectoryProfileInput): Promise<DirectoryProfile>;
}

export function createDirectoryProfileStore(options: {
  settings: SiteSettingsStore;
  auditLog: AuditLogStore;
  settingName?: string;
}): DirectoryProfileStore {
  const settingName = options.settingName ?? SITE_SETTING.peopleProfiles;

  async function upsertProfile(
    input: SetDirectoryProfileInput,
    auditAction: string,
  ): Promise<DirectoryProfile> {
    const sub = input.sub.trim();
    if (!sub) throw new Error('auth-kit: directory profile requires a target sub.');
    const now = input.now ?? new Date();
    const nowIso = now.toISOString();
    const email = cleanProfileText(input.email, 254).toLowerCase() || undefined;

    const validatedAvatar =
      input.avatarDataUrl !== undefined ? validateAvatarDataUrl(input.avatarDataUrl) : ({ ok: true, value: null } as const);
    if (!validatedAvatar.ok) {
      throw new Error(validatedAvatar.error);
    }

    const row = await options.settings.get(settingName);
    const current = row ? parseProfiles(row.value) : {};
    const before: DirectoryProfile = current[sub] ?? { firstName: '', lastName: '', title: '' };

    let nextAvatarHash = before.avatarHash;
    let nextAvatarUpdatedAt = before.avatarUpdatedAt;
    if (input.removeAvatar) {
      nextAvatarHash = undefined;
      nextAvatarUpdatedAt = undefined;
    } else if (validatedAvatar.value) {
      const { hash, dataUrl } = validatedAvatar.value;
      const key = userAvatarSettingKey(hash);
      const existingAvatar = await options.settings.get(key);
      await options.settings.put(key, {
        value: { v: 1, dataUrl, mimeType: validatedAvatar.value.mimeType, updatedAt: nowIso },
        expectedVersion: existingAvatar?.version ?? 0,
        by: input.actor,
        now,
      });
      nextAvatarHash = hash;
      nextAvatarUpdatedAt = nowIso;
    }

    const nextProfile: DirectoryProfile = {
      firstName: cleanProfileText(input.firstName, MAX_NAME_LEN),
      lastName: cleanProfileText(input.lastName, MAX_NAME_LEN),
      title: cleanProfileText(input.title, MAX_TITLE_LEN),
      ...(email !== undefined ? { email } : before.email !== undefined ? { email: before.email } : {}),
      ...(nextAvatarHash !== undefined && { avatarHash: nextAvatarHash }),
      ...(nextAvatarUpdatedAt !== undefined && { avatarUpdatedAt: nextAvatarUpdatedAt }),
      updatedAt: nowIso,
      ...(input.actor.email !== undefined && { updatedBy: input.actor.email }),
    };

    const updatedMap: Record<string, DirectoryProfile> = { ...current };
    if (!nextProfile.firstName && !nextProfile.lastName && !nextProfile.title && !nextProfile.avatarHash) {
      delete updatedMap[sub];
    } else {
      updatedMap[sub] = nextProfile;
    }

    await recordChange(options.auditLog, {
      intent: {
        actor: input.actor,
        action: auditAction,
        target: { sub, ...(email !== undefined && { email }) },
        before: {
          firstName: before.firstName,
          lastName: before.lastName,
          title: before.title,
          hasAvatar: Boolean(before.avatarHash),
        },
        after: {
          firstName: nextProfile.firstName,
          lastName: nextProfile.lastName,
          title: nextProfile.title,
          hasAvatar: Boolean(nextProfile.avatarHash),
        },
      },
      run: async (steps) => {
        await steps.call('SiteSettings.put', () =>
          options.settings.put(settingName, {
            value: updatedMap,
            expectedVersion: row?.version ?? 0,
            by: input.actor,
            now,
          }),
        );
        return { value: nextProfile };
      },
    });

    // Best-effort cleanup of replaced/removed avatar object when no other profile references it.
    if (before.avatarHash && before.avatarHash !== nextAvatarHash) {
      const stillReferenced = Object.values(updatedMap).some((entry) => entry.avatarHash === before.avatarHash);
      if (!stillReferenced) {
        try {
          const oldAvatarRow = await options.settings.get(userAvatarSettingKey(before.avatarHash));
          if (oldAvatarRow) {
            await options.settings.remove(userAvatarSettingKey(before.avatarHash), oldAvatarRow.version);
          }
        } catch {
          // Non-fatal orphan cleanup failure; ignored cleanly.
        }
      }
    }

    return nextProfile;
  }

  return {
    async getAll() {
      const row = await options.settings.get(settingName);
      return row ? parseProfiles(row.value) : {};
    },

    async getProfile(target) {
      const map = await this.getAll();
      if (target.sub && map[target.sub]) return map[target.sub]!;
      const email = cleanProfileText(target.email, 254).toLowerCase();
      if (email) {
        for (const entry of Object.values(map)) {
          if (entry.email === email) return entry;
        }
      }
      return null;
    },

    async getAvatarByHash(hash) {
      if (!AVATAR_HASH_RE.test(hash)) return null;
      const row = await options.settings.get(userAvatarSettingKey(hash));
      if (!row || !row.value || typeof row.value !== 'object') return null;
      const dataUrl = (row.value as Record<string, unknown>).dataUrl;
      const parsed = validateAvatarDataUrl(dataUrl);
      if (!parsed.ok || !parsed.value) return null;
      return {
        bytes: parsed.value.bytes,
        mimeType: parsed.value.mimeType,
        dataUrl: parsed.value.dataUrl,
      };
    },

    setProfile: (input) => upsertProfile(input, ACCOUNT_AUDIT_ACTIONS.personProfile),
    setOwnProfile: (input) => upsertProfile(input, ACCOUNT_AUDIT_ACTIONS.ownProfile),
  };
}

// ---- First-Party Usage Ledger -------------------------------------------------------------------

export interface AccountUsageRecord {
  readonly sub: string;
  readonly email?: string;
  readonly lastSeenAt: string;
  readonly lastPath: string;
  readonly visits30d: number;
}

export interface UsageLedgerSnapshot {
  readonly accounts: Readonly<Record<string, AccountUsageRecord>>;
  readonly dailyCounts: Readonly<Record<string, number>>;
}

export interface UsageSummary {
  readonly trackedAccounts: number;
  readonly activeInWindow: number;
  readonly visitsInWindow: number;
  readonly totalVisitsRecorded: number;
  readonly windowDays: 7 | 28 | 90;
  readonly recentAccounts: readonly AccountUsageRecord[];
  readonly topPaths: readonly { readonly path: string; readonly count: number }[];
}

const USAGE_THROTTLE_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseUsageLedger(raw: unknown): { accounts: Record<string, AccountUsageRecord>; dailyCounts: Record<string, number> } {
  if (!raw || typeof raw !== 'object') return { accounts: {}, dailyCounts: {} };
  const obj = raw as Record<string, unknown>;
  const accounts: Record<string, AccountUsageRecord> = {};
  if (obj.accounts && typeof obj.accounts === 'object') {
    for (const [sub, entry] of Object.entries(obj.accounts as Record<string, unknown>)) {
      if (!sub || !entry || typeof entry !== 'object') continue;
      const item = entry as Record<string, unknown>;
      const lastSeenAt = typeof item.lastSeenAt === 'string' ? item.lastSeenAt : '';
      const lastPath = typeof item.lastPath === 'string' ? item.lastPath : '/';
      const visits30d = typeof item.visits30d === 'number' && Number.isFinite(item.visits30d) ? Math.max(0, Math.floor(item.visits30d)) : 0;
      const email = typeof item.email === 'string' ? item.email : undefined;
      if (!lastSeenAt) continue;
      accounts[sub] = {
        sub,
        ...(email !== undefined && { email }),
        lastSeenAt,
        lastPath,
        visits30d,
      };
    }
  }
  const dailyCounts: Record<string, number> = {};
  if (obj.dailyCounts && typeof obj.dailyCounts === 'object') {
    for (const [day, count] of Object.entries(obj.dailyCounts as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && typeof count === 'number' && Number.isFinite(count) && count >= 0) {
        dailyCounts[day] = Math.floor(count);
      }
    }
  }
  return { accounts, dailyCounts };
}

/** Summarizes a `UsageLedgerSnapshot` over a lookback window (`7`, `28`, or `90` days). */
export function summarizeUsageLedger(
  snapshot: UsageLedgerSnapshot,
  options: { now?: Date; windowDays?: 7 | 28 | 90 } = {},
): UsageSummary {
  const windowDays = options.windowDays ?? 28;
  const nowMs = (options.now ?? new Date()).getTime();
  const cutoffIso = new Date(nowMs - windowDays * DAY_MS).toISOString();
  const cutoffDay = cutoffIso.slice(0, 10);

  const all = Object.values(snapshot.accounts).sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));
  const active = all.filter((rec) => rec.lastSeenAt >= cutoffIso);
  let visitsInWindow = 0;
  for (const [day, count] of Object.entries(snapshot.dailyCounts)) {
    if (day >= cutoffDay) visitsInWindow += count;
  }
  const totalVisitsRecorded = all.reduce((sum, rec) => sum + rec.visits30d, 0);

  const pathCounts = new Map<string, number>();
  for (const rec of active) {
    pathCounts.set(rec.lastPath, (pathCounts.get(rec.lastPath) ?? 0) + 1);
  }
  const topPaths = [...pathCounts.entries()]
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path))
    .slice(0, 12);

  return {
    trackedAccounts: all.length,
    activeInWindow: active.length,
    visitsInWindow,
    totalVisitsRecorded,
    windowDays,
    recentAccounts: active,
    topPaths,
  };
}

export interface UsageLedgerStore {
  get(): Promise<UsageLedgerSnapshot>;
  /** Records a signed-in visit, throttled to once per 5 minutes per account so writes stay tiny. */
  recordVisit(input: { sub: string; email?: string; path: string; now?: Date }): Promise<boolean>;
}

export function createUsageLedgerStore(options: {
  settings: SiteSettingsStore;
  settingName?: string;
  throttleMs?: number;
}): UsageLedgerStore {
  const settingName = options.settingName ?? SITE_SETTING.usageLedger;
  const throttleMs = options.throttleMs ?? USAGE_THROTTLE_MS;

  return {
    async get() {
      const row = await options.settings.get(settingName);
      return row ? parseUsageLedger(row.value) : { accounts: {}, dailyCounts: {} };
    },

    async recordVisit(input) {
      const sub = input.sub.trim();
      if (!sub) return false;
      const now = input.now ?? new Date();
      const nowMs = now.getTime();
      const row = await options.settings.get(settingName);
      const ledger = row ? parseUsageLedger(row.value) : { accounts: {}, dailyCounts: {} };
      const existing = ledger.accounts[sub];

      if (existing) {
        const lastMs = Date.parse(existing.lastSeenAt);
        if (Number.isFinite(lastMs) && nowMs - lastMs < throttleMs) {
          return false;
        }
      }

      const dayKey = now.toISOString().slice(0, 10);
      const cutoffDay = new Date(nowMs - 90 * DAY_MS).toISOString().slice(0, 10);
      const prunedDays: Record<string, number> = {};
      for (const [day, count] of Object.entries(ledger.dailyCounts)) {
        if (day >= cutoffDay) prunedDays[day] = count;
      }
      prunedDays[dayKey] = (prunedDays[dayKey] ?? 0) + 1;

      const safePath = input.path.startsWith('/') ? input.path.slice(0, 120) : '/';
      const nextAccounts: Record<string, AccountUsageRecord> = {
        ...ledger.accounts,
        [sub]: {
          sub,
          ...(input.email !== undefined && { email: input.email }),
          lastSeenAt: now.toISOString(),
          lastPath: safePath,
          visits30d: (existing?.visits30d ?? 0) + 1,
        },
      };

      try {
        await options.settings.put(settingName, {
          value: { accounts: nextAccounts, dailyCounts: prunedDays },
          expectedVersion: row?.version ?? 0,
          by: { sub, ...(input.email !== undefined && { email: input.email }) },
          now,
        });
        return true;
      } catch {
        // Optimistic lock race on concurrent requests: never fail a page render for telemetry.
        return false;
      }
    },
  };
}

// ---- Invite Welcome Note Override ---------------------------------------------------------------

export interface InviteWelcomeSnapshot {
  readonly note: string | null;
  readonly version: number;
  readonly updatedAt: string | null;
}

export interface InviteWelcomeStore {
  get(): Promise<InviteWelcomeSnapshot>;
  save(input: {
    note: string;
    expectedVersion: number;
    actor: { sub: string; email?: string };
    now?: Date;
  }): Promise<InviteWelcomeSnapshot>;
}

const MAX_WELCOME_NOTE_LEN = 600;

export function createInviteWelcomeStore(options: {
  settings: SiteSettingsStore;
  auditLog: AuditLogStore;
  settingName?: string;
}): InviteWelcomeStore {
  const settingName = options.settingName ?? SITE_SETTING.inviteWelcomeNote;

  return {
    async get() {
      const row = await options.settings.get(settingName);
      if (!row || typeof row.value !== 'string') {
        return { note: null, version: row?.version ?? 0, updatedAt: row?.updatedAt ?? null };
      }
      const trimmed = row.value.trim();
      return {
        note: trimmed.length > 0 ? trimmed : null,
        version: row.version,
        updatedAt: row.updatedAt || null,
      };
    },

    async save(input) {
      const trimmed = input.note.trim().slice(0, MAX_WELCOME_NOTE_LEN);
      const now = input.now ?? new Date();
      const before = await this.get();
      const action = trimmed.length > 0 ? ACCOUNT_AUDIT_ACTIONS.inviteWelcomeSet : ACCOUNT_AUDIT_ACTIONS.inviteWelcomeReset;

      const saved = await recordChange(options.auditLog, {
        intent: {
          actor: input.actor,
          action,
          target: { recordId: `setting:${settingName}` },
          before: { hasCustomNote: before.note !== null },
          after: { hasCustomNote: trimmed.length > 0, length: trimmed.length },
        },
        run: async (steps) => {
          const row = await steps.call('SiteSettings.put', () =>
            options.settings.put(settingName, {
              value: trimmed,
              expectedVersion: input.expectedVersion,
              by: input.actor,
              now,
            }),
          );
          return { value: row };
        },
      });

      return {
        note: trimmed.length > 0 ? trimmed : null,
        version: saved.version,
        updatedAt: saved.updatedAt || null,
      };
    },
  };
}
