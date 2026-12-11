/**
 * What the People page says: each button's Cognito calls and when the change really lands (primer
 * §9's People page table), the Activity page's wording, and the lost-passkey guide. Pure data and
 * functions, shared by the server actions and `auth-kit/admin/ui`.
 */
import { type InviteMode, type PeopleAction, roleLabel } from './guardrails.js';
import { INVITE_EXPIRY_DAYS, OWNER_CHOICE_LABEL, RESOURCE_ROLE_LABEL, type ResourceRole } from '../shared/policy.js';
import type { ActivityEntry, AuditEvent } from './types.js';

export { roleLabel };

/** What each button says on screen: what it does and when it takes effect. */
export const PEOPLE_ACTION_COPY = {
  invite:
    'They can sign in now with a code sent to their email, then save a passkey. The invite expires in 7 days if they don’t use it.',
  resend: 'Sends the invite email again. Nothing about their account changes.',
  changeRole: 'Takes effect at their next refresh, within 60 minutes. Admin pages check live, so admin access changes now.',
  transferOwnership:
    'They become the owner and you become Super admin. Both of you get an email. Admin pages check live, so it takes effect there at once.',
  disable:
    'Stops sign-in and refresh now. A page they have open keeps working for up to 60 minutes; admin pages stop at once.',
  enable: 'They sign in again as normal. Their old sessions stay ended.',
  signOutEverywhere: 'They’ll have to sign in again within 60 minutes. This doesn’t remove them.',
  delete: 'Permanent. If they’re invited again they get a new ID.',
} as const satisfies Record<PeopleAction, string>;

/** The invite's words on a Simple site (ADR 0029): the code is all there is. */
export const PEOPLE_INVITE_COPY_SIMPLE =
  'They can sign in now with a code sent to their email. There’s nothing else to set up. The invite expires in 7 days if they don’t use it.';

/** Shown wherever Super admin can be granted (only the owner grants it). */
export const SUPERADMIN_GRANT_NOTE =
  'Granting Super admin needs a sign-in in the last few minutes, and the owner gets an email about it. If that email can’t be sent, the grant is undone.';

/** Shown with Transfer ownership. */
export const TRANSFER_OWNERSHIP_NOTE =
  'A site has exactly one owner. Transferring makes them the owner and you Super admin. It needs a sign-in in the last few minutes and their email address typed out, and both of you get an email; if it can’t be sent, the transfer is undone.';

/** Where the owner is shown in a role picker: the role isn't one of the choices. */
export const OWNER_ROLE_NOTE = `${OWNER_CHOICE_LABEL}: not a choice here. Ownership moves only by Transfer ownership, which the owner starts.`;

/**
 * The note under every role picker: site roles aren't resource access (who can do what to one
 * project, plan, or other item is decided on that item). Screens never say "resource" or "record".
 */
export const RESOURCE_ACCESS_NOTE =
  'These roles are for running the site. Access to individual projects, plans, and other items is managed on each one.';

/** Shown on the People page when the site doesn't have exactly one enabled owner. */
export function ownerCountWarning(enabledOwners: number): string | null {
  if (enabledOwners === 1) return null;
  if (enabledOwners === 0) {
    return 'This site has no owner. Nobody can grant Super admin or transfer ownership until one is set, and the owner role can’t be granted from this page: add one person to the “owner” group in the Cognito console (the break-glass path), then reload.';
  }
  return `This site has ${enabledOwners} owners; it should have exactly one. An owner can change the other owners’ roles to Super admin from this page.`;
}

export interface PeopleActionDetail {
  /** The button label. */
  label: string;
  /** What the screen says (the copy above). */
  says: string;
  /** The calls the server makes, in order, after the audit intent row. */
  calls: readonly string[];
  /** What changes at once. */
  now: string;
  /** What waits, and how long. Empty when nothing waits. */
  later: string;
}

