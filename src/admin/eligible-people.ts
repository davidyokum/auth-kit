/**
 * Pre-approved (eligible) people store and server actions (`SiteSettingsTable`-backed):
 * - Store holds up to `PRE_APPROVED_MAX_LIST` emails with reviewed first/last names and role.
 * - Pre-approved people are NOT created in Cognito and receive NO email upfront (no 7-day expiry).
 * - They self-provision via `createPreApprovedSignInRoute` on `/sign-in`, or admins can select any
 *   subset on the People page's Pre-approved tab and send invitation emails on demand.
 */
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { SITE_SETTING } from '../accounts/schema.js';
import { SettingConflictError, type SiteSettingsStore } from '../accounts/stores.js';
import type { ServerAuth } from '../server/auth.js';
import { cleanProfileText } from '../shared/admin-types.js';
import { STANDARD_GROUPS } from '../shared/policy.js';
import {
  type EligiblePeopleMap,
  type EligiblePersonRecord,
  PRE_APPROVED_MAX_LIST,
} from '../shared/pre-approved.js';
import {
  type Fail,
  InputError,
  authFailure,
  contextOf,
  defaultRequestContext,
  emailOf,
  fail,
  outsideDomains,
  record,
  text,
} from './action-kit.js';
import { ACCOUNT_AUDIT_ACTIONS } from './audit-actions.js';
import { type AuditLogStore, recordChange } from './audit.js';
import { describeAwsError } from './aws-errors.js';
import { CognitoAdmin } from './cognito-admin.js';
import { roleLabel } from './copy.js';
import { isKnownRole, MEMBER_ROLE, PEOPLE_ACTION_CAPABILITY, roleRank } from './guardrails.js';
import { INVITE_MANY_MAX_CHARS, parseInviteList, splitFullName } from './invite-list.js';
import type { PeopleActions } from './people.js';
import { ADMIN_POLICY } from './policy.js';
import { createQuotaLimiter, type QuotaLimiterOptions, type Sleep } from './quota.js';
import {
  type ActionResult,
  type AuditRequestContext,
  type FormAction,
  INVITE_MANY_MAX,
  type InviteManyInput,
  type InviteManyRecipient,
  type InviteManyResult,
  type InviteManySkip,
  PEOPLE_FORM_FIELDS as F,
} from './types.js';

const MAX_NAME_LEN = 80;
const LOCK_RETRIES = 3;

function parseEligibleMap(raw: unknown): Record<string, EligiblePersonRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, EligiblePersonRecord> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const email = typeof item.email === 'string' ? item.email.trim().toLowerCase() : key.trim().toLowerCase();
    if (!email.includes('@')) continue;
    const firstName = cleanProfileText(item.firstName, MAX_NAME_LEN);
    const lastName = cleanProfileText(item.lastName, MAX_NAME_LEN);
    const role = typeof item.role === 'string' && item.role.trim() !== '' ? item.role.trim() : MEMBER_ROLE;
    const addedAt = typeof item.addedAt === 'string' ? item.addedAt : '';
    const addedBySub = typeof item.addedBySub === 'string' ? item.addedBySub : '';
    const addedByEmail = typeof item.addedByEmail === 'string' && item.addedByEmail.includes('@') ? item.addedByEmail : undefined;
    out[email] = {
      email,
      firstName,
      lastName,
      role,
      addedAt,
      addedBySub,
      ...(addedByEmail !== undefined && { addedByEmail }),
    };
  }
  return out;
}

export interface EligiblePersonDraft {
  readonly email: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly role: string;
}

export interface EligiblePeopleStore {
  list(): Promise<EligiblePersonRecord[]>;
  get(email: string): Promise<EligiblePersonRecord | null>;
  addMany(input: {
    entries: readonly EligiblePersonDraft[];
    actor: { sub: string; email?: string };
    now?: Date;
  }): Promise<{ added: string[]; updated: string[] }>;
  removeMany(input: {
    emails: readonly string[];
    actor: { sub: string; email?: string };
    now?: Date;
  }): Promise<{ removed: string[] }>;
  claim(input: {
    email: string;
    actor: { sub: string; email?: string };
    now?: Date;
  }): Promise<EligiblePersonRecord | null>;
}

