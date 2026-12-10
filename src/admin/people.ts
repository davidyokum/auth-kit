import { type SignInSettings, normalizeSignIn } from '../shared/sign-in-mode.js';
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import type { AuthUser, ServerAuth } from '../server/auth.js';
import { ForbiddenError } from '../server/errors.js';
import { ADMIN_ROLE_RANK, OWNER_GROUP, STANDARD_GROUPS, type StandardGroup } from '../shared/policy.js';
import {
  type Fail,
  InputError,
  authFailure,
  checked,
  contextOf,
  defaultRequestContext,
  emailOf,
  fail,
  outsideDomains,
  record,
  subOf,
  text,
} from './action-kit.js';
import { type AuditLogStore, type AuditedRun, runAudited } from './audit.js';
import { PEOPLE_AUDIT_ACTIONS } from './audit-actions.js';
import { describeAwsError } from './aws-errors.js';
import { CognitoAdmin, type CognitoPerson } from './cognito-admin.js';
import { peopleActionDetails, roleLabel } from './copy.js';
import {
  type GuardrailResult,
  type InviteMode,
  type InviteStatus,
  type PeopleAction,
  PEOPLE_ACTION_CAPABILITY,
  adminGroupsOf,
  checkPeopleAction,
  highestAdminRole,
  inviteExpiresAt,
  inviteStatus,
  isKnownRole,
  isStandardGroup,
  roleRank,
} from './guardrails.js';
import { INVITE_MANY_MAX_CHARS, parseInviteList } from './invite-list.js';
import { InviteMisconfiguredError, createInvitedAccount, removeInvitedAccount, sendInviteEmail } from './invite-core.js';
import type { InviteWelcomeStore } from './directory-store.js';
import type { EmailSender, InviteMailer, OwnerAlertNotifier, OwnerInviteWarningNotifier, OwnershipTransferAlert, SuperadminGrantAlert } from './mailer.js';
import { ACCOUNT_AUDIT_ACTIONS } from './audit-actions.js';
import { type SignInHelpSource, helpAddressOf } from '../accounts/sign-in-help.js';
import { type AccessRequest, AccessRequestConflictError, type AccessRequestStore, isRequestId } from '../accounts/stores.js';
import { requestDeclinedEmail } from '../shared/emails.js';
import type { AuthTheme, ThemeFamily } from '../themes/index.js';
import { ADMIN_POLICY } from './policy.js';
import { type QuotaLimiterOptions, type Sleep, createQuotaLimiter } from './quota.js';
import { type SweepResult, sweepFor } from './sweep.js';
import {
  type ActionResult,
  type ActivityPage,
  type AuditActor,
  type AuditEvent,
  type AuditLogQuery,
  type AuditRequestContext,
  type ChangeRoleInput,
  type DeleteUserInput,
  type FormAction,
  type InviteInput,
  type InviteManyInput,
  type InviteManyRecipient,
  type InviteManyResult,
  type InviteManySkip,
  INVITE_MANY_MAX,
  INVITE_MANY_TIME_BUDGET_MS,
  MEMBER_ROLE,
  PEOPLE_FORM_FIELDS,
  type PeopleList,
  type PersonRow,
  type TargetInput,
  type TransferOwnershipInput,
  type AccessRequestList,
  type ApproveRequestInput,
  type DeclineRequestInput,
  type DeclineRequestsInput,
  type DeclineRequestsResult,
  type DeclineRequestsSkip,
  type DeclineRequestsSkipStatus,
  DECLINE_REQUESTS_MAX,
} from './types.js';


export interface PeopleAdminConfig<G extends string = string, C extends string = string> {
  /** The app's server auth. Every action re-reads the acting person's status and groups live. */
  auth: ServerAuth<G, C>;
  auditLog: AuditLogStore;
  siteName: string;
  /** Absolute sign-in URL used in invite emails. */
  signInUrl: string;
  /** Default `emailed-code` (everyday pools). The Tier 3 admin pool uses `temporary-password`. */
  inviteMode?: InviteMode;
  /**
   * How people sign in (ADR 0029), the same `signIn` setting the preset gets: a Simple site's invites
   * say the emailed code is all there is. Default: whatever the mailer says (`createSesInviteMailer`'s
   * `site.signIn`), else Full.
   */
  signIn?: SignInSettings;
  /**
   * Sends the branded invite. Required in `emailed-code` mode. `createSesInviteMailer` also sends the
   * owner's alerts (a Super admin grant, an ownership transfer), so it serves as `ownerAlerts` too,
   * and the last-owner warning `expireStaleInvites` sends when it leaves the owner's unused invite open.
   */
  mailer?: InviteMailer & Partial<OwnerAlertNotifier> & Partial<OwnerInviteWarningNotifier>;
  /**
   * The owner's alerts: the owner is told when someone is made Super admin, and the previous and new
   * owner are told when ownership moves. Both changes require it: with no notifier the change is
   * refused, and if the alert fails the change is undone. Default: the mailer's methods (SES, from the
   * site's sender) when it has them.
   */
  ownerAlerts?: Partial<OwnerAlertNotifier>;
  /**
   * Email domains invites normally go to. An invite outside them needs `confirmOutsideDomain` (for
   * "Add several at once", `confirmedOutside`: the outside addresses themselves), because an invite to a mistyped address is a live account for whoever owns that inbox.
   */
  inviteDomains?: readonly string[];
  /** Days a disabled account waits before an owner can delete it. Default 90; 0 turns the wait off. */
  deleteRetentionDays?: number;
  /**
   * Removes the person's access to items when they're disabled: their resource roles (pass
   * `createResourceActions(…).removeResourceMemberships` from `auth-kit/resources`), or memberships
   * in the app's own database. Its return value is logged as part of the result's `after`
   * (`resourceMemberships`). Disabling is never blocked by it: an item left without a Manager is
   * reported, and site admins who manage people can still manage it.
   */
  removeResourceMemberships?: (person: { sub: string; username: string; email: string }) => Promise<unknown>;
  /** @deprecated Renamed `removeResourceMemberships` (ADR 0022); this name is accepted for one release. */
  removeRecordMemberships?: (person: { sub: string; username: string; email: string }) => Promise<unknown>;
  /**
   * Called after each completed change's result row is written: grants and removals should alert a
   * named person (03 §2). Failures are reported to `onError`, never to the admin.
   */
  onChange?: (event: AuditEvent) => void | Promise<void>;
  /** Errors the actions handle without failing (a refused row or an alert that couldn't be written). */
  onError?: (error: unknown, context: string) => void;
  /** The site's family or theme, for the invite email (colors, footer identity line). Default personal. */
  theme?: AuthTheme | ThemeFamily;
  /** The help address in effect (an address, or `createSignInHelp` from `auth-kit/accounts`): the emails' "Help:" line. */
  help?: SignInHelpSource;
  /** Optional site-wide welcome paragraph added to outgoing invite emails (`createInviteWelcomeStore`). */
  inviteWelcome?: InviteWelcomeStore | (() => Promise<string | null>);
  /**
   * The access-request queue (`accountCreation` mode `request`, or `domains` with `requestsAlso`;
   * ADR 0023): the People page's "Pending requests" tab, approve (the ordinary invite), and decline.
   */
  accessRequests?: AccessRequestStore;
  /**
   * Send "Your request wasn’t approved" when a request is declined (REPORT §5.2k). Default false:
   * declining is silent. A bulk decline (`declineRequests`) is silent either way.
   */
  notifyOnDecline?: boolean;
  /** Sends the decline note (`createSesInviteMailer` is one). Default: the mailer, when it can. */
  emailSender?: EmailSender;
  /** Inject a Cognito client (tests). Default: one for the pool's region, with retries left to auth-kit. */
  cognito?: CognitoIdentityProviderClient;
  quota?: QuotaLimiterOptions;
  /** Where the audit log's request context comes from. Default: Next's `headers()`. */
  requestContext?: () => Promise<AuditRequestContext>;
  /** The People list stops here (and says so). Default 5000. */
  maxPeople?: number;
  now?: () => number;
  sleep?: Sleep;
}


export interface PeopleActions {
  /** Everyone, with live status and groups: a ListUsers snapshot joined with ListUsersInGroup. Needs `people.read`. */
  listPeople(): Promise<PeopleList>;
  /** AdminCreateUser with no password and no `email_verified`; AdminAddUserToGroup; the invite email. */
  invite(input: InviteInput): Promise<ActionResult>;
  /**
   * "Add several at once" (ADR 0029): up to `INVITE_MANY_MAX` pasted addresses, as Member or an app
   * role, each the ordinary invite (its own checks, audit entry, and email). Nothing is sent when any
   * address isn't one, or when one is outside `inviteDomains` and isn't in `confirmedOutside` (the
   * refusal returns the list to confirm). An address that already has an account is skipped and
   * named; a failure stops the rest, and so does a 20-second budget (the rest are named as not sent).
   */
  inviteMany(input: InviteManyInput): Promise<InviteManyResult>;
  /** Sends the invite again. Never resets an account; only for an invite nobody has used. */
  resend(input: TargetInput): Promise<ActionResult>;
  /** AdminRemoveUserFromGroup / AdminAddUserToGroup, with a reason; promotions need a recent sign-in. Never grants `owner`. */
  changeRole(input: ChangeRoleInput): Promise<ActionResult>;
  /**
   * The owner hands the site to someone who has signed in: they become the owner, the previous owner
   * becomes Super admin, both are emailed. Owner only, with a reason, their address typed out, and a
   * recent sign-in. The new owner is added before the previous one is removed, so a partial failure
   * can leave two owners (the People page flags it) but never none.
   */
  transferOwnership(input: TransferOwnershipInput): Promise<ActionResult>;
  /** AdminDisableUser, then removes admin roles and access to items (`removeResourceMemberships`). */
  disable(input: TargetInput): Promise<ActionResult>;
  /** AdminEnableUser. Old sessions stay ended; access is member-only until a role is granted again. */
  enable(input: TargetInput): Promise<ActionResult>;
  /** AdminUserGlobalSignOut. Not removal. */
  signOutEverywhere(input: TargetInput): Promise<ActionResult>;
  /** AdminDeleteUser: the owner and Super admins, after disabling and the retention period, with the address typed out. */
  deleteUser(input: DeleteUserInput): Promise<ActionResult>;
  /**
   * Disables unaccepted invites older than 7 days, as the acting admin, except the site's last
   * owner's: that one is skipped (`skipped`), logged, and the owner warned through the mailer.
   */
  expireStaleInvites(): Promise<SweepResult | { error: ActionResult }>;
  /** The Activity page: merged audit entries, newest first. Needs `audit.read`. */
  listActivity(query?: AuditLogQuery): Promise<ActivityPage>;
  /** Pending access requests, newest first (the badge counts them). Needs `people.manage`. */
  listAccessRequests(): Promise<AccessRequestList>;
  /**
   * Approves a request: the ordinary invite (default Member), then the request is marked approved.
   * The account's name is the approver's `name` when given, else the one the requester typed. Needs
   * `people.manage`.
   */
  approveRequest(input: ApproveRequestInput): Promise<ActionResult>;
  /** Declines a request: removed from the queue, silently unless `notifyOnDecline`. Needs `people.manage`. */
  declineRequest(input: DeclineRequestInput): Promise<ActionResult>;
  /**
   * Declines up to 100 pending requests in one go (a flood of junk requests): `people.manage`, checked
   * live, as a single decline. Each request is settled with the store's conditional write; one that
   * isn't pending any more is left alone and reported (`skipped`). One audit entry (intent, then
   * result) lists the requests' IDs and addresses, never what the requesters typed.
   *
   * Always silent, even with `notifyOnDecline`: the addresses in a flood are whoever the sender chose,
   * and mailing them would make the site send mail for an attacker.
   */
  declineRequests(input: DeclineRequestsInput): Promise<DeclineRequestsResult>;
  /** The same actions taking FormData, for `useActionState` and `auth-kit/admin/ui`. */
  readonly forms: PeopleFormActions;
}