const DETAILS_EMAILED_CODE: Readonly<Record<PeopleAction, PeopleActionDetail>> = {
  invite: {
    label: 'Invite',
    says: PEOPLE_ACTION_COPY.invite,
    calls: ['AdminCreateUser (no password, email unverified, MessageAction SUPPRESS)', 'AdminAddUserToGroup', 'SES SendEmail (branded invite)'],
    now: 'The account exists at once, with no password. Its email stays unverified until the first sign-in: the “invited, not signed in” signal.',
    later: `Unused after ${INVITE_EXPIRY_DAYS} days, it’s disabled automatically. Until then it’s a live account for whoever controls that inbox.`,
  },
  resend: {
    label: 'Resend invite',
    says: PEOPLE_ACTION_COPY.resend,
    calls: ['SES SendEmail (branded invite); no Cognito call'],
    now: 'A new email goes out. The expiry date stays the same.',
    later: '',
  },
  changeRole: {
    label: 'Change role',
    says: PEOPLE_ACTION_COPY.changeRole,
    calls: ['AdminRemoveUserFromGroup (old role)', 'AdminAddUserToGroup (new role)'],
    now: 'Cognito’s groups change, and admin pages, which re-read groups live, follow within a minute.',
    later: 'Their token keeps its old groups until their next refresh, within 60 minutes.',
  },
  transferOwnership: {
    label: 'Transfer ownership',
    says: PEOPLE_ACTION_COPY.transferOwnership,
    calls: [
      'AdminAddUserToGroup owner (new owner)',
      'AdminRemoveUserFromGroup (new owner’s old admin role)',
      'AdminAddUserToGroup superadmin (you)',
      'AdminRemoveUserFromGroup owner (you)',
      'SES SendEmail (to both of you)',
    ],
    now: 'The new owner is added before you’re removed, so the site is never without one. Admin pages, which re-read groups live, follow within a minute.',
    later: 'Each token keeps its old groups until its next refresh, within 60 minutes.',
  },
  disable: {
    label: 'Disable',
    says: PEOPLE_ACTION_COPY.disable,
    calls: ['AdminDisableUser', 'AdminRemoveUserFromGroup (each admin role)', 'App: remove their access to items (memberships)'],
    now: 'Sign-in and refresh fail (“User is disabled”), refresh tokens are revoked, and admin pages refuse them.',
    later: 'A page they already have open works until its token expires, within 60 minutes.',
  },
  enable: {
    label: 'Re-enable',
    says: PEOPLE_ACTION_COPY.enable,
    calls: ['AdminEnableUser'],
    now: 'Sign-in works again, as a member only: admin roles were removed when they were disabled.',
    later: '',
  },
  signOutEverywhere: {
    label: 'Sign out everywhere',
    says: PEOPLE_ACTION_COPY.signOutEverywhere,
    calls: ['AdminUserGlobalSignOut'],
    now: 'Their refresh tokens are revoked.',
    later: 'The token they hold passes the app’s checks until it expires, within 60 minutes. They can sign in again.',
  },
  delete: {
    label: 'Delete',
    says: PEOPLE_ACTION_COPY.delete,
    calls: ['AdminDeleteUser'],
    now: 'The identity is gone from Cognito and can’t be restored. Audit entries about them stay.',
    later: '',
  },
};

const DETAILS_TEMPORARY_PASSWORD: Readonly<Record<PeopleAction, PeopleActionDetail>> = {
  ...DETAILS_EMAILED_CODE,
  invite: {
    label: 'Invite',
    says: 'Cognito emails them a one-time password. They sign in with it, set a password and an authenticator, then save a passkey. The invite expires in 7 days if they don’t use it.',
    calls: ['AdminCreateUser (Cognito emails a one-time password; the app never sees it)', 'AdminAddUserToGroup'],
    now: 'The account exists, waiting for its one-time password (FORCE_CHANGE_PASSWORD).',
    later: `Unused after ${INVITE_EXPIRY_DAYS} days, it’s disabled automatically.`,
  },
  resend: {
    label: 'Resend invite',
    says: 'Sends a new one-time password; the old one stops working. Only for an invite nobody has used.',
    calls: ['AdminCreateUser (MessageAction RESEND)'],
    now: 'A new one-time password goes out. The 7-day expiry stays the same.',
    later: '',
  },
};