export function createEligiblePeopleStore(options: {
  settings: SiteSettingsStore;
  auditLog: AuditLogStore;
  settingName?: string;
}): EligiblePeopleStore {
  const settingName = options.settingName ?? SITE_SETTING.eligiblePeople;

  async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < LOCK_RETRIES; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        if (!(error instanceof SettingConflictError) || attempt + 1 >= LOCK_RETRIES) {
          throw error;
        }
      }
    }
    throw lastError;
  }

  return {
    async list() {
      const row = await options.settings.get(settingName);
      const map: EligiblePeopleMap = row ? parseEligibleMap(row.value) : {};
      return Object.values(map).sort(
        (a, b) => b.addedAt.localeCompare(a.addedAt) || a.email.localeCompare(b.email),
      );
    },

    async get(email) {
      const normalized = email.trim().toLowerCase();
      if (!normalized) return null;
      const row = await options.settings.get(settingName);
      if (!row) return null;
      const map = parseEligibleMap(row.value);
      return map[normalized] ?? null;
    },

    async addMany(input) {
      const now = input.now ?? new Date();
      const nowIso = now.toISOString();

      return withRetry(async () => {
        const row = await options.settings.get(settingName);
        const current = row ? parseEligibleMap(row.value) : {};
        const next: Record<string, EligiblePersonRecord> = { ...current };
        const added: string[] = [];
        const updated: string[] = [];

        for (const entry of input.entries) {
          const email = entry.email.trim().toLowerCase();
          if (!email) continue;
          if (current[email]) updated.push(email);
          else if (!next[email]) added.push(email);
          next[email] = {
            email,
            firstName: cleanProfileText(entry.firstName ?? '', MAX_NAME_LEN),
            lastName: cleanProfileText(entry.lastName ?? '', MAX_NAME_LEN),
            role: entry.role || MEMBER_ROLE,
            addedAt: current[email]?.addedAt || nowIso,
            addedBySub: input.actor.sub,
            ...(input.actor.email !== undefined && { addedByEmail: input.actor.email }),
          };
        }

        const total = Object.keys(next).length;
        if (total > PRE_APPROVED_MAX_LIST) {
          throw new InputError(
            `Pre-approved list limit (${PRE_APPROVED_MAX_LIST}) reached (${total} total). Remove older entries or send invites first.`,
          );
        }

        const affected = [...added, ...updated];
        if (affected.length === 0) return { added, updated };

        await recordChange(options.auditLog, {
          intent: {
            actor: input.actor,
            action: ACCOUNT_AUDIT_ACTIONS.eligibleAdd,
            before: { count: Object.keys(current).length },
            after: { count: total, emails: affected.slice(0, 50) },
          },
          run: async (steps) => {
            await steps.call('SiteSettings.put', () =>
              options.settings.put(settingName, {
                value: next,
                expectedVersion: row?.version ?? 0,
                by: input.actor,
                now,
              }),
            );
            return { value: undefined };
          },
        });

        return { added, updated };
      });
    },

    async removeMany(input) {
      const now = input.now ?? new Date();
      const targets = new Set(input.emails.map((e) => e.trim().toLowerCase()).filter(Boolean));
      if (targets.size === 0) return { removed: [] };

      return withRetry(async () => {
        const row = await options.settings.get(settingName);
        const current = row ? parseEligibleMap(row.value) : {};
        const next: Record<string, EligiblePersonRecord> = { ...current };
        const removed: string[] = [];

        for (const email of targets) {
          if (next[email]) {
            delete next[email];
            removed.push(email);
          }
        }
        if (removed.length === 0) return { removed };

        await recordChange(options.auditLog, {
          intent: {
            actor: input.actor,
            action: ACCOUNT_AUDIT_ACTIONS.eligibleRemove,
            before: { count: Object.keys(current).length },
            after: { count: Object.keys(next).length, emails: removed.slice(0, 50) },
          },
          run: async (steps) => {
            await steps.call('SiteSettings.put', () =>
              options.settings.put(settingName, {
                value: next,
                expectedVersion: row?.version ?? 0,
                by: input.actor,
                now,
              }),
            );
            return { value: undefined };
          },
        });

        return { removed };
      });
    },

    async claim(input) {
      const normalized = input.email.trim().toLowerCase();
      if (!normalized) return null;
      const now = input.now ?? new Date();

      return withRetry(async () => {
        const row = await options.settings.get(settingName);
        if (!row) return null;
        const current = parseEligibleMap(row.value);
        const found = current[normalized];
        if (!found) return null;
        const next = { ...current };
        delete next[normalized];
        await options.settings.put(settingName, {
          value: next,
          expectedVersion: row.version,
          by: input.actor,
          now,
        });
        return found;
      });
    },
  };
}