export interface PeopleFormActions {
  invite: FormAction;
  /** `emails` (the pasted text), `role`, and `confirmedOutside` (the outside addresses the admin checked). */
  inviteMany: FormAction;
  approveRequest: FormAction;
  declineRequest: FormAction;
  /** Every `id` field in the form, and `reason`. */
  declineRequests: FormAction;
  resend: FormAction;
  changeRole: FormAction;
  transferOwnership: FormAction;
  disable: FormAction;
  enable: FormAction;
  signOutEverywhere: FormAction;
  deleteUser: FormAction;
}

class OwnerAlertFailedError extends Error {
  constructor(cause: unknown, undone: boolean, what: 'grant' | 'transfer') {
    const change = what === 'grant' ? 'the Super admin grant' : 'the ownership transfer';
    const check = what === 'grant' ? "this person's role" : 'who holds the owner role';
    super(
      undone
        ? `Couldn't send the owner's alert (${describeAwsError(cause)}), so ${change} was undone. Nothing changed; try again.`
        : `Couldn't send the owner's alert (${describeAwsError(cause)}), and undoing ${change} failed too: check ${check} now. The audit log shows each call.`,
      { cause },
    );
    this.name = 'OwnerAlertFailedError';
  }
}


// ---- The actions --------------------------------------------------------------------------------

interface Target {
  person: CognitoPerson;
  groups: string[];
  invite: InviteStatus;
}

interface Acting<C extends string> {
  user: AuthUser<C>;
  actor: AuditActor;
  request: AuditRequestContext;
}

/**
 * The People page's server actions. Create once (in a server-only module) and call from your own
 * `'use server'` file:
 *
 * ```ts
 * // lib/admin.ts
 * export const people = createPeopleActions({ auth, auditLog, mailer, siteName: 'Example Reports', signInUrl: 'https://reports.example.org/sign-in' });
 *
 * // app/admin/people/actions.ts
 * 'use server';
 * import { people } from '@/lib/admin';
 * export async function invite(previous: ActionResult | null, data: FormData) { return people.forms.invite(previous, data); }
 * ```
 *
 * Every action, in order: `requireCan(<capability>, { live: true })` (status and groups re-read from
 * Cognito); input checks; the target re-read from Cognito; `checkPeopleAction` (with the live owner
 * count when an owner changes another owner's role); a recent sign-in for promotions, transfers, and
 * deletions; then the audit intent row, the Cognito calls, and the result row (`runAudited`). A
 * refusal is logged too.
 */