/** Each People action's label, copy, Cognito calls, and timing, for the pool's invite mode. */
const DETAILS_SIMPLE: Readonly<Record<PeopleAction, PeopleActionDetail>> = Object.freeze({
  ...DETAILS_EMAILED_CODE,
  invite: { ...DETAILS_EMAILED_CODE.invite, says: PEOPLE_INVITE_COPY_SIMPLE },
});

/** What each People action says and does. `signInMode: 'simple'` (ADR 0029) drops the passkey step from the invite's words. */
export function peopleActionDetails(mode: InviteMode = 'emailed-code', options: { signInMode?: 'full' | 'simple' } = {}): Readonly<Record<PeopleAction, PeopleActionDetail>> {
  if (mode === 'temporary-password') return DETAILS_TEMPORARY_PASSWORD;
  return options.signInMode === 'simple' ? DETAILS_SIMPLE : DETAILS_EMAILED_CODE;
}

// ---- Lost passkey -------------------------------------------------------------------------------

export interface LostPasskeyGuide {
  /** Why there's no button. */
  why: string;
  steps: readonly string[];
  /** The only call involved, which the admin makes from the first step. */
  calls: readonly string[];
}

/**
 * No admin API lists or deletes someone's passkeys, so a lost passkey is a guided fix through the
 * person's own account. Pass `emailCodes: false` for an admin pool, which has no emailed code to fall
 * back on.
 */
export function lostPasskeyGuidance(options: { emailCodes?: boolean } = {}): LostPasskeyGuide {
  const emailCodes = options.emailCodes ?? true;
  const why = 'No admin call lists or deletes someone’s passkeys. The fix runs through their own account.';
  const signOut = 'Sign them out everywhere, so a stolen device’s session ends at its next refresh (within 60 minutes).';
  const lastResort = 'Last resort: disable them, then (the owner or a Super admin, after the retention period) delete and invite again. They get a new ID.';
  if (emailCodes) {
    return {
      why,
      calls: ['AdminUserGlobalSignOut'],
      steps: [
        signOut,
        'Check it’s really them some other way, such as a call to a number already on file: the inbox is now the key.',
        'They sign in with an emailed code. (A passkey synced by a password manager usually makes this unnecessary.)',
        'They remove the old passkey and add a new one under My account.',
        lastResort,
      ],
    };
  }
  return {
    why,
    calls: ['AdminUserGlobalSignOut'],
    steps: [
      signOut,
      'This pool has no emailed codes, so they can get back in only with a passkey synced to another device, or their password and authenticator if they still have them.',
      'If they can sign in, they remove the old passkey and add a new one under My account.',
      'Otherwise, after checking it’s really them some other way: ' + lastResort.charAt(0).toLowerCase() + lastResort.slice(1),
    ],
  };
}

// ---- Activity wording ---------------------------------------------------------------------------

