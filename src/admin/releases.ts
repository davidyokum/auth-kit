/**
 * Optional Admin-managed release notes / "What's New" store (`SiteSettingsTable` key `admin-release-notes`).
 *
 * Lets sites pair static release milestones with editable headline/summary/What's New popup
 * announcements without adding another database table or hardcoded CMS.
 */
import { SITE_SETTING } from '../accounts/schema.js';
import { SettingConflictError, type SiteSettingsStore } from '../accounts/stores.js';
import type { ServerAuth } from '../server/auth.js';
import { AuthError } from '../server/errors.js';
import { cleanProfileText, type ActionResult, type FormAction } from '../shared/admin-types.js';
import { ACCOUNT_AUDIT_ACTIONS } from './audit-actions.js';
import { recordChange, type AuditLogStore } from './audit.js';

export type ReleaseEntryStatus = 'draft' | 'published';

export interface ReleasePopupContent {
  readonly headline: string;
  readonly body: string;
  readonly bullets: readonly string[];
}

export interface ReleaseNoteEntry {
  readonly id: string;
  readonly version?: string;
  readonly releasedAt: string;
  readonly status: ReleaseEntryStatus;
  readonly showPopup: boolean;
  readonly title: string;
  readonly summary: string;
  readonly popup: ReleasePopupContent;
  readonly updatedAt?: string;
  readonly updatedByEmail?: string;
}

export interface ReleaseOverrideRecord {
  readonly status: ReleaseEntryStatus;
  readonly showPopup: boolean;
  readonly title: string;
  readonly summary: string;
  readonly popup: ReleasePopupContent;
  readonly updatedAt: string;
  readonly updatedByEmail?: string;
}

export interface ReleaseNotesSnapshot {
  readonly overrides: Readonly<Record<string, ReleaseOverrideRecord>>;
  readonly dismissedBySub: Readonly<Record<string, readonly string[]>>;
  readonly version: number;
}