export function createPeopleActions<G extends string, C extends string>(config: PeopleAdminConfig<G, C>): PeopleActions {
  const { auth, auditLog } = config;
  const mode: InviteMode = config.inviteMode ?? 'emailed-code';
  if (mode === 'emailed-code' && !config.mailer) {
    throw new Error('auth-kit: emailed-code invites need a mailer (Cognito’s own invite is suppressed). See createSesInviteMailer.');
  }
  if (!config.siteName) throw new Error('auth-kit: createPeopleActions needs a siteName.');
  if (config.removeResourceMemberships && config.removeRecordMemberships && config.removeResourceMemberships !== config.removeRecordMemberships) {
    throw new Error('auth-kit: pass removeResourceMemberships only (removeRecordMemberships is its old name).');
  }
  let signInUrl: URL;
  try {
    signInUrl = new URL(config.signInUrl);
  } catch {
    throw new Error('auth-kit: signInUrl must be an absolute URL.');
  }
  const localHost = signInUrl.hostname === 'localhost' || signInUrl.hostname.endsWith('.localhost') || signInUrl.hostname === '127.0.0.1';
  if (signInUrl.protocol !== 'https:' && !(signInUrl.protocol === 'http:' && localHost)) {
    throw new Error('auth-kit: signInUrl must use https (http only for localhost).');
  }
  const signInMode = config.signIn !== undefined ? normalizeSignIn(config.signIn, 2, 'createPeopleActions signIn').mode : undefined;
  const now = config.now ?? Date.now;
  const retentionDays = config.deleteRetentionDays ?? ADMIN_POLICY.deleteRetentionDays;
  const maxPeople = config.maxPeople ?? ADMIN_POLICY.maxPeople;
  const inviteDomains = (config.inviteDomains ?? []).map((d) => d.toLowerCase().replace(/^@/, ''));
  const details = peopleActionDetails(mode, signInMode !== undefined ? { signInMode } : {});
  // Each owner alert comes from ownerAlerts, else the mailer; a change whose alert isn't configured is refused.
  const alertSource = (method: keyof OwnerAlertNotifier): Partial<OwnerAlertNotifier> | undefined =>
    typeof config.ownerAlerts?.[method] === 'function' ? config.ownerAlerts : typeof config.mailer?.[method] === 'function' ? config.mailer : undefined;
  const grantAlerts = alertSource('superadminGranted');
  const transferAlerts = alertSource('ownershipTransferred');
  const sendGrantAlert = grantAlerts ? (alert: SuperadminGrantAlert) => grantAlerts.superadminGranted!(alert) : undefined;
  const sendTransferAlert = transferAlerts ? (alert: OwnershipTransferAlert) => transferAlerts.ownershipTransferred!(alert) : undefined;
  const report = (error: unknown, context: string) => {
    try {
      config.onError?.(error, context);
    } catch {
      // A broken error hook must not break an action.
    }
  };

  let client = config.cognito;
  let admin: CognitoAdmin | undefined;
  const limiter = createQuotaLimiter({ ...(config.sleep !== undefined && { sleep: config.sleep }), ...config.quota });
  const cognito = (): CognitoAdmin =>
    (admin ??= new CognitoAdmin(
      (client ??= new CognitoIdentityProviderClient({ region: auth.pool.region, maxAttempts: 1 })),
      auth.pool.userPoolId,
      limiter,
    ));
  const warningNotifier: OwnerInviteWarningNotifier | undefined =
    typeof config.mailer?.ownerInviteUnused === 'function' ? (config.mailer as OwnerInviteWarningNotifier) : undefined;
  const sweep = () =>
    sweepFor({
      cognito: cognito(),
      auditLog,
      mode,
      now,
      maxPeople,
      ...(warningNotifier !== undefined && {
        ownerWarnings: { notifier: warningNotifier, siteName: config.siteName, signInUrl: signInUrl.toString() },
      }),
      ...(config.sleep !== undefined && { sleep: config.sleep }),
    });

  const groupsKnown = (): string[] => [...new Set<string>([...STANDARD_GROUPS, ...auth.capabilities.groups])];
  const statusOf = (p: CognitoPerson): InviteStatus =>
    inviteStatus(p, new Date(now()), { mode, warnDays: ADMIN_POLICY.inviteWarnDays });

  async function acting(capability: string): Promise<Acting<C>> {
    const user = await auth.requireCan(capability as C, { live: true });
    const request: AuditRequestContext = await (config.requestContext ?? defaultRequestContext)().catch((): AuditRequestContext => ({}));
    return {
      user,
      actor: { sub: user.sub, ...(user.profile?.email !== undefined && { email: user.profile.email }) },
      request: { ...request, requestId: request.requestId ?? globalThis.crypto.randomUUID() },
    };
  }

  /** A refusal by an authorized person: logged (best effort), never a change. */
  async function refuse(
    who: Acting<C>,
    action: string,
    target: Target | { email: string } | null,
    guardrail: string,
    message: string,
    extra: { after?: unknown; reason?: string } = {},
  ): Promise<Fail> {
    try {
      await auditLog.append({
        phase: 'refused',
        actor: who.actor,
        action,
        ...(target && {
          target: 'person' in target ? { sub: target.person.sub, email: target.person.email } : { email: target.email },
        }),
        ...(target && 'person' in target && { before: { adminRole: highestAdminRole(target.groups), enabled: target.person.enabled } }),
        ...(extra.after !== undefined && { after: extra.after }),
        ...(extra.reason !== undefined && { reason: extra.reason }),
        error: `${guardrail}: ${message}`,
        ...contextOf(who.request),
      });
    } catch (error) {
      report(error, `audit: couldn't log a refused ${action}`);
    }
    return fail('refused', message, { guardrail });
  }

  /** Logs a forbidden attempt when the person is at least signed in (best effort). */
  async function logForbidden(action: string, error: unknown): Promise<void> {
    if (!(error instanceof ForbiddenError)) return;
    try {
      const user = await auth.getUser();
      if (!user) return;
      await auditLog.append({
        phase: 'refused',
        actor: { sub: user.sub, ...(user.profile?.email !== undefined && { email: user.profile.email }) },
        action,
        error: `capability: ${error.message}`,
      });
    } catch (logError) {
      report(logError, `audit: couldn't log a forbidden ${action}`);
    }
  }

  async function loadTarget(sub: string): Promise<Target | null> {
    const person = await cognito().findBySub(sub);
    if (!person) return null;
    const groups = await cognito().groupsOf(person.username);
    return { person, groups, invite: statusOf(person) };
  }

  /** Enabled owners right now, or undefined when Cognito can't say (the guardrail treats that as "no"). */
  async function ownerCount(): Promise<number | undefined> {
    try {
      return (await cognito().listGroupMembers(OWNER_GROUP)).filter((p) => p.enabled).length;
    } catch (error) {
      report(error, 'cognito: owner count');
      return undefined;
    }
  }

  function guard(who: Acting<C>, action: PeopleAction, target: Target | undefined, extra: { toRole?: string; ownerCount?: number; reason?: string }): GuardrailResult {
    return checkPeopleAction({
      action,
      knownRoles: groupsKnown(),
      actor: { sub: who.user.sub, groups: who.user.groups, capabilities: who.user.capabilities },
      ...(target && { target: { sub: target.person.sub, groups: target.groups, enabled: target.person.enabled, invite: target.invite } }),
      ...extra,
    });
  }

  async function notify(run: AuditedRun<unknown>): Promise<void> {
    if (run.kind === 'not-started' || !run.result || !config.onChange) return;
    if (run.kind === 'failed' && !run.changed) return;
    try {
      await config.onChange(run.result);
    } catch (error) {
      report(error, 'onChange');
    }
  }

  /** Turns a run into what the screen says. */
  async function finish<T>(
    run: AuditedRun<T>,
    words: { ok: (value: T) => string; partial?: (error: unknown) => string },
    subject?: (value: T) => { sub: string; email?: string },
  ): Promise<ActionResult> {
    await notify(run);
    switch (run.kind) {
      case 'not-started':
        report(run.error, 'audit: intent write failed');
        return fail('audit_unavailable', "Couldn't write the audit log, so nothing was changed. Try again in a moment.");
      case 'failed': {
        const missing = run.result === undefined;
        if (missing) report(run.resultError, 'audit: result write failed');
        const why =
          run.error instanceof InviteMisconfiguredError || run.error instanceof OwnerAlertFailedError
            ? run.error.message
            : run.changed && words.partial
              ? words.partial(run.error)
              : `${describeAwsError(run.error)} ${run.changed ? 'Part of the change was made; the audit log shows which calls succeeded.' : 'Nothing was changed.'}`;
        return fail('failed', missing ? `${why} The audit log shows the attempt, but not its result.` : why, {
          changed: run.changed ? 'partly' : 'nothing',
          auditId: run.intent.id,
        });
      }
      case 'done':
        if (run.result === undefined) {
          report(run.resultError, 'audit: result write failed');
          return fail(
            'audit_incomplete',
            `${words.ok(run.value)} But its result couldn't be added to the audit log: the change is logged as attempted, with its outcome not recorded.`,
            { changed: 'yes', auditId: run.intent.id },
          );
        }
        return { ok: true, message: words.ok(run.value), auditId: run.result.id, ...(subject && { subject: subject(run.value) }) };
    }
  }

  /** Authorize, parse, and load the target; any failure becomes an ActionResult. */
  async function begin<P extends { sub: string }>(
    action: PeopleAction,
    input: unknown,
    parse: (raw: Record<string, unknown>) => P,
  ): Promise<{ who: Acting<C>; input: P; target: Target } | Fail> {
    const auditAction = PEOPLE_AUDIT_ACTIONS[action];
    let who: Acting<C>;
    try {
      who = await acting(PEOPLE_ACTION_CAPABILITY[action]);
    } catch (error) {
      await logForbidden(auditAction, error);
      return authFailure(error) ?? fail('unavailable', describeAwsError(error));
    }
    let parsed: P;
    try {
      parsed = parse(record(input));
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'That request is invalid.');
    }
    let target: Target | null;
    try {
      target = await loadTarget(parsed.sub);
    } catch (error) {
      return fail('unavailable', `Couldn't read this person from Cognito: ${describeAwsError(error)} Nothing was changed.`);
    }
    if (!target) return fail('not_found', 'That person no longer exists.');
    return { who, input: parsed, target };
  }

  function stepUp(who: Acting<C>, needed: boolean): Fail | null {
    if (!needed) return null;
    try {
      auth.requireRecentSignIn(who.user);
      return null;
    } catch (error) {
      return authFailure(error) ?? fail('step_up_required', 'Please sign in again to confirm this action.');
    }
  }

  const base = (who: Acting<C>, action: string, target: Target) => ({
    actor: who.actor,
    action,
    target: { sub: target.person.sub, email: target.person.email },
    ...contextOf(who.request),
  });

  const parseTarget = (raw: Record<string, unknown>): TargetInput => {
    const reason = text(raw.reason, 'Reason', ADMIN_POLICY.reasonMaxLength);
    return { sub: subOf(raw.sub), ...(reason !== undefined && { reason }) };
  };

  const who = (t: Target) => t.person.name ?? t.person.email;

  // ---- the owner's alerts ----------------------------------------------------------------------
  // Only the owner grants Super admin, and each grant needs a fresh sign-in and an alert to the owner.

  const GRANT_ALERT_MISSING =
    'Granting Super admin alerts the owner, and no owner alert is configured (ownerAlerts, or a mailer that sends them). Nothing changed.';
  const TRANSFER_ALERT_MISSING =
    'Transferring ownership alerts the previous and the new owner, and no owner alert is configured (ownerAlerts, or a mailer that sends them). Nothing changed.';

  /** Reads the owner (after the grant) and alerts them; returns who was told. */
  async function alertOwnerOfGrant(
    steps: Parameters<Parameters<typeof runAudited>[1]['run']>[0],
    who: Acting<C>,
    grantedTo: { sub: string; email: string; name?: string },
    via: 'changeRole' | 'invite',
    reason: string | undefined,
  ): Promise<string[]> {
    const owners = (await cognito().listGroupMembers(OWNER_GROUP))
      .filter((p) => p.enabled)
      .map((p) => ({ sub: p.sub, email: p.email, ...(p.name !== undefined && { name: p.name }) }));
    await steps.call(`Super admin alert (to the owner${owners.length === 1 ? '' : `s, ${owners.length}`})`, () =>
      sendGrantAlert!({
        siteName: config.siteName,
        owners,
        grantedTo,
        grantedBy: who.actor,
        via,
        ...(reason !== undefined && { reason }),
        at: new Date(now()),
        context: who.request,
      }),
    );
    return owners.map((o) => o.email);
  }

  // ---- invite ---------------------------------------------------------------------------------

  interface InviteFields {
    email: string;
    role: string;
    name?: string;
    reason?: string;
  }

  async function invite(input: InviteInput): Promise<ActionResult> {
    const auditAction = PEOPLE_AUDIT_ACTIONS.invite;
    let acting_: Acting<C>;
    try {
      acting_ = await acting(PEOPLE_ACTION_CAPABILITY.invite);
    } catch (error) {
      await logForbidden(auditAction, error);
      return authFailure(error) ?? fail('unavailable', describeAwsError(error));
    }
    let fields: InviteFields, confirmOutside: boolean;
    try {
      const raw = record(input);
      const email = emailOf(raw.email);
      // Role names are taken verbatim: no trimming or case folding (a near-miss is refused, not guessed).
      const role = typeof raw.role === 'string' ? raw.role : '';
      if (!isKnownRole(role, groupsKnown())) throw new InputError('Choose a role this site has.');
      const name = text(raw.name, 'Name', ADMIN_POLICY.nameMaxLength);
      const reason = text(raw.reason, 'Reason', ADMIN_POLICY.reasonMaxLength);
      fields = { email, role, ...(name !== undefined && { name }), ...(reason !== undefined && { reason }) };
      confirmOutside = checked(raw.confirmOutsideDomain);
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'That request is invalid.');
    }

    if (outsideDomains(fields.email, inviteDomains) && !confirmOutside) {
      return fail(
        'refused',
        `${fields.email} is outside this site's usual domains (${inviteDomains.join(', ')}). An invite to a mistyped address is a live account for whoever owns that inbox. Check it, then confirm to send.`,
        { guardrail: 'domain' },
      );
    }
    return inviteAs(acting_, fields, { auditAction });
  }

  // ---- invite several -------------------------------------------------------------------------

  /** The addresses in pasted text (`parseInviteList`): checked, lowercased, and without repeats. */
  function addressesOf(value: unknown): string[] {
    const pieces = typeof value === 'string' ? [value] : Array.isArray(value) && value.every((v) => typeof v === 'string') ? value : null;
    if (!pieces) throw new InputError('Paste the email addresses to invite.');
    const parsed = parseInviteList(pieces.join('\n'));
    if (parsed.tooLong) throw new InputError(`That’s more text than ${INVITE_MANY_MAX} addresses need. Paste at most ${INVITE_MANY_MAX} at a time. Nothing was sent.`);
    const raw = parsed.addresses;
    if (raw.length === 0 && parsed.unreadable.length === 0) throw new InputError('Paste the email addresses to invite.');
    const bad: string[] = [...parsed.unreadable];
    const emails: string[] = [];
    for (const token of raw) {
      try {
        const email = emailOf(token);
        if (!emails.includes(email)) emails.push(email);
      } catch {
        bad.push(token.slice(0, 60));
      }
    }
    if (bad.length > 0) throw new InputError(`${bad.length === 1 ? 'This isn’t an email address' : 'These aren’t email addresses'}: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? `, and ${bad.length - 5} more` : ''}. Fix ${bad.length === 1 ? 'it' : 'them'}, then send again. Nothing was sent.`);
    if (emails.length > INVITE_MANY_MAX) throw new InputError(`Add at most ${INVITE_MANY_MAX} people at a time (that list has ${emails.length}). Nothing was sent.`);
    return emails;
  }

  /** The outside addresses an admin confirmed (sent back from the refusal), lowercased; unreadable pieces are ignored. */
  function confirmedAddresses(value: unknown): string[] {
    if (value === undefined || value === null || value === '' || value === false) return [];
    const pieces = typeof value === 'string' ? [value] : Array.isArray(value) && value.every((v) => typeof v === 'string') ? value : null;
    if (!pieces) throw new InputError('That confirmation is invalid. Nothing was sent.');
    const out: string[] = [];
    for (const piece of parseInviteList(pieces.join('\n')).addresses) {
      try {
        out.push(emailOf(piece));
      } catch {
        // Not an address: it confirms nothing.
      }
    }
    return out;
  }

  /** Structured recipients (`email`, optional `name` or `firstName`/`lastName`) or plain `emails`. */
  function recipientsOf(raw: Record<string, unknown>): Array<{ email: string; name?: string }> {
    if (raw.recipients === undefined) {
      return addressesOf(raw.emails).map((email) => ({ email }));
    }
    if (!Array.isArray(raw.recipients)) {
      throw new InputError('That recipient list is invalid. Nothing was sent.');
    }
    if (raw.recipients.length === 0) {
      throw new InputError('Paste the email addresses to invite.');
    }
    const bad: string[] = [];
    const seen = new Set<string>();
    const out: Array<{ email: string; name?: string }> = [];
    for (const item of raw.recipients) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        throw new InputError('That recipient list is invalid. Nothing was sent.');
      }
      const obj = item as Record<string, unknown>;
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
      let name: string | undefined;
      if (obj.name !== undefined && obj.name !== null && obj.name !== '') {
        name = text(obj.name, 'Name', ADMIN_POLICY.nameMaxLength);
      } else {
        const first = text(obj.firstName, 'First name', ADMIN_POLICY.nameMaxLength);
        const last = text(obj.lastName, 'Last name', ADMIN_POLICY.nameMaxLength);
        const joined = [first, last].filter(Boolean).join(' ');
        if (joined) name = text(joined, 'Name', ADMIN_POLICY.nameMaxLength);
      }
      out.push({ email, ...(name !== undefined && { name }) });
    }
    if (bad.length > 0) {
      throw new InputError(
        `${bad.length === 1 ? 'This isn’t an email address' : 'These aren’t email addresses'}: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? `, and ${bad.length - 5} more` : ''}. Fix ${bad.length === 1 ? 'it' : 'them'}, then send again. Nothing was sent.`,
      );
    }
    if (out.length > INVITE_MANY_MAX) {
      throw new InputError(`Add at most ${INVITE_MANY_MAX} people at a time (that list has ${out.length}). Nothing was sent.`);
    }
    return out;
  }

  async function inviteMany(input: InviteManyInput): Promise<InviteManyResult> {
    const auditAction = PEOPLE_AUDIT_ACTIONS.invite;
    let acting_: Acting<C>;
    try {
      acting_ = await acting(PEOPLE_ACTION_CAPABILITY.invite);
    } catch (error) {
      await logForbidden(auditAction, error);
      return authFailure(error) ?? fail('unavailable', describeAwsError(error));
    }
    let recipients: Array<{ email: string; name?: string }>, emails: string[], role: string, confirmedOutside: Set<string>;
    try {
      const raw = record(input);
      recipients = recipientsOf(raw);
      emails = recipients.map((r) => r.email);
      role = raw.role === undefined || raw.role === '' ? MEMBER_ROLE : typeof raw.role === 'string' ? raw.role : '';
      if (!isKnownRole(role, groupsKnown())) throw new InputError('Choose a role this site has.');
      if (roleRank(role) > 0) throw new InputError(`Add several at once gives Member or one of the site’s own roles. Invite ${roleLabel(role)}s one at a time: that role needs a reason and a recent sign-in.`);
      // The confirmation names what was confirmed: the outside addresses the refusal listed, sent back.
      confirmedOutside = new Set(confirmedAddresses(raw.confirmedOutside));
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'That request is invalid.');
    }
    const outside = emails.filter((e) => outsideDomains(e, inviteDomains));
    const unconfirmed = outside.filter((e) => !confirmedOutside.has(e));
    if (unconfirmed.length > 0) {
      return {
        ...fail(
          'refused',
          `${unconfirmed.length === 1 ? `${unconfirmed[0]} is` : `These ${unconfirmed.length} addresses are`} outside this site's usual domains (${inviteDomains.join(', ')})${unconfirmed.length > 1 ? `: ${unconfirmed.join(', ')}` : ''}. An invite to a mistyped address is a live account for whoever owns that inbox. Check ${unconfirmed.length === 1 ? 'it' : 'them'}, then confirm to send. Nothing was sent.`,
          { guardrail: 'domain' },
        ),
        outside,
      };
    }
    const invited: string[] = [];
    const skipped: InviteManySkip[] = [];
    let stopped: 'failed' | 'time' | null = null;
    const startedAt = now();
    for (const recipient of recipients) {
      const { email, name } = recipient;
      if (stopped === null && invited.length + skipped.length > 0 && now() - startedAt > INVITE_MANY_TIME_BUDGET_MS) stopped = 'time';
      if (stopped !== null) {
        skipped.push({
          email,
          status: 'not-sent',
          reason: stopped === 'time' ? 'Not sent: it ran out of time before this one. Send the rest again.' : 'Not sent: it stopped before this one.',
        });
        continue;
      }
      const isOutside = outside.includes(email);
      const result = await inviteAs(
        acting_,
        { email, role, ...(name !== undefined && { name }) },
        { auditAction, ...(isOutside && { outsideDomain: true }) },
      );
      if (result.ok) invited.push(email);
      else if (result.code === 'step_up_required') return { ...result, invited, skipped };
      else if (result.code === 'refused' && result.guardrail === 'exists') skipped.push({ email, status: 'exists', reason: 'Already has an account.' });
      else if (result.code === 'refused') skipped.push({ email, status: 'refused', reason: result.error });
      else if (result.code === 'audit_incomplete') {
        // The invite went out; only its result row is missing. Counted as sent, and said so.
        invited.push(email);
        skipped.push({ email, status: 'not-logged', reason: result.error });
      } else if (result.changed === 'partly') {
        skipped.push({ email, status: 'no-email', reason: result.error });
        stopped = 'failed';
      } else {
        skipped.push({ email, status: 'failed', reason: result.error });
        stopped = 'failed';
      }
    }
    const named = (list: readonly InviteManySkip[]) => list.slice(0, 5).map((s) => s.email).join(', ') + (list.length > 5 ? `, and ${list.length - 5} more` : '');
    const exists = skipped.filter((s) => s.status === 'exists');
    const notLogged = skipped.filter((s) => s.status === 'not-logged');
    const noEmail = skipped.filter((s) => s.status === 'no-email');
    const others = skipped.filter((s) => s.status === 'refused' || s.status === 'failed' || s.status === 'not-sent');
    const sentOutside = invited.filter((e) => outside.includes(e));
    const tail = [
      sentOutside.length > 0 ? `Outside the usual domains, as you confirmed: ${sentOutside.join(', ')}.` : '',
      exists.length > 0 ? `${exists.length === 1 ? 'This address already has' : `${exists.length} already have`} an account: ${named(exists)}.` : '',
      notLogged.length > 0 ? `Sent, but the Activity page couldn’t record the result for: ${named(notLogged)}.` : '',
      noEmail.length > 0 ? `The account was made but the email didn’t send for: ${named(noEmail)}. Use Resend for ${noEmail.length === 1 ? 'it' : 'them'}.` : '',
      others.length > 0 ? `${others.length === 1 ? 'One wasn’t' : `${others.length} weren’t`} invited: ${named(others)}. ${stopped === 'time' ? 'It ran out of time; send those again (anyone already invited is skipped).' : 'The Activity page says why.'}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (invited.length === 0) {
      return { ...fail(stopped === 'failed' ? 'unavailable' : 'refused', `Nobody was invited. ${tail}`.trim(), noEmail.length > 0 ? { changed: 'partly' } : {}), invited, skipped };
    }
    return { ok: true, message: `Sent ${invited.length} ${invited.length === 1 ? 'invite' : 'invites'} as ${roleLabel(role)}.${tail ? ` ${tail}` : ''}`, invited, skipped };
  }

  /**
   * The invite's checks and audited calls, shared by the invite form and an approved access request
   * (which is the ordinary invite: same guardrails, same account steps, the approved wording).
   */
  async function inviteAs(
    acting_: Acting<C>,
    fields: InviteFields,
    opts: { auditAction: string; approved?: { requestId: string }; outsideDomain?: boolean },
  ): Promise<ActionResult> {
    const { auditAction } = opts;
    const { email, role, name, reason } = fields;
    const g = guard(acting_, 'invite', undefined, { toRole: role, ...(reason !== undefined && { reason }) });
    if (!g.ok) return refuse(acting_, auditAction, { email }, g.code, g.reason, { after: { role }, ...(reason !== undefined && { reason }) });
    if (roleRank(role) >= ADMIN_ROLE_RANK['admin-content-people'] && (reason ?? '').length < ADMIN_POLICY.reasonMinLength) {
      return refuse(acting_, auditAction, { email }, 'reason_required', `Inviting someone as ${roleLabel(role)} needs a reason (it goes in the audit log).`, { after: { role } });
    }

    try {
      if (await cognito().findByEmail(email)) {
        return fail('refused', 'That address already has an account. Resend never resets an existing account.', { guardrail: 'exists' });
      }
    } catch (error) {
      return fail('unavailable', `Couldn't check for an existing account: ${describeAwsError(error)} Nothing was changed.`);
    }

    const superadminGrant = role === 'superadmin';
    if (superadminGrant && !sendGrantAlert) return refuse(acting_, auditAction, { email }, 'owner_alert_unavailable', GRANT_ALERT_MISSING, { after: { role } });
    const blocked = stepUp(acting_, g.requiresRecentSignIn || superadminGrant);
    if (blocked) return blocked;

    let helpEmail: string | undefined;
    try {
      helpEmail = config.help !== undefined ? await helpAddressOf(config.help) : undefined;
    } catch (error) {
      report(error, 'help address');
    }
    let welcomeNote: string | null = null;
    if (config.inviteWelcome !== undefined) {
      try {
        welcomeNote = typeof config.inviteWelcome === 'function' ? await config.inviteWelcome() : (await config.inviteWelcome.get()).note;
      } catch (error) {
        report(error, 'invite welcome note');
      }
    }
    // The email names who sent it, and replies go to them: read them from Cognito when the session
    // carried no ID token (a bearer token), so the invite never says "Someone".
    let invitedBy: { name?: string; email?: string } = {
      ...(acting_.user.profile?.name !== undefined && { name: acting_.user.profile.name }),
      ...(acting_.actor.email !== undefined && { email: acting_.actor.email }),
    };
    if (invitedBy.email === undefined) {
      try {
        const me = await cognito().findBySub(acting_.user.sub);
        if (me) invitedBy = { ...(me.name !== undefined && { name: me.name }), ...(me.email && { email: me.email }) };
      } catch (error) {
        report(error, 'invite: the inviter’s name');
      }
    }
    const plannedExpiry = inviteExpiresAt(new Date(now()));
    const run = await runAudited(
      auditLog,
      {
        intent: {
          actor: acting_.actor,
          action: auditAction,
          target: { email },
          before: null,
          after: {
            email,
            ...(name !== undefined && { name }),
            role,
            status: 'invited',
            expiresAt: plannedExpiry.toISOString(),
            ...(opts.approved && { request: 'approved' }),
            ...(opts.outsideDomain && { outsideDomain: true }),
          },
          ...(reason !== undefined && { reason }),
          calls: [...details.invite.calls, ...(superadminGrant ? ['Super admin alert (to the owner)'] : [])],
          ...contextOf(acting_.request),
        },
        run: async (steps) => {
          const created = await createInvitedAccount(steps, cognito(), { email, ...(name !== undefined && { name }), mode });
          if (role !== MEMBER_ROLE) {
            try {
              await steps.call(`AdminAddUserToGroup ${role}`, () => cognito().addToGroup(created.username, role));
            } catch (error) {
              // A half-made invite is worse than none: it was created seconds ago and never used.
              await removeInvitedAccount(steps, cognito(), created);
              throw error;
            }
          }
          let ownerAlert: string[] | undefined;
          if (superadminGrant) {
            try {
              ownerAlert = await alertOwnerOfGrant(steps, acting_, { sub: created.sub, email, ...(name !== undefined && { name }) }, 'invite', reason);
            } catch (error) {
              const undone = await removeInvitedAccount(steps, cognito(), created);
              throw new OwnerAlertFailedError(error, undone, 'grant');
            }
          }
          const expiresAt = inviteExpiresAt(created.createdAt);
          if (mode === 'emailed-code') {
            await sendInviteEmail(steps, config.mailer!, {
              email,
              ...(name !== undefined && { name }),
              siteName: config.siteName,
              signInUrl: signInUrl.toString(),
              expiresAt,
              ...(config.theme !== undefined && { theme: config.theme }),
              ...(helpEmail !== undefined && { helpEmail }),
              ...(signInMode !== undefined && { signInMode }),
              invitedBy,
              roleLabel: roleLabel(role),
              ...(opts.approved && { approved: true }),
              ...(welcomeNote !== null && { welcomeNote }),
            });
          }
          return {
            value: { created, expiresAt },
            target: { sub: created.sub, email },
            after: {
              email,
              ...(name !== undefined && { name }),
              role,
              status: 'invited',
              invitedAt: created.createdAt.toISOString(),
              expiresAt: expiresAt.toISOString(),
              ...(ownerAlert !== undefined && { ownerAlert: { sentTo: ownerAlert } }),
              ...(opts.approved && { request: 'approved' }),
              ...(opts.outsideDomain && { outsideDomain: true }),
            },
          };
        },
      },
      config.sleep ? { sleep: config.sleep } : {},
    );
    return finish(
      run,
      {
        ok: ({ expiresAt }) =>
          mode === 'emailed-code'
            ? `Invite sent to ${email}. They can sign in now with a code sent to that address${signInMode === 'simple' ? '' : ', then save a passkey'}. The invite expires on ${expiresAt.toISOString().slice(0, 10)} if it isn't used.`
            : `Invite sent to ${email}. Cognito emailed them a one-time password. The invite expires on ${expiresAt.toISOString().slice(0, 10)} if it isn't used.`,
        partial: (error) =>
          `${email}'s account was created as ${roleLabel(role)}, but the invite email didn't send (${describeAwsError(error)}). Use Resend.`,
      },
      ({ created }) => ({ sub: created.sub, email }),
    );
  }

  // ---- access requests (ADR 0023) ---------------------------------------------------------------

  const REQUESTS_OFF = 'This site doesn’t take access requests.';

  async function listAccessRequests(): Promise<AccessRequestList> {
    if (!config.accessRequests) return { state: 'off' };
    try {
      await acting('people.manage');
    } catch (error) {
      const f = authFailure(error);
      return { state: 'unavailable', reason: f ? f.error : describeAwsError(error) };
    }
    try {
      const at = new Date(now());
      const { requests, truncated } = await config.accessRequests.list(at);
      return { state: 'ok', requests: requests.map(requestRow), truncated, fetchedAt: at.toISOString() };
    } catch (error) {
      report(error, 'requests: list');
      return { state: 'unavailable', reason: `Couldn't load requests: ${describeAwsError(error)} This isn't a count of zero.` };
    }
  }

  const requestRow = (r: AccessRequest) => ({
    id: r.id,
    email: r.email,
    ...(r.name !== undefined && { name: r.name }),
    ...(r.reason !== undefined && { reason: r.reason }),
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
  });

  /** Authorizes and loads a pending request. */
  async function beginRequest(action: string, input: unknown): Promise<{ who: Acting<C>; request: AccessRequest; raw: Record<string, unknown> } | Fail> {
    if (!config.accessRequests) return fail('refused', REQUESTS_OFF, { guardrail: 'not_available' });
    let who: Acting<C>;
    try {
      who = await acting('people.manage');
    } catch (error) {
      await logForbidden(action, error);
      return authFailure(error) ?? fail('unavailable', describeAwsError(error));
    }
    let raw: Record<string, unknown>;
    try {
      raw = record(input);
      if (!isRequestId(raw.id)) throw new InputError('That request is invalid.');
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'That request is invalid.');
    }
    let request: AccessRequest | null;
    try {
      request = await config.accessRequests.get(raw.id, new Date(now()));
    } catch (error) {
      return fail('unavailable', `Couldn't read the request: ${describeAwsError(error)} Nothing was changed.`);
    }
    if (!request) return fail('not_found', 'That request is gone (it was deleted after 30 days).');
    if (request.status !== 'pending') return fail('stale', request.status === 'expired' ? 'That request expired after 30 days with no answer.' : `That request was already ${request.status}.`);
    return { who, request, raw };
  }

  async function approveRequest(input: ApproveRequestInput): Promise<ActionResult> {
    const start = await beginRequest(ACCOUNT_AUDIT_ACTIONS.approveRequest, input);
    if ('ok' in start) return start;
    const { who: w, request, raw } = start;
    let role: string, reason: string | undefined, name: string | undefined;
    try {
      role = typeof raw.role === 'string' && raw.role !== '' ? raw.role : MEMBER_ROLE;
      if (!isKnownRole(role, groupsKnown())) throw new InputError('Choose a role this site has.');
      reason = text(raw.reason, 'Reason', ADMIN_POLICY.reasonMaxLength);
      // The name the approver wrote (the form starts from the typed one): what the requester typed is
      // the sender's words, and the account's name shows on the People page and in the invite.
      name = raw.name === undefined ? request.name : text(raw.name, 'Name', ADMIN_POLICY.nameMaxLength);
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'That request is invalid.');
    }
    const result = await inviteAs(
      w,
      { email: request.email, role, ...(name !== undefined && { name }), ...(reason !== undefined && { reason }) },
      { auditAction: ACCOUNT_AUDIT_ACTIONS.approveRequest, approved: { requestId: request.id } },
    );
    if (!result.ok && result.code === 'refused' && result.guardrail === 'exists') {
      // Someone made the account another way meanwhile: settle the request so it leaves the queue.
      await config.accessRequests!.settle(request.id, { status: 'approved', by: w.actor, now: new Date(now()) }).catch((error: unknown) => report(error, 'requests: settle'));
      return fail('refused', `${request.email} already has an account, so no invite was sent. The request is closed.`, { guardrail: 'exists' });
    }
    if (!result.ok) return result;
    try {
      await config.accessRequests!.settle(request.id, { status: 'approved', by: w.actor, now: new Date(now()) });
    } catch (error) {
      report(error, 'requests: settle after approve');
      return { ...result, message: `${result.message} The request still shows as pending (${error instanceof AccessRequestConflictError ? error.message : describeAwsError(error)}); decline it to clear it.` };
    }
    return { ...result, message: `Approved. ${result.message}` };
  }

  async function declineRequest(input: DeclineRequestInput): Promise<ActionResult> {
    const start = await beginRequest(ACCOUNT_AUDIT_ACTIONS.declineRequest, input);
    if ('ok' in start) return start;
    const { who: w, request, raw } = start;
    let note: string | undefined;
    try {
      note = text(raw.note, 'Note', ADMIN_POLICY.reasonMaxLength);
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'That request is invalid.');
    }
    const sender: EmailSender | undefined = config.emailSender ?? (typeof (config.mailer as Partial<EmailSender> | undefined)?.sendEmail === 'function' ? (config.mailer as unknown as EmailSender) : undefined);
    const tell = config.notifyOnDecline === true;
    if (tell && !sender) return fail('refused', 'Declining sends a note (notifyOnDecline), and no email sender is configured. Nothing changed.', { guardrail: 'mailer_unavailable' });
    const run = await runAudited(auditLog, {
      intent: {
        actor: w.actor,
        action: ACCOUNT_AUDIT_ACTIONS.declineRequest,
        // The address only: the typed name and reason stay out of the append-only log, so they can be deleted after 30 days.
        target: { email: request.email },
        before: { status: 'pending' },
        after: { status: 'declined', ...(tell && { notified: true }) },
        calls: ['DynamoDB PutItem request', ...(tell ? ['SES SendEmail'] : [])],
        ...contextOf(w.request),
      },
      run: async (steps) => {
        await steps.call('DynamoDB PutItem request', () => config.accessRequests!.settle(request.id, { status: 'declined', by: w.actor, now: new Date(now()) }));
        if (tell && sender) {
          try {
            const helpEmail = config.help !== undefined ? await helpAddressOf(config.help) : '';
            const site = { siteName: config.siteName, signInUrl: signInUrl.toString(), helpEmail, ...(config.theme !== undefined && { theme: config.theme }) };
            await steps.call('SES SendEmail', () => sender.sendEmail({ to: [request.email], email: requestDeclinedEmail(site, { requestedAt: new Date(request.createdAt), ...(note !== undefined && { note }) }), ...(helpEmail && { replyTo: [helpEmail] }) }));
          } catch (error) {
            report(error, 'requests: the decline note');
          }
        }
        return { value: undefined };
      },
    });
    if (run.kind === 'failed' && run.error instanceof AccessRequestConflictError) return fail('stale', run.error.message);
    return finish(run, { ok: () => (tell ? `Declined. ${request.email} was told.` : `Declined. ${request.email} wasn’t told (declining is silent on this site).`) });
  }

  const SKIP_WORDS: Readonly<Record<DeclineRequestsSkipStatus, string>> = {
    approved: 'already approved',
    declined: 'already declined',
    expired: 'expired',
    gone: 'no longer there',
    changed: 'decided by someone else just now',
  };

  /** "2 already declined and 1 expired" (the serial comma with three or more). */
  function skippedInWords(skipped: readonly DeclineRequestsSkip[]): string {
    const parts = (Object.keys(SKIP_WORDS) as DeclineRequestsSkipStatus[])
      .map((status) => ({ n: skipped.filter((s) => s.status === status).length, words: SKIP_WORDS[status] }))
      .filter((p) => p.n > 0)
      .map((p) => `${p.n} ${p.words}`);
    return parts.length <= 2 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)!}`;
  }

  const leftAlone = (skipped: readonly DeclineRequestsSkip[]): string =>
    skipped.length === 0 ? '' : ` ${skipped.length} ${skipped.length === 1 ? 'wasn’t pending, so it was' : 'weren’t pending, so they were'} left alone: ${skippedInWords(skipped)}.`;

  /** 1 to DECLINE_REQUESTS_MAX well-formed request IDs, without repeats. */
  function requestIdsOf(value: unknown): string[] {
    if (!Array.isArray(value) || value.length === 0) throw new InputError('Choose at least one request to decline.');
    if (value.length > DECLINE_REQUESTS_MAX) throw new InputError(`Decline at most ${DECLINE_REQUESTS_MAX} requests at a time.`);
    if (!value.every(isRequestId)) throw new InputError('That request is invalid.');
    return [...new Set(value)];
  }

  async function declineRequests(input: DeclineRequestsInput): Promise<DeclineRequestsResult> {
    const action = ACCOUNT_AUDIT_ACTIONS.declineRequests;
    const store = config.accessRequests;
    if (!store) return fail('refused', REQUESTS_OFF, { guardrail: 'not_available' });
    let w: Acting<C>;
    try {
      w = await acting('people.manage');
    } catch (error) {
      await logForbidden(action, error);
      return authFailure(error) ?? fail('unavailable', describeAwsError(error));
    }
    let ids: string[], reason: string | undefined;
    try {
      const raw = record(input);
      ids = requestIdsOf(raw.ids);
      reason = text(raw.reason, 'Reason', ADMIN_POLICY.reasonMaxLength);
    } catch (error) {
      return fail('invalid', error instanceof InputError ? error.message : 'That request is invalid.');
    }

    const at = new Date(now());
    let found: (AccessRequest | null)[];
    try {
      found = await Promise.all(ids.map((id) => store.get(id, at)));
    } catch (error) {
      return fail('unavailable', `Couldn't read the requests: ${describeAwsError(error)} Nothing was changed.`);
    }
    const pending: AccessRequest[] = [];
    const skipped: DeclineRequestsSkip[] = [];
    ids.forEach((id, i) => {
      const r = found[i];
      if (!r) skipped.push({ id, status: 'gone' });
      else if (r.status === 'pending') pending.push(r);
      else skipped.push({ id, email: r.email, status: r.status });
    });
    if (pending.length === 0) return { ...fail('stale', `None of those requests is pending any more: ${skippedInWords(skipped)}. Nothing changed.`), skipped };

    // IDs and addresses only: what the requesters typed (names, reasons) stays out of the append-only
    // log, so it's deleted with the requests 30 days after they're settled.
    const listed = (rs: readonly AccessRequest[]) => rs.map((r) => ({ id: r.id, email: r.email }));
    const run = await runAudited(
      auditLog,
      {
        intent: {
          actor: w.actor,
          action,
          before: { status: 'pending' },
          after: { status: 'declined', notified: false, requests: listed(pending), ...(skipped.length > 0 && { skipped }) },
          ...(reason !== undefined && { reason }),
          calls: [`DynamoDB PutItem request (×${pending.length})`],
          ...contextOf(w.request),
        },
        run: async (steps) => {
          const declined: AccessRequest[] = [];
          const left = [...skipped];
          for (const r of pending) {
            try {
              await steps.call('DynamoDB PutItem request', () => store.settle(r.id, { status: 'declined', by: w.actor, now: new Date(now()) }));
              declined.push(r);
            } catch (error) {
              // Decided by someone else since it was read: leave it, and say so. Anything else stops the run.
              if (!(error instanceof AccessRequestConflictError)) throw error;
              left.push({ id: r.id, email: r.email, status: 'changed' });
            }
          }
          return {
            value: { declined: listed(declined), skipped: left },
            after: { status: 'declined', notified: false, requests: listed(declined), ...(left.length > 0 && { skipped: left }) },
          };
        },
      },
      config.sleep ? { sleep: config.sleep } : {},
    );
    const result = await finish(run, {
      ok: ({ declined, skipped: left }) =>
        `Declined ${declined.length} ${declined.length === 1 ? 'request' : 'requests'}. Nobody was told (declining all at once is always silent).${leftAlone(left)}`,
      partial: (error) => `${describeAwsError(error)} Some of the requests were declined before it stopped; the Activity page shows which. Reload to see what’s left.`,
    });
    if (run.kind !== 'done') return result;
    const { declined, skipped: left } = run.value;
    if (declined.length === 0) {
      return { ...fail('stale', `None of those requests was declined: ${skippedInWords(left)}.`, run.result ? { auditId: run.result.id } : {}), skipped: left };
    }
    return { ...result, declined, skipped: left };
  }

  // ---- resend ---------------------------------------------------------------------------------

  async function resend(input: TargetInput): Promise<ActionResult> {
    const start = await begin('resend', input, parseTarget);
    if ('ok' in start) return start;
    const { who: w, target } = start;
    const auditAction = PEOPLE_AUDIT_ACTIONS.resend;
    const g = guard(w, 'resend', target, {});
    if (!g.ok) return refuse(w, auditAction, target, g.code, g.reason);
    const expiresAt = inviteExpiresAt(target.person.createdAt);
    let welcomeNote: string | null = null;
    if (config.inviteWelcome !== undefined) {
      try {
        welcomeNote = typeof config.inviteWelcome === 'function' ? await config.inviteWelcome() : (await config.inviteWelcome.get()).note;
      } catch (error) {
        report(error, 'invite welcome note');
      }
    }
    const run = await runAudited(auditLog, {
      intent: {
        ...base(w, auditAction, target),
        after: { expiresAt: expiresAt.toISOString() },
        calls: [...details.resend.calls],
        ...(start.input.reason !== undefined && { reason: start.input.reason }),
      },
      run: async (steps) => {
        if (mode === 'emailed-code') {
          await steps.call('SES SendEmail', () =>
            config.mailer!.sendInvite({
              email: target.person.email,
              ...(target.person.name !== undefined && { name: target.person.name }),
              siteName: config.siteName,
              signInUrl: signInUrl.toString(),
              expiresAt,
              ...(signInMode !== undefined && { signInMode }),
              ...(welcomeNote !== null && { welcomeNote }),
            }),
          );
        } else {
          await steps.call('AdminCreateUser RESEND', () => cognito().resendTemporaryPassword(target.person.username));
        }
        return { value: undefined };
      },
    });
    return finish(run, {
      ok: () =>
        mode === 'emailed-code'
          ? `Invite resent to ${target.person.email}. Nothing about their account changed.`
          : `A new one-time password went to ${target.person.email}; the old one no longer works.`,
    });
  }

  // ---- change role ----------------------------------------------------------------------------

  async function changeRole(input: ChangeRoleInput): Promise<ActionResult> {
    const start = await begin('changeRole', input, (raw) => {
      // Verbatim, like invite: "Owner", " superadmin", and "Super admin" are refused. `owner` itself
      // passes here and is refused (and logged) by the guardrail: it moves only by transfer.
      const toRole = typeof raw.toRole === 'string' ? raw.toRole : '';
      if (toRole !== MEMBER_ROLE && !isStandardGroup(toRole)) throw new InputError('Choose an admin role, or Member for none.');
      const fromRole = typeof raw.fromRole === 'string' && raw.fromRole !== '' ? raw.fromRole : undefined;
      if (fromRole !== undefined && fromRole !== MEMBER_ROLE && !isStandardGroup(fromRole)) throw new InputError('That current role is invalid.');
      const reason = text(raw.reason, 'Reason', ADMIN_POLICY.reasonMaxLength) ?? '';
      return {
        sub: subOf(raw.sub),
        toRole: toRole,
        ...(fromRole !== undefined && { fromRole: fromRole }),
        reason,
      };
    });
    if ('ok' in start) return start;
    const { who: w, target, input: inp } = start;
    const auditAction = PEOPLE_AUDIT_ACTIONS.changeRole;
    const current = adminGroupsOf(target.groups);
    const currentRole = current[0] ?? MEMBER_ROLE;
    if (inp.fromRole !== undefined && inp.fromRole !== currentRole) {
      return fail('stale', `Their role changed to ${roleLabel(currentRole)} since this page loaded. Reload and try again.`);
    }
    const wanted: StandardGroup[] = isStandardGroup(inp.toRole) ? [inp.toRole] : [];
    if (current.length === wanted.length && current.every((g, i) => g === wanted[i])) {
      return fail('refused', `That's already their role (${roleLabel(currentRole)}).`, { guardrail: 'state' });
    }
    // Only an owner changing another owner's role (a site with more than one) needs the live count.
    const ownerTarget = target.groups.includes(OWNER_GROUP) && target.person.enabled && w.user.groups.includes(OWNER_GROUP);
    const owners = ownerTarget ? await ownerCount() : undefined;
    const g = guard(w, 'changeRole', target, { toRole: inp.toRole, reason: inp.reason, ...(owners !== undefined && { ownerCount: owners }) });
    if (!g.ok) return refuse(w, auditAction, target, g.code, g.reason, { after: { adminRole: inp.toRole === MEMBER_ROLE ? null : inp.toRole }, reason: inp.reason });
    const superadminGrant = inp.toRole === 'superadmin' && !target.groups.includes('superadmin');
    if (superadminGrant && !sendGrantAlert) return refuse(w, auditAction, target, 'owner_alert_unavailable', GRANT_ALERT_MISSING, { reason: inp.reason });
    const blocked = stepUp(w, g.requiresRecentSignIn || superadminGrant);
    if (blocked) return blocked;

    const remove = current.filter((g2) => !wanted.includes(g2));
    const add = wanted.filter((g2) => !target.groups.includes(g2));
    const appRoles = target.groups.filter((g2) => !isStandardGroup(g2));
    const run = await runAudited(auditLog, {
      intent: {
        ...base(w, auditAction, target),
        before: { adminRole: current[0] ?? null, groups: target.groups },
        after: { adminRole: wanted[0] ?? null, groups: [...wanted, ...appRoles] },
        reason: inp.reason,
        calls: [
          ...remove.map((r) => `AdminRemoveUserFromGroup ${r}`),
          ...add.map((a) => `AdminAddUserToGroup ${a}`),
          ...(superadminGrant ? ['Super admin alert (to the owner)'] : []),
        ],
      },
      // Removing first: if a call fails halfway, they hold less access than before, never more.
      run: async (steps) => {
        for (const r of remove) await steps.call(`AdminRemoveUserFromGroup ${r}`, () => cognito().removeFromGroup(target.person.username, r));
        for (const a of add) await steps.call(`AdminAddUserToGroup ${a}`, () => cognito().addToGroup(target.person.username, a));
        if (!superadminGrant) return { value: undefined };
        try {
          const sentTo = await alertOwnerOfGrant(
            steps,
            w,
            { sub: target.person.sub, email: target.person.email, ...(target.person.name !== undefined && { name: target.person.name }) },
            'changeRole',
            inp.reason,
          );
          return { value: undefined, after: { adminRole: 'superadmin', groups: [...wanted, ...appRoles], ownerAlert: { sentTo } } };
        } catch (error) {
          // A Super admin grant the owner wasn't told about doesn't stand: put their old roles back.
          let undone = true;
          for (const a of add) {
            if (!(await steps.rollback(`AdminRemoveUserFromGroup ${a}`, () => cognito().removeFromGroup(target.person.username, a)))) undone = false;
          }
          for (const r of remove) {
            if (!(await steps.rollback(`AdminAddUserToGroup ${r}`, () => cognito().addToGroup(target.person.username, r)))) undone = false;
          }
          throw new OwnerAlertFailedError(error, undone, 'grant');
        }
      },
    });
    // This server's admin pages see the change at once; other instances within their ~60 s live cache.
    auth.invalidate({ username: target.person.username, tokenId: '' });
    return finish(run, {
      ok: () =>
        `${who(target)} is now ${roleLabel(inp.toRole)}. ${details.changeRole.says}${superadminGrant ? ' The owner was alerted.' : ''}`,
      partial: (error) =>
        `${describeAwsError(error)} Part of the change was made: ${who(target)} may now hold fewer roles than before (removals go first, so never more). Check their role and try again.`,
    });
  }

  // ---- transfer ownership ---------------------------------------------------------------------

  async function transferOwnership(input: TransferOwnershipInput): Promise<ActionResult> {
    const start = await begin('transferOwnership', input, (raw) => ({
      sub: subOf(raw.sub),
      reason: text(raw.reason, 'Reason', ADMIN_POLICY.reasonMaxLength) ?? '',
      confirmEmail: text(raw.confirmEmail, 'Confirmation', 254) ?? '',
    }));
    if ('ok' in start) return start;
    const { who: w, target, input: inp } = start;
    const auditAction = PEOPLE_AUDIT_ACTIONS.transferOwnership;
    const g = guard(w, 'transferOwnership', target, { reason: inp.reason });
    if (!g.ok) return refuse(w, auditAction, target, g.code, g.reason, { reason: inp.reason });
    if (inp.confirmEmail.toLowerCase() !== target.person.email.toLowerCase()) {
      return fail('refused', 'Type their email address exactly to confirm.', { guardrail: 'confirm' });
    }
    if (!sendTransferAlert) return refuse(w, auditAction, target, 'owner_alert_unavailable', TRANSFER_ALERT_MISSING, { reason: inp.reason });
    const blocked = stepUp(w, true);
    if (blocked) return blocked;

    const previous = { sub: w.user.sub, username: w.user.username, groups: [...w.user.groups] };
    let previousEmail = w.actor.email;
    let previousName: string | undefined;
    try {
      const me = await cognito().findBySub(previous.sub);
      previousEmail = me?.email ?? previousEmail;
      previousName = me?.name;
    } catch (error) {
      return fail('unavailable', `Couldn't read your own account from Cognito: ${describeAwsError(error)} Nothing was changed.`);
    }
    if (!previousEmail) return fail('unavailable', "Couldn't find your email address, so the ownership alert couldn't reach you. Nothing was changed.");

    // The new owner keeps their app roles; their admin role becomes owner. The previous owner keeps
    // their app roles and becomes Super admin.
    const targetAdmin = adminGroupsOf(target.groups);
    const dropFromTarget = targetAdmin.filter((r) => r !== OWNER_GROUP);
    const targetApp = target.groups.filter((r) => !isStandardGroup(r));
    const previousNeedsSuperadmin = !previous.groups.includes('superadmin');
    const previousApp = previous.groups.filter((r) => !isStandardGroup(r));
    const calls = [
      'AdminAddUserToGroup owner (new owner)',
      ...dropFromTarget.map((r) => `AdminRemoveUserFromGroup ${r} (new owner)`),
      ...(previousNeedsSuperadmin ? ['AdminAddUserToGroup superadmin (previous owner)'] : []),
      'AdminRemoveUserFromGroup owner (previous owner)',
      'Ownership alert (previous and new owner)',
    ];
    const run = await runAudited(auditLog, {
      intent: {
        ...base(w, auditAction, target),
        before: {
          adminRole: targetAdmin[0] ?? null,
          groups: target.groups,
          owner: { sub: previous.sub, email: previousEmail },
        },
        after: {
          adminRole: OWNER_GROUP,
          groups: [OWNER_GROUP, ...targetApp],
          previousOwner: { sub: previous.sub, email: previousEmail, adminRole: 'superadmin', groups: ['superadmin', ...previousApp] },
        },
        reason: inp.reason,
        calls,
      },
      // The new owner is added first and the previous owner removed last, so a failure partway leaves
      // two owners (flagged on the People page), never none.
      run: async (steps) => {
        const t = target.person.username;
        await steps.call('AdminAddUserToGroup owner (new owner)', () => cognito().addToGroup(t, OWNER_GROUP));
        for (const r of dropFromTarget) await steps.call(`AdminRemoveUserFromGroup ${r} (new owner)`, () => cognito().removeFromGroup(t, r));
        if (previousNeedsSuperadmin) {
          await steps.call('AdminAddUserToGroup superadmin (previous owner)', () => cognito().addToGroup(previous.username, 'superadmin'));
        }
        await steps.call('AdminRemoveUserFromGroup owner (previous owner)', () => cognito().removeFromGroup(previous.username, OWNER_GROUP));
        const previousOwner = { sub: previous.sub, email: previousEmail, ...(previousName !== undefined && { name: previousName }) };
        const newOwner = { sub: target.person.sub, email: target.person.email, ...(target.person.name !== undefined && { name: target.person.name }) };
        try {
          await steps.call('Ownership alert (previous and new owner)', () =>
            sendTransferAlert({ siteName: config.siteName, previousOwner, newOwner, reason: inp.reason, at: new Date(now()), context: w.request }),
          );
        } catch (error) {
          // A transfer neither owner was told about doesn't stand. Undo in the same safe order: the
          // previous owner is restored before the new one is removed.
          let undone = await steps.rollback('AdminAddUserToGroup owner (previous owner)', () => cognito().addToGroup(previous.username, OWNER_GROUP));
          if (previousNeedsSuperadmin) {
            undone =
              (await steps.rollback('AdminRemoveUserFromGroup superadmin (previous owner)', () => cognito().removeFromGroup(previous.username, 'superadmin'))) &&
              undone;
          }
          for (const r of dropFromTarget) {
            undone = (await steps.rollback(`AdminAddUserToGroup ${r} (new owner)`, () => cognito().addToGroup(t, r))) && undone;
          }
          undone = (await steps.rollback('AdminRemoveUserFromGroup owner (new owner)', () => cognito().removeFromGroup(t, OWNER_GROUP))) && undone;
          throw new OwnerAlertFailedError(error, undone, 'transfer');
        }
        return { value: undefined, after: { adminRole: OWNER_GROUP, groups: [OWNER_GROUP, ...targetApp], previousOwner: { ...previousOwner, adminRole: 'superadmin', groups: ['superadmin', ...previousApp] }, ownershipAlert: { sentTo: [previousEmail, target.person.email] } } };
      },
    });
    auth.invalidate({ username: target.person.username, tokenId: '' });
    auth.invalidate({ username: previous.username, tokenId: '' });
    return finish(run, {
      ok: () => `${who(target)} is now the owner, and you're a Super admin. You were both emailed. ${details.transferOwnership.later}`,
      partial: (error) =>
        `${describeAwsError(error)} Part of the transfer was made: the new owner is added before you're removed, so the site may now have two owners, never none. Check the People page and try again.`,
    });
  }

  // ---- disable / enable / sign out ------------------------------------------------------------

  async function disable(input: TargetInput): Promise<ActionResult> {
    const start = await begin('disable', input, parseTarget);
    if ('ok' in start) return start;
    const { who: w, target, input: inp } = start;
    const auditAction = PEOPLE_AUDIT_ACTIONS.disable;
    const g = guard(w, 'disable', target, {});
    if (!g.ok) return refuse(w, auditAction, target, g.code, g.reason, inp.reason !== undefined ? { reason: inp.reason } : {});

    const remove = adminGroupsOf(target.groups);
    const appRoles = target.groups.filter((g2) => !isStandardGroup(g2));
    const revokingInvite = target.invite === 'pending' || target.invite === 'expiring-soon' || target.invite === 'expired';
    const hook = config.removeResourceMemberships ?? config.removeRecordMemberships;
    const run = await runAudited(auditLog, {
      intent: {
        ...base(w, auditAction, target),
        before: { enabled: true, adminRole: remove[0] ?? null, groups: target.groups, ...(revokingInvite && { invite: target.invite }) },
        after: { enabled: false, adminRole: null, groups: appRoles },
        ...(inp.reason !== undefined && { reason: inp.reason }),
        calls: ['AdminDisableUser', ...remove.map((r) => `AdminRemoveUserFromGroup ${r}`), ...(hook ? ['App: remove item memberships'] : [])],
      },
      // Disable first: it's the removal step, and it stops sign-in and refresh at once.
      run: async (steps) => {
        await steps.call('AdminDisableUser', () => cognito().disable(target.person.username));
        auth.invalidate({ username: target.person.username, tokenId: '' });
        for (const r of remove) await steps.call(`AdminRemoveUserFromGroup ${r}`, () => cognito().removeFromGroup(target.person.username, r));
        const memberships = hook
          ? await steps.call('App: remove item memberships', () =>
              hook({ sub: target.person.sub, username: target.person.username, email: target.person.email }),
            )
          : undefined;
        return {
          value: memberships,
          after: { enabled: false, adminRole: null, groups: appRoles, ...(memberships !== undefined && { resourceMemberships: memberships }) },
        };
      },
    });
    // The membership hook may say what it removed, in the app's words (`removeResourceMemberships` does).
    const hookSays = (value: unknown) => {
      const message = typeof value === 'object' && value !== null ? (value as { message?: unknown }).message : undefined;
      return typeof message === 'string' && message !== '' ? ` ${message.slice(0, 600)}` : '';
    };
    return finish(run, {
      ok: (value) =>
        revokingInvite
          ? `The invite for ${target.person.email} is revoked. Nobody ever signed in with it.${hookSays(value)}`
          : `${who(target)} is disabled. ${details.disable.says}${hookSays(value)}`,
      partial: (error) =>
        `${who(target)} is disabled (sign-in and refresh stop now), but cleaning up didn't finish: ${describeAwsError(error)} The audit log shows which steps succeeded.`,
    });
  }

  async function enable(input: TargetInput): Promise<ActionResult> {
    const start = await begin('enable', input, parseTarget);
    if ('ok' in start) return start;
    const { who: w, target, input: inp } = start;
    const auditAction = PEOPLE_AUDIT_ACTIONS.enable;
    const g = guard(w, 'enable', target, {});
    if (!g.ok) return refuse(w, auditAction, target, g.code, g.reason);
    if (inviteStatus({ ...target.person, enabled: true }, new Date(now()), { mode }) === 'expired') {
      return refuse(
        w,
        auditAction,
        target,
        'state',
        'This invite expired unused. Re-enabling it would be undone by the next expiry sweep: an owner deletes the old account, then invite them again.',
      );
    }
    const run = await runAudited(auditLog, {
      intent: {
        ...base(w, auditAction, target),
        before: { enabled: false },
        after: { enabled: true, adminRole: highestAdminRole(target.groups) },
        ...(inp.reason !== undefined && { reason: inp.reason }),
        calls: ['AdminEnableUser'],
      },
      run: async (steps) => {
        await steps.call('AdminEnableUser', () => cognito().enable(target.person.username));
        auth.invalidate({ username: target.person.username, tokenId: '' });
        return { value: undefined };
      },
    });
    return finish(run, { ok: () => `${who(target)} is re-enabled. ${details.enable.says} ${details.enable.now}` });
  }

  async function signOutEverywhere(input: TargetInput): Promise<ActionResult> {
    const start = await begin('signOutEverywhere', input, parseTarget);
    if ('ok' in start) return start;
    const { who: w, target, input: inp } = start;
    const auditAction = PEOPLE_AUDIT_ACTIONS.signOutEverywhere;
    const g = guard(w, 'signOutEverywhere', target, {});
    if (!g.ok) return refuse(w, auditAction, target, g.code, g.reason);
    const run = await runAudited(auditLog, {
      intent: {
        ...base(w, auditAction, target),
        after: { refreshTokensRevoked: true },
        ...(inp.reason !== undefined && { reason: inp.reason }),
        calls: ['AdminUserGlobalSignOut'],
      },
      run: async (steps) => {
        await steps.call('AdminUserGlobalSignOut', () => cognito().globalSignOut(target.person.username));
        return { value: undefined };
      },
    });
    return finish(run, { ok: () => `${who(target)} is signed out everywhere. ${details.signOutEverywhere.says}` });
  }

  // ---- delete ---------------------------------------------------------------------------------

  /** When this account was last disabled, from the audit log (newest first). */
  async function disabledAt(sub: string): Promise<Date | null> {
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const out = await auditLog.list({ targetSub: sub, action: 'people.', limit: 100, ...(cursor !== undefined && { cursor }) });
      for (const e of out.events) {
        if (e.phase !== 'result' || e.outcome === 'failed') continue;
        if (e.action === PEOPLE_AUDIT_ACTIONS.enable) return null;
        if (e.action === PEOPLE_AUDIT_ACTIONS.disable || e.action === PEOPLE_AUDIT_ACTIONS.expireInvite) return new Date(e.at);
      }
      if (!out.nextCursor) return null;
      cursor = out.nextCursor;
    }
    return null;
  }

  async function deleteUser(input: DeleteUserInput): Promise<ActionResult> {
    const start = await begin('delete', input, (raw) => ({
      sub: subOf(raw.sub),
      reason: text(raw.reason, 'Reason', ADMIN_POLICY.reasonMaxLength) ?? '',
      confirmEmail: text(raw.confirmEmail, 'Confirmation', 254) ?? '',
    }));
    if ('ok' in start) return start;
    const { who: w, target, input: inp } = start;
    const auditAction = PEOPLE_AUDIT_ACTIONS.delete;
    if (inp.confirmEmail.toLowerCase() !== target.person.email.toLowerCase()) {
      return fail('refused', 'Type their email address exactly to confirm.', { guardrail: 'confirm' });
    }
    if (inp.reason.length < ADMIN_POLICY.reasonMinLength) {
      return fail('refused', 'Deleting an account needs a reason (it goes in the audit log).', { guardrail: 'reason_required' });
    }
    const g = guard(w, 'delete', target, { reason: inp.reason });
    if (!g.ok) return refuse(w, auditAction, target, g.code, g.reason, { reason: inp.reason });

    // Never-used invites have nothing to retain. Anyone else waits out the retention period.
    const neverUsed = inviteStatus({ ...target.person, enabled: true }, new Date(now()), { mode }) !== 'accepted';
    if (retentionDays > 0 && !neverUsed) {
      let since: Date | null;
      try {
        since = await disabledAt(target.person.sub);
      } catch (error) {
        return fail('unavailable', `Couldn't read the audit log to check the retention period: ${describeAwsError(error)} Nothing was deleted.`);
      }
      if (!since) {
        return refuse(
          w,
          auditAction,
          target,
          'retention_unknown',
          "Couldn't find when this account was disabled in the audit log (it may have been disabled outside the admin area), so the retention period can't be confirmed. Nothing was deleted.",
          { reason: inp.reason },
        );
      }
      const allowedFrom = new Date(since.getTime() + retentionDays * 24 * 60 * 60 * 1000);
      if (now() < allowedFrom.getTime()) {
        return refuse(
          w,
          auditAction,
          target,
          'retention',
          `Deleting comes after the ${retentionDays}-day retention period: this account was disabled on ${since.toISOString().slice(0, 10)}, so it can be deleted from ${allowedFrom.toISOString().slice(0, 10)}.`,
          { reason: inp.reason },
        );
      }
    }
    const blocked = stepUp(w, true);
    if (blocked) return blocked;

    const run = await runAudited(auditLog, {
      intent: {
        ...base(w, auditAction, target),
        before: {
          email: target.person.email,
          username: target.person.username,
          createdAt: target.person.createdAt.toISOString(),
          enabled: false,
          groups: target.groups,
        },
        after: { deleted: true },
        reason: inp.reason,
        calls: ['AdminDeleteUser'],
      },
      run: async (steps) => {
        await steps.call('AdminDeleteUser', () => cognito().deleteUser(target.person.username));
        auth.invalidate({ username: target.person.username, tokenId: '' });
        return { value: undefined };
      },
    });
    return finish(run, { ok: () => `${target.person.email} is deleted. ${details.delete.says} Their audit history stays.` });
  }

  // ---- lists ----------------------------------------------------------------------------------

  async function listPeople(): Promise<PeopleList> {
    try {
      // Every admin role can see the list (view-only admins change nothing); actions check their own capability.
      await acting('people.read');
    } catch (error) {
      const f = authFailure(error);
      return { state: 'unavailable', reason: f ? f.error : describeAwsError(error) };
    }
    try {
      const fetchedAt = new Date(now()).toISOString();
      const { users, truncated } = await cognito().listUsers(maxPeople);
      const memberships = new Map<string, string[]>();
      for (const group of groupsKnown()) {
        for (const member of await cognito().listGroupMembers(group)) {
          const list = memberships.get(member.username) ?? [];
          list.push(group);
          memberships.set(member.username, list);
        }
      }
      const people: PersonRow[] = users.map((u) => {
        const groups = memberships.get(u.username) ?? [];
        return {
          sub: u.sub,
          username: u.username,
          email: u.email,
          ...(u.name !== undefined && { name: u.name }),
          enabled: u.enabled,
          emailVerified: u.emailVerified,
          status: u.status,
          groups,
          adminRole: highestAdminRole(groups),
          createdAt: u.createdAt.toISOString(),
          invite: { status: statusOf(u), expiresAt: inviteExpiresAt(u.createdAt).toISOString() },
        };
      });
      people.sort((a, b) => roleRank(b.adminRole) - roleRank(a.adminRole) || a.email.localeCompare(b.email));
      return { state: 'ok', people, fetchedAt, truncated, inviteMode: mode };
    } catch (error) {
      report(error, 'cognito: listPeople');
      return {
        state: 'unavailable',
        reason: `Couldn't load people: ${describeAwsError(error)} This isn't a count of zero.`,
      };
    }
  }

  async function listActivity(query: AuditLogQuery = {}): Promise<ActivityPage> {
    try {
      await acting('audit.read');
    } catch (error) {
      const f = authFailure(error);
      return { state: 'unavailable', reason: f ? f.error : describeAwsError(error) };
    }
    try {
      const q = record(query);
      const pick = (name: keyof AuditLogQuery) => (typeof q[name] === 'string' && q[name] !== '' ? { [name]: q[name] } : {});
      const limit = typeof q.limit === 'number' ? { limit: q.limit } : {};
      const page = await auditLog.listActivity({
        ...pick('actorSub'),
        ...pick('targetSub'),
        ...pick('targetEmail'),
        ...pick('targetRecordId'),
        ...pick('action'),
        ...pick('since'),
        ...pick('until'),
        ...pick('cursor'),
        ...limit,
      });
      return { state: 'ok', ...page };
    } catch (error) {
      report(error, 'audit: listActivity');
      const invalid = error instanceof Error && error.name === 'AuditEventInvalidError';
      return {
        state: 'unavailable',
        reason: invalid ? error.message.replace(/^auth-kit: /, '') : `Couldn't load the activity log: ${describeAwsError(error)}`,
      };
    }
  }

  async function expireStaleInvites(): Promise<SweepResult | { error: ActionResult }> {
    let w: Acting<C>;
    try {
      w = await acting(PEOPLE_ACTION_CAPABILITY.disable);
    } catch (error) {
      return { error: authFailure(error) ?? fail('unavailable', describeAwsError(error)) };
    }
    try {
      return await sweep()(w.actor, w.request);
    } catch (error) {
      return { error: fail('unavailable', `Couldn't list invites: ${describeAwsError(error)}`) };
    }
  }

  // ---- FormData adapters ----------------------------------------------------------------------

  const F = PEOPLE_FORM_FIELDS;
  const field = (data: FormData, name: string): string | undefined => {
    const v = data.get(name);
    return typeof v === 'string' ? v : undefined;
  };
  const formOf = (data: unknown): FormData | null => (data instanceof FormData ? data : null);
  const badForm = () => Promise.resolve(fail('invalid', 'Expected form data.'));
  const targetFrom = (data: FormData) => ({ sub: field(data, F.sub), reason: field(data, F.reason) });

  const forms: PeopleFormActions = {
    approveRequest: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      return approveRequest({ id: field(d, 'id') ?? '', role: field(d, F.role), reason: field(d, F.reason), name: field(d, F.name) });
    },
    declineRequest: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      return declineRequest({ id: field(d, 'id') ?? '', note: field(d, 'note') });
    },
    declineRequests: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      return declineRequests({ ids: d.getAll('id').filter((v): v is string => typeof v === 'string'), reason: field(d, F.reason) });
    },
    invite: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      return invite({
        email: field(d, F.email) ?? '',
        role: field(d, F.role) ?? '',
        name: field(d, F.name),
        reason: field(d, F.reason),
        confirmOutsideDomain: field(d, F.confirmOutsideDomain) !== undefined,
      });
    },
    inviteMany: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      const confirmed = field(d, F.confirmedOutside);
      const rawRecipients = field(d, F.recipients);
      let recipients: InviteManyRecipient[] | undefined;
      if (rawRecipients !== undefined && rawRecipients.trim() !== '') {
        if (rawRecipients.length > INVITE_MANY_MAX_CHARS * 2) {
          return Promise.resolve(
            fail(
              'invalid',
              `That’s more text than ${INVITE_MANY_MAX} addresses need. Paste at most ${INVITE_MANY_MAX} at a time. Nothing was sent.`,
            ),
          );
        }
        try {
          const parsed: unknown = JSON.parse(rawRecipients);
          if (!Array.isArray(parsed)) {
            return Promise.resolve(fail('invalid', 'That recipient list is invalid. Nothing was sent.'));
          }
          recipients = parsed as InviteManyRecipient[];
        } catch {
          return Promise.resolve(fail('invalid', 'That recipient list is invalid. Nothing was sent.'));
        }
      }
      return inviteMany({
        emails: field(d, F.emails) ?? '',
        ...(recipients !== undefined && { recipients }),
        role: field(d, F.role) ?? '',
        ...(confirmed !== undefined && { confirmedOutside: confirmed }),
      });
    },
    resend: (_prev, data) => (formOf(data) ? resend(targetFrom(data) as TargetInput) : badForm()),
    changeRole: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      return changeRole({ sub: field(d, F.sub), toRole: field(d, F.toRole), fromRole: field(d, F.fromRole), reason: field(d, F.reason) } as ChangeRoleInput);
    },
    transferOwnership: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      return transferOwnership({ sub: field(d, F.sub), reason: field(d, F.reason), confirmEmail: field(d, F.confirmEmail) } as TransferOwnershipInput);
    },
    disable: (_prev, data) => (formOf(data) ? disable(targetFrom(data) as TargetInput) : badForm()),
    enable: (_prev, data) => (formOf(data) ? enable(targetFrom(data) as TargetInput) : badForm()),
    signOutEverywhere: (_prev, data) => (formOf(data) ? signOutEverywhere(targetFrom(data) as TargetInput) : badForm()),
    deleteUser: (_prev, data) => {
      const d = formOf(data);
      if (!d) return badForm();
      return deleteUser({ sub: field(d, F.sub), reason: field(d, F.reason), confirmEmail: field(d, F.confirmEmail) } as DeleteUserInput);
    },
  };

  return Object.freeze({
    listPeople,
    invite,
    inviteMany,
    resend,
    changeRole,
    transferOwnership,
    disable,
    enable,
    signOutEverywhere,
    deleteUser,
    expireStaleInvites,
    listActivity,
    listAccessRequests,
    approveRequest,
    declineRequest,
    declineRequests,
    forms: Object.freeze(forms),
  });
}