const DONE: Readonly<Record<string, string>> = {
  'people.invite': 'invited',
  'people.resend': 'resent the invite to',
  'people.changeRole': 'changed the role of',
  'people.transferOwnership': 'transferred ownership to',
  'people.disable': 'disabled',
  'people.enable': 're-enabled',
  'people.signOutEverywhere': 'signed out everywhere',
  'people.delete': 'deleted',
  'people.expireInvite': 'disabled the unused invite for',
  'resources.create': 'created',
  'resources.add': 'gave access to',
  'resources.changeRole': 'changed the access of',
  'resources.remove': 'removed the access of',
  'resources.invite': 'invited',
  'resources.delete': 'removed all access to',
  'accounts.signUp': 'created an account for',
  'accounts.deleteUnverified': 'deleted the never-verified sign-up for',
  'people.approveRequest': 'approved the request from',
  'people.declineRequest': 'declined the request from',
  'people.declineRequests': 'declined',
  'account.delete': 'deleted their own account',
  'account.requestEmailChange': 'asked to change their own email address',
  'account.changeEmail': 'changed their own email address',
  'settings.signInHelp': 'changed the sign-in help address',
  'settings.rolePolicy': 'updated the role policy',
  'settings.rolePolicy.reset': 'reset the role policy',
  'people.updateProfile': 'updated the directory profile for',
  'account.profile.selfUpdate': 'updated their directory profile',
  'people.customRole.assign': 'updated the custom role of',
  'account.roleUpgrade.request': 'requested an operational role upgrade',
  'account.roleUpgrade.withdraw': 'withdrew their role upgrade request',
  'people.roleUpgrade.approve': 'approved the role upgrade request from',
  'people.roleUpgrade.decline': 'declined the role upgrade request from',
  'settings.inviteWelcomeNote': 'updated the invite email welcome note',
  'settings.email.sendTest': 'sent a test email to',
  'settings.releaseNotes': 'updated release notes',
  'people.eligible.add': 'pre-approved',
  'people.eligible.remove': 'removed from pre-approved',
  'people.eligible.claim': 'provisioned pre-approved account for',
};

const TRIED: Readonly<Record<string, string>> = {
  'people.invite': 'tried to invite',
  'people.resend': 'tried to resend the invite to',
  'people.changeRole': 'tried to change the role of',
  'people.transferOwnership': 'tried to transfer ownership to',
  'people.disable': 'tried to disable',
  'people.enable': 'tried to re-enable',
  'people.signOutEverywhere': 'tried to sign out',
  'people.delete': 'tried to delete',
  'people.expireInvite': 'tried to disable the unused invite for',
  'resources.create': 'tried to create',
  'resources.add': 'tried to give access to',
  'resources.changeRole': 'tried to change the access of',
  'resources.remove': 'tried to remove the access of',
  'resources.invite': 'tried to invite',
  'resources.delete': 'tried to remove all access to',
  'accounts.signUp': 'tried to create an account for',
  'accounts.deleteUnverified': 'tried to delete the never-verified sign-up for',
  'people.approveRequest': 'tried to approve the request from',
  'people.declineRequest': 'tried to decline the request from',
  'people.declineRequests': 'tried to decline',
  'account.delete': 'tried to delete their own account',
  'account.requestEmailChange': 'tried to ask to change their own email address',
  'account.changeEmail': 'tried to change their own email address',
  'settings.signInHelp': 'tried to change the sign-in help address',
  'settings.rolePolicy': 'tried to update the role policy',
  'settings.rolePolicy.reset': 'tried to reset the role policy',
  'people.updateProfile': 'tried to update the directory profile for',
  'account.profile.selfUpdate': 'tried to update their directory profile',
  'people.customRole.assign': 'tried to update the custom role of',
  'account.roleUpgrade.request': 'tried to request an operational role upgrade',
  'account.roleUpgrade.withdraw': 'tried to withdraw their role upgrade request',
  'people.roleUpgrade.approve': 'tried to approve the role upgrade request from',
  'people.roleUpgrade.decline': 'tried to decline the role upgrade request from',
  'settings.inviteWelcomeNote': 'tried to update the invite email welcome note',
  'settings.email.sendTest': 'tried to send a test email to',
  'settings.releaseNotes': 'tried to update release notes',
  'people.eligible.add': 'tried to pre-approve',
  'people.eligible.remove': 'tried to remove from pre-approved',
  'people.eligible.claim': 'tried to provision pre-approved account for',
};

/** How the Activity page names a system actor. */
const SYSTEM_ACTORS: Readonly<Record<string, string>> = {
  'system:sign-up': 'The sign-up form',
  'system:unverified-sweep': 'Scheduled job',
  'system:invite-expiry': 'Scheduled job',
  'system:pre-approved': 'Pre-approved sign-in',
};

