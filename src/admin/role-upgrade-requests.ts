/**
 * Operational role-upgrade request queue (`SiteSettingsTable` key `admin-role-upgrade-requests`).
 *
 * Allows signed-in lower-privilege members to request an operational role upgrade (for example,
 * from Viewer to Contributor, Analyst, or a site-defined custom role) without ever exposing
 * governance roles (`owner`, `superadmin`, or admin tiers).
 */
import { randomUUID } from 'node:crypto';
import { SITE_SETTING } from '../accounts/schema.js';
import { SettingConflictError, type SiteSettingsStore } from '../accounts/stores.js';
import { helpAddressOf, type SignInHelpSource } from '../accounts/sign-in-help.js';
import type { ServerAuth } from '../server/auth.js';
import { AuthError } from '../server/errors.js';
import {
  cleanProfileText,
  type ActionResult,
  type FormAction,
  type RequestableRoleOption,
  type RoleUpgradeRequest,
} from '../shared/admin-types.js';
import { roleUpgradeDecisionEmail, roleUpgradeRequestEmail } from '../shared/emails.js';
import { CORE_GOVERNANCE_ROLES, LEGACY_ADMIN_ROLES } from './role-policy.js';
import type { AuthTheme, ThemeFamily } from '../themes/index.js';
import { ACCOUNT_AUDIT_ACTIONS } from './audit-actions.js';
import { recordChange, type AuditLogStore } from './audit.js';
import type { EmailSender } from './mailer.js';
import type { SiteSettingsRolePolicyStore } from './role-policy.js';

const MAX_STORED_REQUESTS = 200;
const RESERVED_ADMIN_ROLES = new Set<string>([...CORE_GOVERNANCE_ROLES, ...LEGACY_ADMIN_ROLES]);

interface StoredRequestsDoc {
  readonly v: 1;
  readonly requests: readonly RoleUpgradeRequest[];
}

function parseDoc(raw: unknown): StoredRequestsDoc {
  if (!raw || typeof raw !== 'object') return { v: 1, requests: [] };
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.requests)) return { v: 1, requests: [] };
  const out: RoleUpgradeRequest[] = [];
  for (const item of obj.requests) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id.trim() : '';
    const sub = typeof r.sub === 'string' ? r.sub.trim() : '';
    const email = typeof r.email === 'string' ? r.email.trim().toLowerCase() : '';
    const requestedRoleId = typeof r.requestedRoleId === 'string' ? r.requestedRoleId.trim() : '';
    const status = r.status;
    if (
      !id ||
      !sub ||
      !email ||
      !requestedRoleId ||
      (status !== 'pending' && status !== 'approved' && status !== 'declined' && status !== 'withdrawn')
    ) {
      continue;
    }
    out.push({
      id,
      sub,
      email,
      displayName: cleanProfileText(r.displayName, 120) || email,
      currentRoleId: cleanProfileText(r.currentRoleId, 64) || 'member',
      requestedRoleId,
      ...(typeof r.organizationNote === 'string' && r.organizationNote.trim()
        ? { organizationNote: cleanProfileText(r.organizationNote, 120) }
        : {}),
      reason: cleanProfileText(r.reason, 500),
      status,
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString(),
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date(0).toISOString(),
      ...(typeof r.resolvedAt === 'string' && { resolvedAt: r.resolvedAt }),
      ...(typeof r.resolvedByEmail === 'string' && { resolvedByEmail: r.resolvedByEmail }),
      ...(typeof r.grantedRoleId === 'string' && { grantedRoleId: r.grantedRoleId }),
      ...(typeof r.decisionNote === 'string' && { decisionNote: r.decisionNote }),
    });
  }
  return { v: 1, requests: out };
}