// ---- Actions ------------------------------------------------------------------------------------

export interface EligiblePeopleActionsConfig<G extends string = string, C extends string = string> {
  auth: ServerAuth<G, C>;
  store: EligiblePeopleStore;
  people: PeopleActions;
  auditLog: AuditLogStore;
  inviteDomains?: readonly string[];
  cognito?: CognitoIdentityProviderClient;
  quota?: QuotaLimiterOptions;
  now?: () => number;
  sleep?: Sleep;
  requestContext?: () => Promise<AuditRequestContext>;
  onError?: (error: unknown, context: string) => void;
}

export interface EligiblePeopleActions {
  preApproveMany(input: InviteManyInput): Promise<InviteManyResult>;
  inviteEligible(input: { emails: readonly string[] }): Promise<InviteManyResult>;
  removeEligible(input: { emails: readonly string[] }): Promise<ActionResult>;
  readonly forms: {
    readonly preApproveMany: FormAction;
    readonly inviteEligible: FormAction;
    readonly removeEligible: FormAction;
  };
}

function parseNamePair(recipient: InviteManyRecipient): { firstName: string; lastName: string } {
  if (recipient.name !== undefined && recipient.name.trim() !== '') {
    const valid = text(recipient.name, 'Name', ADMIN_POLICY.nameMaxLength);
    return valid ? splitFullName(valid) : { firstName: '', lastName: '' };
  }
  const firstName = text(recipient.firstName, 'First name', ADMIN_POLICY.nameMaxLength) ?? '';
  const lastName = text(recipient.lastName, 'Last name', ADMIN_POLICY.nameMaxLength) ?? '';
  return { firstName, lastName };
}

function parseEmailsSelection(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new InputError('That selection is invalid. Reload and try again.');
    }
    if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === 'string')) {
      throw new InputError('That selection is invalid. Reload and try again.');
    }
    return [...new Set(parsed.map((v) => emailOf(v)))];
  }
  const list = parseInviteList(trimmed);
  if (list.tooLong) throw new InputError(`Select at most ${INVITE_MANY_MAX} people at a time.`);
  return [...new Set(list.addresses.map((v) => emailOf(v)))];
}