const isResourceRoleName = (value: unknown): value is ResourceRole => typeof value === 'string' && value in RESOURCE_ROLE_LABEL;

export interface ActivityLine {
  /** "Bob", or the actor's email, or "Scheduled job". */
  actor: string;
  /** "changed the role of", "tried to disable". */
  verb: string;
  /** The person or item acted on. */
  target: string;
  /** "Admin – content only → Super admin", when the row has a before and after worth showing. */
  change?: string;
  reason?: string;
  /** "ok", "refused: …", "partly done", "outcome not recorded". */
  status: string;
  /** "intent logged → AdminDisableUser: ok → result: ok". */
  trail: string;
  /** "203.0.113.24 · Safari". */
  from?: string;
}

function summarize(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    // Access to one item: its role there ("no access" when it was removed).
    if ('resourceRole' in v) return isResourceRoleName(v.resourceRole) ? RESOURCE_ROLE_LABEL[v.resourceRole] : 'no access';
    if ('adminRole' in v) return roleLabel(v.adminRole as string | null);
    if ('role' in v && typeof v.role === 'string') return roleLabel(v.role);
    if ('enabled' in v) return v.enabled ? 'enabled' : 'disabled';
    if ('deleted' in v) return 'deleted';
  }
  return undefined;
}

/** An item as screens name it: the app's noun and, when known, the item's name. Never its ID. */
export interface ActivityItem {
  /** The app's word for it ("project"). */
  noun: string;
  /** Its name ("Roads 2027"), when it could be read. */
  name?: string;
}

export interface DescribeActivityOptions {
  /**
   * The current noun and name of the item a row names (`target.recordId`, `type:id`), from the app's
   * own store. Without it (or when it returns nothing), the noun and name recorded on the row are
   * used, then the type; an item is never shown by its ID.
   */
  items?: (recordId: string) => ActivityItem | undefined;
}

const NO_EMAIL = 'an account with no email on file';

function article(noun: string): string {
  return /^[aeiou]/i.test(noun) ? 'an' : 'a';
}

/** "the project “Roads 2027”", or "a project" when the name can't be read. */
export function itemPhrase(item: ActivityItem): string {
  return item.name ? `the ${item.noun} “${item.name}”` : `${article(item.noun)} ${item.noun}`;
}

/** The item a row names: the app's current noun and name, else the row's snapshot, else its type. */
function activityItem(e: AuditEvent, items: DescribeActivityOptions['items']): ActivityItem | undefined {
  const recordId = e.target?.recordId;
  if (recordId === undefined) return undefined;
  const snapshot = [e.after, e.before]
    .map((v) => (typeof v === 'object' && v !== null ? (v as { item?: unknown }).item : undefined))
    .find((v): v is { noun?: unknown; name?: unknown } => typeof v === 'object' && v !== null);
  let resolved: ActivityItem | undefined;
  try {
    resolved = items?.(recordId);
  } catch {
    resolved = undefined;
  }
  const colon = recordId.indexOf(':');
  const type = colon > 0 ? recordId.slice(0, colon) : '';
  const typeNoun = /^[a-z][a-z0-9-]{0,39}$/.test(type) ? type.replace(/-/g, ' ') : 'item';
  const noun = resolved?.noun ?? (typeof snapshot?.noun === 'string' ? snapshot.noun : typeNoun);
  const name = resolved?.name ?? (typeof snapshot?.name === 'string' && snapshot.name !== '' ? snapshot.name : undefined);
  return { noun, ...(name !== undefined && { name }) };
}