function pruneAndSortRequests(list: readonly RoleUpgradeRequest[]): RoleUpgradeRequest[] {
  const sorted = [...list].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  if (sorted.length <= MAX_STORED_REQUESTS) return sorted;
  const pending = sorted.filter((r) => r.status === 'pending');
  const resolved = sorted.filter((r) => r.status !== 'pending');
  return [...pending, ...resolved.slice(0, Math.max(0, MAX_STORED_REQUESTS - pending.length))].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

export interface RoleUpgradeRequestStore {
  list(): Promise<readonly RoleUpgradeRequest[]>;
  countPending(): Promise<number>;
  getForUser(sub: string): Promise<{ readonly pending: RoleUpgradeRequest | null; readonly latest: RoleUpgradeRequest | null }>;
  submit(input: {
    sub: string;
    email: string;
    displayName: string;
    currentRoleId: string;
    requestedRoleId: string;
    organizationNote?: string;
    reason: string;
    allowedRoleIds: ReadonlySet<string>;
    now?: Date;
  }): Promise<RoleUpgradeRequest>;
  withdraw(input: { sub: string; email?: string; now?: Date }): Promise<RoleUpgradeRequest | null>;
  resolve(input: {
    id: string;
    decision: 'approved' | 'declined';
    grantedRoleId?: string;
    note?: string;
    actor: { sub: string; email?: string };
    now?: Date;
  }): Promise<RoleUpgradeRequest>;
}

export class RoleUpgradeConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoleUpgradeConflictError';
  }
}