export function createEligiblePeopleActions<G extends string, C extends string>(
  config: EligiblePeopleActionsConfig<G, C>,
): EligiblePeopleActions {
  const { auth, store, people, auditLog } = config;
  const inviteDomains = (config.inviteDomains ?? []).map((d) => d.toLowerCase().replace(/^@/, ''));
  const groupsKnown = (): string[] => [...new Set<string>([...STANDARD_GROUPS, ...auth.capabilities.groups])];
  const now = config.now ?? Date.now;

  let client = config.cognito;
  let admin: CognitoAdmin | undefined;
  const limiter = createQuotaLimiter({ ...(config.sleep !== undefined && { sleep: config.sleep }), ...config.quota });
  const cognito = (): CognitoAdmin =>
    (admin ??= new CognitoAdmin(
      (client ??= new CognitoIdentityProviderClient({ region: auth.pool.region, maxAttempts: 1 })),
      auth.pool.userPoolId,
      limiter,
    ));

  async function requireManager(): Promise<{ sub: string; email?: string } | Fail> {
    try {
      const user = await auth.requireCan(PEOPLE_ACTION_CAPABILITY.invite as C, { live: true });
      return { sub: user.sub, ...(user.profile?.email !== undefined && { email: user.profile.email }) };
    } catch (error) {
      return authFailure(error) ?? fail('unavailable', describeAwsError(error));
    }
  }

  function parseBulkEntries(raw: Record<string, unknown>): Array<{ email: string; firstName: string; lastName: string }> {
    if (raw.recipients !== undefined) {
      if (!Array.isArray(raw.recipients)) throw new InputError('That recipient list is invalid. Nothing was saved.');
      if (raw.recipients.length === 0) throw new InputError('Paste the email addresses to pre-approve.');
      const bad: string[] = [];
      const seen = new Set<string>();
      const out: Array<{ email: string; firstName: string; lastName: string }> = [];
      for (const item of raw.recipients) {
        if (typeof item !== 'object' || item === null || Array.isArray(item)) {
          throw new InputError('That recipient list is invalid. Nothing was saved.');
        }
        const obj = item as InviteManyRecipient;
        let email: string;
        try {
          email = emailOf(obj.email);
        } catch {
          const label = typeof obj.email === 'string' && obj.email.trim() !== '' ? obj.email.trim().slice(0, 60) : '(invalid)';
          bad.push(label);
          continue;
        }
        if (seen.has(email)) continue;
        seen.add(email);
        const { firstName, lastName } = parseNamePair(obj);
        out.push({ email, firstName, lastName });
      }
      if (bad.length > 0) {
        throw new InputError(
          `${bad.length === 1 ? 'This isn’t an email address' : 'These aren’t email addresses'}: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? `, and ${bad.length - 5} more` : ''}. Fix ${bad.length === 1 ? 'it' : 'them'}, then try again.`,
        );
      }
      if (out.length > INVITE_MANY_MAX) {
        throw new InputError(`Pre-approve at most ${INVITE_MANY_MAX} people at a time (that list has ${out.length}).`);
      }
      return out;
    }

    const pieces =
      typeof raw.emails === 'string'
        ? [raw.emails]
        : Array.isArray(raw.emails) && raw.emails.every((v) => typeof v === 'string')
          ? raw.emails
          : null;
    if (!pieces) throw new InputError('Paste the email addresses to pre-approve.');
    const parsed = parseInviteList(pieces.join('\n'));
    if (parsed.tooLong) throw new InputError(`That’s more text than ${INVITE_MANY_MAX} addresses need. Paste at most ${INVITE_MANY_MAX} at a time.`);
    if (parsed.addresses.length === 0 && parsed.unreadable.length === 0) throw new InputError('Paste the email addresses to pre-approve.');
    const bad: string[] = [...parsed.unreadable];
    const seen = new Set<string>();
    const out: Array<{ email: string; firstName: string; lastName: string }> = [];
    for (const token of parsed.addresses) {
      try {
        const email = emailOf(token);
        if (seen.has(email)) continue;
        seen.add(email);
        out.push({ email, firstName: '', lastName: '' });
      } catch {
        bad.push(token.slice(0, 60));
      }
    }
    if (bad.length > 0) {
      throw new InputError(
        `${bad.length === 1 ? 'This isn’t an email address' : 'These aren’t email addresses'}: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? `, and ${bad.length - 5} more` : ''}. Fix ${bad.length === 1 ? 'it' : 'them'}, then try again.`,
      );
    }
    if (out.length > INVITE_MANY_MAX) {
      throw new InputError(`Pre-approve at most ${INVITE_MANY_MAX} people at a time (that list has ${out.length}).`);
    }
    return out;
  }

  function confirmedAddresses(value: unknown): string[] {
    if (value === undefined || value === null || value === '' || value === false) return [];
    const pieces = typeof value === 'string' ? [value] : Array.isArray(value) && value.every((v) => typeof v === 'string') ? value : null;
    if (!pieces) throw new InputError('That confirmation is invalid. Nothing was saved.');
    const out: string[] = [];
    for (const piece of parseInviteList(pieces.join('\n')).addresses) {
      try {
        out.push(emailOf(piece));
      } catch {
        // Ignore invalid pieces.
      }
    }
    return out;
  }

  async function preApproveMany(input: InviteManyInput): Promise<InviteManyResult> {
    const actor = await requireManager();
    if ('ok' in actor) return actor;

    let entries: Array<{ email: string; firstName: string; lastName: string }>;
    let role: string;
    let confirmedOutside: Set<string>;
    try {
      const raw = record(input);
      entries = parseBulkEntries(raw);
      role = raw.role === undefined || raw.role === '' ? MEMBER_ROLE : typeof raw.role === 'string' ? raw.role : '';
      if (!isKnownRole(role, groupsKnown())) throw new InputError('Choose a role this site has.');
      if (roleRank(role) > 0) {
        throw new InputError(
          `Pre-approving gives Member or one of the site’s own roles. Invite ${roleLabel(role)}s one at a time: that role needs a reason and a recent sign-in.`,
        );
      }
      confirmedOutside = new Set(confirmedAddresses(raw.confirmedOutside));
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'That request is invalid.');
    }

    const emails = entries.map((e) => e.email);
    const outside = emails.filter((e) => outsideDomains(e, inviteDomains));
    const unconfirmed = outside.filter((e) => !confirmedOutside.has(e));
    if (unconfirmed.length > 0) {
      return {
        ...fail(
          'refused',
          `${unconfirmed.length === 1 ? `${unconfirmed[0]} is` : `These ${unconfirmed.length} addresses are`} outside this site's usual domains (${inviteDomains.join(', ')})${unconfirmed.length > 1 ? `: ${unconfirmed.join(', ')}` : ''}. Check ${unconfirmed.length === 1 ? 'it' : 'them'}, then confirm to save. Nothing was saved.`,
          { guardrail: 'domain' },
        ),
        outside,
      };
    }

    const toStore: EligiblePersonDraft[] = [];
    const skipped: InviteManySkip[] = [];
    for (const entry of entries) {
      try {
        const existing = await cognito().findByEmail(entry.email);
        if (existing) {
          skipped.push({ email: entry.email, status: 'exists', reason: 'Already has an account.' });
          continue;
        }
      } catch (error) {
        return fail('unavailable', `Couldn't check for an existing account: ${describeAwsError(error)} Nothing was saved.`);
      }
      toStore.push({ email: entry.email, firstName: entry.firstName, lastName: entry.lastName, role });
    }

    if (toStore.length === 0) {
      const named = skipped.slice(0, 5).map((s) => s.email).join(', ') + (skipped.length > 5 ? `, and ${skipped.length - 5} more` : '');
      return {
        ...fail('refused', `Nobody was pre-approved. Already have an account: ${named}.`),
        invited: [],
        skipped,
      };
    }

    try {
      const saved = await store.addMany({ entries: toStore, actor, now: new Date(now()) });
      const savedEmails = [...saved.added, ...saved.updated];
      const existsText =
        skipped.length > 0
          ? ` ${skipped.length === 1 ? 'This address already has' : `${skipped.length} already have`} an account: ${skipped.slice(0, 5).map((s) => s.email).join(', ')}${skipped.length > 5 ? `, and ${skipped.length - 5} more` : ''}.`
          : '';
      return {
        ok: true,
        message: `Pre-approved ${savedEmails.length} ${savedEmails.length === 1 ? 'person' : 'people'} as ${roleLabel(role)} (no emails sent).${existsText}`,
        invited: savedEmails,
        skipped,
      };
    } catch (error) {
      if (error instanceof InputError) return fail('invalid', error.message);
      const reqCtx = await (config.requestContext ?? defaultRequestContext)().catch((): AuditRequestContext => ({}));
      try {
        await auditLog.append({
          phase: 'refused',
          actor,
          action: ACCOUNT_AUDIT_ACTIONS.eligibleAdd,
          error: describeAwsError(error),
          ...contextOf(reqCtx),
        });
      } catch {
        // Best-effort failure log.
      }
      return fail('unavailable', `Couldn't save pre-approved people: ${describeAwsError(error)}`);
    }
  }

  async function inviteEligible(input: { emails: readonly string[] }): Promise<InviteManyResult> {
    const actor = await requireManager();
    if ('ok' in actor) return actor;

    let targets: string[];
    try {
      targets = [...new Set(input.emails.map((e) => emailOf(e)))];
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'Choose at least one valid email address.');
    }
    if (targets.length === 0) {
      return fail('invalid', 'Select at least one pre-approved person to invite.');
    }
    if (targets.length > INVITE_MANY_MAX) {
      return fail('invalid', `Send at most ${INVITE_MANY_MAX} invites at a time (selected ${targets.length}).`);
    }

    const stored = await store.list();
    const byEmail = new Map(stored.map((r) => [r.email, r]));
    const matched = targets.map((e) => byEmail.get(e)).filter((r): r is EligiblePersonRecord => r !== undefined);
    if (matched.length === 0) {
      return fail('not_found', 'Those pre-approved entries are no longer waiting. Reload and try again.');
    }

    const byRole = new Map<string, EligiblePersonRecord[]>();
    for (const rec of matched) {
      const list = byRole.get(rec.role) ?? [];
      list.push(rec);
      byRole.set(rec.role, list);
    }

    const invited: string[] = [];
    const skipped: InviteManySkip[] = [];
    const toRemove: string[] = [];
    let lastError: InviteManyResult | null = null;

    for (const [role, group] of byRole) {
      const outside = group.map((r) => r.email).filter((e) => outsideDomains(e, inviteDomains));
      const res = await people.inviteMany({
        recipients: group.map((r) => ({ email: r.email, firstName: r.firstName, lastName: r.lastName })),
        role,
        ...(outside.length > 0 && { confirmedOutside: outside }),
      });
      if (res.invited) invited.push(...res.invited);
      if (res.skipped) skipped.push(...res.skipped);
      for (const e of res.invited ?? []) toRemove.push(e);
      for (const s of res.skipped ?? []) {
        if (s.status === 'exists' || s.status === 'not-logged') toRemove.push(s.email);
      }
      if (!res.ok) lastError = res;
    }

    if (toRemove.length > 0) {
      try {
        await store.removeMany({ emails: toRemove, actor, now: new Date(now()) });
      } catch (error) {
        config.onError?.(error, 'eligible: remove after invite');
      }
    }

    if (invited.length === 0) {
      if (lastError && !lastError.ok) {
        return { ...lastError, invited, skipped };
      }
      return { ...fail('refused', 'No invitation emails were sent.'), invited, skipped };
    }

    const exists = skipped.filter((s) => s.status === 'exists');
    const others = skipped.filter((s) => s.status !== 'exists' && s.status !== 'not-logged');
    const tail = [
      exists.length > 0
        ? `${exists.length === 1 ? '1 already had' : `${exists.length} already had`} an account and ${exists.length === 1 ? 'was' : 'were'} cleared: ${exists.map((s) => s.email).slice(0, 5).join(', ')}.`
        : '',
      others.length > 0 ? `${others.length} weren’t invited yet.` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return {
      ok: true,
      message: `Sent ${invited.length} ${invited.length === 1 ? 'invite' : 'invites'}.${tail ? ` ${tail}` : ''}`,
      invited,
      skipped,
    };
  }

  async function removeEligible(input: { emails: readonly string[] }): Promise<ActionResult> {
    const actor = await requireManager();
    if ('ok' in actor) return actor;

    let targets: string[];
    try {
      targets = [...new Set(input.emails.map((e) => emailOf(e)))];
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'Choose at least one valid email address.');
    }
    if (targets.length === 0) {
      return fail('invalid', 'Select at least one pre-approved person to remove.');
    }

    try {
      const { removed } = await store.removeMany({ emails: targets, actor, now: new Date(now()) });
      if (removed.length === 0) {
        return fail('not_found', 'Those pre-approved entries were already removed.');
      }
      return {
        ok: true,
        message: `Removed ${removed.length} pre-approved ${removed.length === 1 ? 'person' : 'people'}.`,
      };
    } catch (error) {
      return fail('unavailable', `Couldn't update pre-approved list: ${describeAwsError(error)}`);
    }
  }

  const formOf = (data: unknown): FormData | null => (data instanceof FormData ? data : null);
  const field = (data: FormData, name: string): string | undefined => {
    const v = data.get(name);
    return typeof v === 'string' ? v : undefined;
  };
  const badForm = () => Promise.resolve(fail('invalid', 'Expected form data.'));

  const forms: EligiblePeopleActions['forms'] = Object.freeze({
    preApproveMany: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      const confirmed = field(d, F.confirmedOutside);
      const rawRecipients = field(d, F.recipients);
      let recipients: InviteManyRecipient[] | undefined;
      if (rawRecipients !== undefined && rawRecipients.trim() !== '') {
        if (rawRecipients.length > INVITE_MANY_MAX_CHARS * 2) {
          return Promise.resolve(
            fail('invalid', `That’s more text than ${INVITE_MANY_MAX} addresses need. Paste at most ${INVITE_MANY_MAX} at a time.`),
          );
        }
        try {
          const parsed: unknown = JSON.parse(rawRecipients);
          if (!Array.isArray(parsed)) {
            return Promise.resolve(fail('invalid', 'That recipient list is invalid. Nothing was saved.'));
          }
          recipients = parsed as InviteManyRecipient[];
        } catch {
          return Promise.resolve(fail('invalid', 'That recipient list is invalid. Nothing was saved.'));
        }
      }
      return preApproveMany({
        emails: field(d, F.emails) ?? '',
        ...(recipients !== undefined && { recipients }),
        role: field(d, F.role) ?? '',
        ...(confirmed !== undefined && { confirmedOutside: confirmed }),
      });
    },
    inviteEligible: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      try {
        const emails = parseEmailsSelection(field(d, F.emails) ?? '');
        return inviteEligible({ emails });
      } catch (error) {
        return Promise.resolve(fail('invalid', error instanceof InputError ? error.message : 'That selection is invalid.'));
      }
    },
    removeEligible: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      try {
        const emails = parseEmailsSelection(field(d, F.emails) ?? '');
        return removeEligible({ emails });
      } catch (error) {
        return Promise.resolve(fail('invalid', error instanceof InputError ? error.message : 'That selection is invalid.'));
      }
    },
  });

  return Object.freeze({
    preApproveMany,
    inviteEligible,
    removeEligible,
    forms,
  });
}