/** Plain-language wording for one Activity entry. People are named by name or email, items by noun and name: never by an ID. */
export function describeActivity(
  entry: ActivityEntry,
  names: (sub: string) => string | undefined = () => undefined,
  options: DescribeActivityOptions = {},
): ActivityLine {
  const e: AuditEvent = entry.event;
  const actor = e.actor.kind === 'system' ? (SYSTEM_ACTORS[e.actor.sub] ?? 'Scheduled job') : (names(e.actor.sub) ?? e.actor.email ?? NO_EMAIL);
  const failed = entry.status === 'failed' || entry.status === 'refused' || entry.status === 'unknown';
  const verb = (failed ? TRIED[e.action] : DONE[e.action]) ?? e.action;
  const person = e.target && (e.target.sub ?? e.target.email) !== undefined ? ((e.target.sub ? names(e.target.sub) : undefined) ?? e.target.email ?? NO_EMAIL) : undefined;
  const item = activityItem(e, options.items);
  const what = item ? itemPhrase(item) : undefined;
  let target: string;
  switch (e.action) {
    case 'resources.create':
      target = [what, person && `with ${person} as its Manager`].filter(Boolean).join(', ');
      break;
    case 'resources.invite':
      target = [person, what && `with access to ${what} only`].filter(Boolean).join(', ');
      break;
    case 'resources.add':
    case 'resources.changeRole':
    case 'resources.remove':
      target = [person, what && `on ${what}`].filter(Boolean).join(', ');
      break;
    case 'people.declineRequests': {
      // One entry for many requests: the count (the row lists their IDs and addresses).
      const listed = typeof e.after === 'object' && e.after !== null ? (e.after as { requests?: unknown }).requests : undefined;
      const n = Array.isArray(listed) ? listed.length : undefined;
      target = n === undefined ? 'requests all at once' : `${n} ${n === 1 ? 'request' : 'requests'} all at once`;
      break;
    }
    case 'people.eligible.add':
    case 'people.eligible.remove': {
      const listed = typeof e.after === 'object' && e.after !== null ? (e.after as { emails?: unknown }).emails : undefined;
      const emails = Array.isArray(listed) ? (listed as unknown[]) : undefined;
      target =
        emails === undefined
          ? 'pre-approved people'
          : emails.length === 1 && typeof emails[0] === 'string'
            ? emails[0]
            : `${emails.length} pre-approved people`;
      break;
    }
    case 'account.delete':
    case 'account.requestEmailChange':
    case 'account.changeEmail':
    case 'account.profile.selfUpdate':
    case 'account.roleUpgrade.request':
    case 'account.roleUpgrade.withdraw':
    case 'settings.signInHelp':
    case 'settings.rolePolicy':
    case 'settings.rolePolicy.reset':
    case 'settings.inviteWelcomeNote':
    case 'settings.inviteWelcome.set':
    case 'settings.inviteWelcome.reset':
    case 'settings.releaseNotes':
      // The actor acted on themselves, or on a setting: the verb says it all.
      target = '';
      break;
    default:
      target = person ?? what ?? '';
  }
  const before = summarize(e.before);
  const after = summarize(e.after);
  const change = before !== undefined || after !== undefined ? `${before ?? '—'} → ${after ?? '—'}` : undefined;
  const status =
    entry.status === 'ok'
      ? 'ok'
      : entry.status === 'partial'
        ? 'partly done'
        : entry.status === 'failed'
          ? 'failed, nothing changed'
          : entry.status === 'refused'
            ? `refused${e.error ? `: ${e.error}` : ''}`
            : entry.status === 'unknown'
              ? 'outcome not recorded (in progress, or the result couldn’t be written)'
              : 'recorded';
  const calls = (e.calls ?? []).join(' → ');
  const trail =
    e.phase === 'result'
      ? `intent logged → ${calls || 'no calls'} → result: ${e.outcome ?? 'ok'}`
      : e.phase === 'intent'
        ? `intent logged → ${calls ? `planned: ${calls}` : 'no calls planned'} → no result`
        : e.phase === 'refused'
          ? 'refused, no change made'
          : 'recorded';
  const from = [e.context?.ip, e.context?.userAgent].filter(Boolean).join(' · ') || undefined;
  return {
    actor,
    verb,
    target,
    ...(change !== undefined && { change }),
    ...(e.reason !== undefined && { reason: e.reason }),
    status,
    trail,
    ...(from !== undefined && { from }),
  };
}