export function createRoleUpgradeRequestStore(options: {
  settings: SiteSettingsStore;
  auditLog: AuditLogStore;
  settingName?: string;
}): RoleUpgradeRequestStore {
  const settingName = options.settingName ?? SITE_SETTING.roleUpgradeRequests;

  async function readWithVersion(): Promise<{ doc: StoredRequestsDoc; version: number }> {
    const row = await options.settings.get(settingName);
    return {
      doc: row ? parseDoc(row.value) : { v: 1, requests: [] },
      version: row?.version ?? 0,
    };
  }

  return {
    async list() {
      const { doc } = await readWithVersion();
      return pruneAndSortRequests(doc.requests);
    },

    async countPending() {
      const all = await this.list();
      return all.filter((r) => r.status === 'pending').length;
    },

    async getForUser(sub) {
      if (!sub) return { pending: null, latest: null };
      const all = await this.list();
      const mine = all.filter((r) => r.sub === sub).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      const pending = mine.find((r) => r.status === 'pending') ?? null;
      return { pending, latest: pending ?? mine[0] ?? null };
    },

    async submit(input) {
      const sub = input.sub.trim();
      const email = cleanProfileText(input.email, 254).toLowerCase();
      const reason = cleanProfileText(input.reason, 500);
      const requestedRoleId = input.requestedRoleId.trim();
      if (!sub || !email) throw new Error('auth-kit: signed-in user sub and email are required.');
      if (RESERVED_ADMIN_ROLES.has(requestedRoleId) || !input.allowedRoleIds.has(requestedRoleId)) {
        throw new Error(`Role "${requestedRoleId}" cannot be requested here.`);
      }
      if (reason.length < 5) {
        throw new Error('Add a short note explaining why you need this access (at least 5 characters).');
      }

      const now = input.now ?? new Date();
      const nowIso = now.toISOString();
      const actor = { sub, email };

      for (let attempt = 0; attempt < 2; attempt++) {
        const { doc, version } = await readWithVersion();
        const existingPending = doc.requests.find((r) => r.sub === sub && r.status === 'pending');
        if (existingPending) {
          throw new RoleUpgradeConflictError('You already have a pending role request.');
        }

        const organizationNote = cleanProfileText(input.organizationNote, 120);
        const created: RoleUpgradeRequest = {
          id: `rq_${randomUUID().slice(0, 12)}`,
          sub,
          email,
          displayName: cleanProfileText(input.displayName, 120) || email,
          currentRoleId: cleanProfileText(input.currentRoleId, 64) || 'member',
          requestedRoleId,
          ...(organizationNote ? { organizationNote } : {}),
          reason,
          status: 'pending',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextDoc: StoredRequestsDoc = { v: 1, requests: pruneAndSortRequests([created, ...doc.requests]) };

        try {
          await recordChange(options.auditLog, {
            intent: {
              actor,
              action: ACCOUNT_AUDIT_ACTIONS.roleUpgradeRequest,
              target: { sub, email },
              reason,
              before: { roleId: created.currentRoleId },
            },
            run: async (steps) => {
              await steps.call('SiteSettings.put', () =>
                options.settings.put(settingName, {
                  value: nextDoc,
                  expectedVersion: version,
                  by: actor,
                  now,
                }),
              );
              return { value: created, after: { requestId: created.id, requestedRoleId } };
            },
          });
          return created;
        } catch (err) {
          if (err instanceof SettingConflictError && attempt === 0) continue;
          throw err;
        }
      }
      throw new RoleUpgradeConflictError('Could not save your request because the queue changed at the same moment.');
    },

    async withdraw(input) {
      const sub = input.sub.trim();
      if (!sub) return null;
      const email = cleanProfileText(input.email, 254).toLowerCase() || undefined;
      const actor = { sub, ...(email !== undefined && { email }) };
      const now = input.now ?? new Date();
      const nowIso = now.toISOString();

      const { doc, version } = await readWithVersion();
      const idx = doc.requests.findIndex((r) => r.sub === sub && r.status === 'pending');
      if (idx === -1) return null;
      const existing = doc.requests[idx]!;
      const updated: RoleUpgradeRequest = {
        ...existing,
        status: 'withdrawn',
        updatedAt: nowIso,
        resolvedAt: nowIso,
        ...(email !== undefined && { resolvedByEmail: email }),
      };
      const nextRequests = [...doc.requests];
      nextRequests[idx] = updated;

      await recordChange(options.auditLog, {
        intent: {
          actor,
          action: ACCOUNT_AUDIT_ACTIONS.roleUpgradeWithdraw,
          target: { sub, email: existing.email },
          before: { requestId: existing.id, status: existing.status },
        },
        run: async (steps) => {
          await steps.call('SiteSettings.put', () =>
            options.settings.put(settingName, {
              value: { v: 1, requests: nextRequests },
              expectedVersion: version,
              by: actor,
              now,
            }),
          );
          return { value: updated, after: { requestId: updated.id, status: 'withdrawn' } };
        },
      });
      return updated;
    },

    async resolve(input) {
      const id = input.id.trim();
      const now = input.now ?? new Date();
      const nowIso = now.toISOString();
      const note = cleanProfileText(input.note, 500);
      const { doc, version } = await readWithVersion();
      const idx = doc.requests.findIndex((r) => r.id === id);
      if (idx === -1) throw new Error('That role upgrade request no longer exists.');
      const existing = doc.requests[idx]!;
      if (existing.status !== 'pending') {
        throw new RoleUpgradeConflictError(`That request has already been ${existing.status}.`);
      }

      const updated: RoleUpgradeRequest = {
        ...existing,
        status: input.decision,
        updatedAt: nowIso,
        resolvedAt: nowIso,
        ...(input.actor.email !== undefined && { resolvedByEmail: input.actor.email }),
        ...(input.decision === 'approved' && input.grantedRoleId ? { grantedRoleId: input.grantedRoleId } : {}),
        ...(note ? { decisionNote: note } : {}),
      };
      const nextRequests = [...doc.requests];
      nextRequests[idx] = updated;

      const auditAction =
        input.decision === 'approved' ? ACCOUNT_AUDIT_ACTIONS.roleUpgradeApprove : ACCOUNT_AUDIT_ACTIONS.roleUpgradeDecline;

      await recordChange(options.auditLog, {
        intent: {
          actor: input.actor,
          action: auditAction,
          target: { sub: existing.sub, email: existing.email },
          ...(note ? { reason: note } : {}),
          before: { requestId: existing.id, status: 'pending', requestedRoleId: existing.requestedRoleId },
        },
        run: async (steps) => {
          await steps.call('SiteSettings.put', () =>
            options.settings.put(settingName, {
              value: { v: 1, requests: nextRequests },
              expectedVersion: version,
              by: input.actor,
              now,
            }),
          );
          return {
            value: updated,
            after: {
              requestId: updated.id,
              status: updated.status,
              ...(updated.grantedRoleId ? { grantedRoleId: updated.grantedRoleId } : {}),
            },
          };
        },
      });
      return updated;
    },
  };
}

export interface RoleUpgradeActionsConfig<G extends string = string, C extends string = string> {
  auth: ServerAuth<G, C>;
  store: RoleUpgradeRequestStore;
  requestableRoles: readonly RequestableRoleOption[];
  siteName: string;
  originUrl: string;
  /** Operational capability checked when approving or declining requests. Default `'people.manage'`. */
  manageCapability?: C;
  /** Optional custom role store used when approving a custom role slug. */
  rolePolicyStore?: SiteSettingsRolePolicyStore;
  /** Callback to grant a non-governance Cognito group role when approving an operational group role. */
  grantRoleToUser?: (input: { sub: string; email: string; roleId: string; reason: string }) => Promise<ActionResult>;
  mailer?: EmailSender;
  help?: SignInHelpSource;
  theme?: AuthTheme | ThemeFamily;
  alertEmails?: readonly string[];
  onError?: (error: unknown, context: string) => void;
}

export interface RoleUpgradeActions {
  submitRequest(input: { requestedRoleId: string; reason: string; organizationNote?: string }): Promise<ActionResult>;
  withdrawRequest(): Promise<ActionResult>;
  approveRequest(input: { id: string; grantedRoleId?: string; note?: string }): Promise<ActionResult>;
  declineRequest(input: { id: string; note?: string }): Promise<ActionResult>;
  forms: {
    submit: FormAction;
    withdraw: FormAction;
    approve: FormAction;
    decline: FormAction;
  };
}

function authErrorToResult(error: unknown, fallback: string): ActionResult {
  if (error instanceof AuthError) {
    if (error.status === 401) return { ok: false, code: 'unauthenticated', error: error.message, changed: 'nothing' };
    if (error.status === 403) return { ok: false, code: 'forbidden', error: error.message, changed: 'nothing' };
    return { ok: false, code: 'unavailable', error: error.message, changed: 'nothing' };
  }
  return {
    ok: false,
    code: 'failed',
    error: error instanceof Error ? error.message : fallback,
    changed: 'nothing',
  };
}

/** Server actions + FormActions powering self-service role requests and Admin queue approval. */
export function createRoleUpgradeActions<G extends string = string, C extends string = string>(
  config: RoleUpgradeActionsConfig<G, C>,
): RoleUpgradeActions {
  const allowedIds = new Set(config.requestableRoles.map((r) => r.roleId).filter((id) => !RESERVED_ADMIN_ROLES.has(id)));
  const roleLabelFor = (roleId: string) =>
    config.requestableRoles.find((r) => r.roleId === roleId)?.label ?? roleId;
  const manageCap = (config.manageCapability ?? 'people.manage') as C;
  const report = (err: unknown, ctx: string) => config.onError?.(err, ctx);

  async function resolveHelpEmail(): Promise<string> {
    if (!config.help) return '';
    try {
      return await helpAddressOf(config.help);
    } catch {
      return '';
    }
  }

  async function submitRequest(input: {
    requestedRoleId: string;
    reason: string;
    organizationNote?: string;
  }): Promise<ActionResult> {
    let user;
    try {
      user = await config.auth.requireUser();
    } catch (err) {
      return authErrorToResult(err, 'Sign in required.');
    }
    const email = cleanProfileText(user.profile?.email, 254).toLowerCase();
    if (!email) {
      return { ok: false, code: 'invalid', error: 'Your session is missing a verified email address.', changed: 'nothing' };
    }
    const currentRoleId = user.groups.find((g) => allowedIds.has(g) || RESERVED_ADMIN_ROLES.has(g)) ?? 'member';
    if (RESERVED_ADMIN_ROLES.has(currentRoleId) || currentRoleId === input.requestedRoleId) {
      return { ok: false, code: 'refused', error: 'Your account already has that level of access.', changed: 'nothing' };
    }

    try {
      const created = await config.store.submit({
        sub: user.sub,
        email,
        displayName: cleanProfileText(user.profile?.name, 120) || email,
        currentRoleId,
        requestedRoleId: input.requestedRoleId,
        ...(input.organizationNote !== undefined && { organizationNote: input.organizationNote }),
        reason: input.reason,
        allowedRoleIds: allowedIds,
      });

      if (config.mailer && config.alertEmails && config.alertEmails.length > 0) {
        const helpEmail = await resolveHelpEmail();
        const origin = config.originUrl.replace(/\/$/, '');
        const rendered = roleUpgradeRequestEmail(
          { siteName: config.siteName, signInUrl: `${origin}/sign-in`, helpEmail, ...(config.theme !== undefined && { theme: config.theme }) },
          {
            requesterName: created.displayName,
            requesterEmail: created.email,
            requestedRoleLabel: roleLabelFor(created.requestedRoleId),
            ...(created.organizationNote ? { organizationNote: created.organizationNote } : {}),
            reason: created.reason,
            queueUrl: `${origin}/admin/people?view=requests`,
          },
        );
        void config.mailer
          .sendEmail({ to: [...config.alertEmails], email: rendered, ...(helpEmail ? { replyTo: [helpEmail] } : {}) })
          .catch((e) => report(e, 'roleUpgrade.alertEmail'));
      }

      return {
        ok: true,
        message: `Requested ${roleLabelFor(created.requestedRoleId)} access. An administrator has been notified.`,
        subject: { sub: created.sub, email: created.email },
      };
    } catch (err) {
      if (err instanceof RoleUpgradeConflictError || err instanceof SettingConflictError) {
        return { ok: false, code: 'conflict', error: err.message, changed: 'nothing' };
      }
      return {
        ok: false,
        code: 'invalid',
        error: err instanceof Error ? err.message : 'Could not submit your request.',
        changed: 'nothing',
      };
    }
  }

  async function withdrawRequest(): Promise<ActionResult> {
    let user;
    try {
      user = await config.auth.requireUser();
    } catch (err) {
      return authErrorToResult(err, 'Sign in required.');
    }
    try {
      const removed = await config.store.withdraw({
        sub: user.sub,
        ...(user.profile?.email !== undefined && { email: user.profile.email }),
      });
      return {
        ok: true,
        message: removed ? 'Withdrew your pending access request.' : 'No pending request to withdraw.',
      };
    } catch (err) {
      return authErrorToResult(err, 'Could not withdraw request.');
    }
  }

  async function approveRequest(input: { id: string; grantedRoleId?: string; note?: string }): Promise<ActionResult> {
    let actorUser;
    try {
      actorUser = await config.auth.requireCan(manageCap, { live: true });
    } catch (err) {
      return authErrorToResult(err, 'Permission denied.');
    }
    const all = await config.store.list();
    const targetReq = all.find((r) => r.id === input.id.trim());
    if (!targetReq) {
      return { ok: false, code: 'not_found', error: 'That role upgrade request was not found.', changed: 'nothing' };
    }
    const grantedRoleId = (input.grantedRoleId ?? targetReq.requestedRoleId).trim();
    if (RESERVED_ADMIN_ROLES.has(grantedRoleId)) {
      return { ok: false, code: 'refused', error: 'Governance roles cannot be granted from the upgrade queue.', changed: 'nothing' };
    }

    const actor = { sub: actorUser.sub, ...(actorUser.profile?.email !== undefined && { email: actorUser.profile.email }) };
    const reason = cleanProfileText(input.note, 500) || `Approved ${roleLabelFor(grantedRoleId)} upgrade request`;

    // Determine whether `grantedRoleId` is a custom role or Cognito group.
    if (config.rolePolicyStore) {
      const snapshot = await config.rolePolicyStore.get();
      if (snapshot.policy.customRoles.some((r) => r.id === grantedRoleId)) {
        await config.rolePolicyStore.assignCustomRole({
          sub: targetReq.sub,
          targetEmail: targetReq.email,
          customRoleId: grantedRoleId,
          reason,
          actor,
        });
      } else if (config.grantRoleToUser) {
        const res = await config.grantRoleToUser({ sub: targetReq.sub, email: targetReq.email, roleId: grantedRoleId, reason });
        if (!res.ok) return res;
      }
    } else if (config.grantRoleToUser) {
      const res = await config.grantRoleToUser({ sub: targetReq.sub, email: targetReq.email, roleId: grantedRoleId, reason });
      if (!res.ok) return res;
    }

    try {
      const resolved = await config.store.resolve({
        id: targetReq.id,
        decision: 'approved',
        grantedRoleId,
        ...(input.note !== undefined && { note: input.note }),
        actor,
      });

      if (config.mailer) {
        const helpEmail = await resolveHelpEmail();
        const origin = config.originUrl.replace(/\/$/, '');
        const email = roleUpgradeDecisionEmail(
          { siteName: config.siteName, signInUrl: `${origin}/sign-in`, helpEmail, ...(config.theme !== undefined && { theme: config.theme }) },
          {
            decision: 'approved',
            roleLabel: roleLabelFor(grantedRoleId),
            workspaceUrl: `${origin}/`,
            ...(resolved.decisionNote ? { note: resolved.decisionNote } : {}),
          },
        );
        void config.mailer
          .sendEmail({ to: [targetReq.email], email, ...(helpEmail ? { replyTo: [helpEmail] } : {}) })
          .catch((e) => report(e, 'roleUpgrade.approveEmail'));
      }

      return {
        ok: true,
        message: `Approved ${targetReq.email} for ${roleLabelFor(grantedRoleId)}.`,
        subject: { sub: targetReq.sub, email: targetReq.email },
      };
    } catch (err) {
      return {
        ok: false,
        code: err instanceof RoleUpgradeConflictError ? 'stale' : 'failed',
        error: err instanceof Error ? err.message : 'Could not update the request status.',
        changed: 'partly',
      };
    }
  }

  async function declineRequest(input: { id: string; note?: string }): Promise<ActionResult> {
    let actorUser;
    try {
      actorUser = await config.auth.requireCan(manageCap, { live: true });
    } catch (err) {
      return authErrorToResult(err, 'Permission denied.');
    }
    const actor = { sub: actorUser.sub, ...(actorUser.profile?.email !== undefined && { email: actorUser.profile.email }) };
    try {
      const resolved = await config.store.resolve({
        id: input.id,
        decision: 'declined',
        ...(input.note !== undefined && { note: input.note }),
        actor,
      });

      if (config.mailer) {
        const helpEmail = await resolveHelpEmail();
        const origin = config.originUrl.replace(/\/$/, '');
        const email = roleUpgradeDecisionEmail(
          { siteName: config.siteName, signInUrl: `${origin}/sign-in`, helpEmail, ...(config.theme !== undefined && { theme: config.theme }) },
          {
            decision: 'declined',
            roleLabel: roleLabelFor(resolved.requestedRoleId),
            workspaceUrl: `${origin}/`,
            ...(resolved.decisionNote ? { note: resolved.decisionNote } : {}),
          },
        );
        void config.mailer
          .sendEmail({ to: [resolved.email], email, ...(helpEmail ? { replyTo: [helpEmail] } : {}) })
          .catch((e) => report(e, 'roleUpgrade.declineEmail'));
      }

      return {
        ok: true,
        message: `Declined role upgrade request from ${resolved.email}.`,
        subject: { sub: resolved.sub, email: resolved.email },
      };
    } catch (err) {
      return {
        ok: false,
        code: err instanceof RoleUpgradeConflictError || err instanceof SettingConflictError ? 'stale' : 'failed',
        error: err instanceof Error ? err.message : 'Could not decline request.',
        changed: 'nothing',
      };
    }
  }

  const formStr = (data: FormData, key: string) => {
    const v = data.get(key);
    return typeof v === 'string' ? v : '';
  };

  const forms: RoleUpgradeActions['forms'] = {
    submit: (_prev, data) =>
      submitRequest({
        requestedRoleId: formStr(data, 'requestedRoleId'),
        reason: formStr(data, 'reason'),
        organizationNote: formStr(data, 'organizationNote'),
      }),
    withdraw: () => withdrawRequest(),
    approve: (_prev, data) =>
      approveRequest({
        id: formStr(data, 'id'),
        ...(formStr(data, 'grantedRoleId') ? { grantedRoleId: formStr(data, 'grantedRoleId') } : {}),
        ...(formStr(data, 'note') ? { note: formStr(data, 'note') } : {}),
      }),
    decline: (_prev, data) =>
      declineRequest({
        id: formStr(data, 'id'),
        ...(formStr(data, 'note') ? { note: formStr(data, 'note') } : {}),
      }),
  };

  return Object.freeze({
    submitRequest,
    withdrawRequest,
    approveRequest,
    declineRequest,
    forms: Object.freeze(forms),
  });
}