function parseReleaseDoc(raw: unknown): {
  overrides: Record<string, ReleaseOverrideRecord>;
  dismissedBySub: Record<string, string[]>;
} {
  if (!raw || typeof raw !== 'object') return { overrides: {}, dismissedBySub: {} };
  const obj = raw as Record<string, unknown>;
  const overrides: Record<string, ReleaseOverrideRecord> = {};
  if (obj.overrides && typeof obj.overrides === 'object') {
    for (const [id, entry] of Object.entries(obj.overrides as Record<string, unknown>)) {
      if (!id || !entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const p = (e.popup && typeof e.popup === 'object' ? e.popup : {}) as Record<string, unknown>;
      overrides[id] = {
        status: e.status === 'draft' ? 'draft' : 'published',
        showPopup: e.showPopup === true,
        title: cleanProfileText(e.title, 160),
        summary: cleanProfileText(e.summary, 600),
        popup: {
          headline: cleanProfileText(p.headline, 160),
          body: cleanProfileText(p.body, 800),
          bullets: Array.isArray(p.bullets)
            ? p.bullets
                .filter((b): b is string => typeof b === 'string')
                .map((b) => cleanProfileText(b, 200))
                .filter(Boolean)
                .slice(0, 10)
            : [],
        },
        updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : new Date(0).toISOString(),
        ...(typeof e.updatedByEmail === 'string' && { updatedByEmail: e.updatedByEmail }),
      };
    }
  }
  const dismissedBySub: Record<string, string[]> = {};
  if (obj.dismissedBySub && typeof obj.dismissedBySub === 'object') {
    for (const [sub, list] of Object.entries(obj.dismissedBySub as Record<string, unknown>)) {
      if (!sub || !Array.isArray(list)) continue;
      dismissedBySub[sub] = list.filter((x): x is string => typeof x === 'string').slice(-30);
    }
  }
  return { overrides, dismissedBySub };
}

/** Merges static release definitions with live Admin overrides. */
export function resolveReleaseNotes(
  baseEntries: readonly ReleaseNoteEntry[],
  snapshot: ReleaseNotesSnapshot,
): readonly ReleaseNoteEntry[] {
  return baseEntries.map((entry) => {
    const ov = snapshot.overrides[entry.id];
    if (!ov) return entry;
    return {
      ...entry,
      status: ov.status,
      showPopup: ov.showPopup,
      title: ov.title || entry.title,
      summary: ov.summary || entry.summary,
      popup: {
        headline: ov.popup.headline || entry.popup.headline,
        body: ov.popup.body || entry.popup.body,
        bullets: ov.popup.bullets.length > 0 ? ov.popup.bullets : entry.popup.bullets,
      },
      updatedAt: ov.updatedAt,
      ...(ov.updatedByEmail !== undefined && { updatedByEmail: ov.updatedByEmail }),
    };
  });
}

export interface ReleaseNotesStore {
  get(): Promise<ReleaseNotesSnapshot>;
  saveOverride(input: {
    entryId: string;
    status: ReleaseEntryStatus;
    showPopup: boolean;
    title: string;
    summary: string;
    popup: ReleasePopupContent;
    actor: { sub: string; email?: string };
    now?: Date;
  }): Promise<ReleaseNotesSnapshot>;
  dismissForUser(input: { sub: string; entryId: string }): Promise<void>;
}

export function createReleaseNotesStore(options: {
  settings: SiteSettingsStore;
  auditLog: AuditLogStore;
  settingName?: string;
}): ReleaseNotesStore {
  const settingName = options.settingName ?? SITE_SETTING.releaseNotes;

  return {
    async get() {
      const row = await options.settings.get(settingName);
      if (!row) return { overrides: {}, dismissedBySub: {}, version: 0 };
      const parsed = parseReleaseDoc(row.value);
      return { ...parsed, version: row.version };
    },

    async saveOverride(input) {
      const entryId = input.entryId.trim();
      if (!entryId) throw new Error('auth-kit: release note entryId is required.');
      const now = input.now ?? new Date();
      const row = await options.settings.get(settingName);
      const parsed = row ? parseReleaseDoc(row.value) : { overrides: {}, dismissedBySub: {} };

      const record: ReleaseOverrideRecord = {
        status: input.status === 'draft' ? 'draft' : 'published',
        showPopup: input.showPopup,
        title: cleanProfileText(input.title, 160),
        summary: cleanProfileText(input.summary, 600),
        popup: {
          headline: cleanProfileText(input.popup.headline, 160),
          body: cleanProfileText(input.popup.body, 800),
          bullets: input.popup.bullets.map((b) => cleanProfileText(b, 200)).filter(Boolean).slice(0, 10),
        },
        updatedAt: now.toISOString(),
        ...(input.actor.email !== undefined && { updatedByEmail: input.actor.email }),
      };

      const nextDoc = {
        overrides: { ...parsed.overrides, [entryId]: record },
        dismissedBySub: parsed.dismissedBySub,
      };

      const saved = await recordChange(options.auditLog, {
        intent: {
          actor: input.actor,
          action: ACCOUNT_AUDIT_ACTIONS.releaseNotes,
          target: { recordId: `release:${entryId}` },
          after: { status: record.status, showPopup: record.showPopup, title: record.title },
        },
        run: async (steps) => {
          const put = await steps.call('SiteSettings.put', () =>
            options.settings.put(settingName, {
              value: nextDoc,
              expectedVersion: row?.version ?? 0,
              by: input.actor,
              now,
            }),
          );
          return { value: put };
        },
      });

      return { ...nextDoc, version: saved.version };
    },

    async dismissForUser(input) {
      const sub = input.sub.trim();
      const entryId = input.entryId.trim();
      if (!sub || !entryId) return;
      const row = await options.settings.get(settingName);
      const parsed = row ? parseReleaseDoc(row.value) : { overrides: {}, dismissedBySub: {} };
      const existing = parsed.dismissedBySub[sub] ?? [];
      if (existing.includes(entryId)) return;
      const next = {
        overrides: parsed.overrides,
        dismissedBySub: {
          ...parsed.dismissedBySub,
          [sub]: [...existing, entryId].slice(-30),
        },
      };
      try {
        await options.settings.put(settingName, {
          value: next,
          expectedVersion: row?.version ?? 0,
          by: { sub },
          now: new Date(),
        });
      } catch {
        // Optimistic race on dismiss is non-fatal.
      }
    },
  };
}

export function createReleaseNotesActions<G extends string = string, C extends string = string>(config: {
  auth: ServerAuth<G, C>;
  store: ReleaseNotesStore;
  editCapability?: C;
}): {
  save: FormAction;
} {
  const cap = (config.editCapability ?? 'settings.security') as C;
  return {
    save: async (_prev, data): Promise<ActionResult> => {
      let user;
      try {
        user = await config.auth.requireCan(cap, { live: true });
      } catch (err) {
        if (err instanceof AuthError) {
          return { ok: false, code: err.status === 401 ? 'unauthenticated' : 'forbidden', error: err.message, changed: 'nothing' };
        }
        return { ok: false, code: 'unavailable', error: 'Could not verify permissions.', changed: 'nothing' };
      }
      const str = (k: string) => {
        const v = data.get(k);
        return typeof v === 'string' ? v : '';
      };
      const entryId = str('entryId').trim();
      if (!entryId) return { ok: false, code: 'invalid', error: 'Missing release entry ID.', changed: 'nothing' };
      const bullets = str('popupBullets')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      try {
        await config.store.saveOverride({
          entryId,
          status: str('status') === 'draft' ? 'draft' : 'published',
          showPopup: str('showPopup') === 'true' || str('showPopup') === 'on',
          title: str('title'),
          summary: str('summary'),
          popup: {
            headline: str('popupHeadline'),
            body: str('popupBody'),
            bullets,
          },
          actor: { sub: user.sub, ...(user.profile?.email !== undefined && { email: user.profile.email }) },
        });
        return { ok: true, message: 'Saved release note settings.' };
      } catch (err) {
        return {
          ok: false,
          code: err instanceof SettingConflictError ? 'stale' : 'failed',
          error: err instanceof Error ? err.message : 'Could not save release note.',
          changed: 'nothing',
        };
      }
    },
  };
}
