/**
 * Pure shared UI & domain types for `auth-kit/client`, `auth-kit/admin`, and `auth-kit/admin/ui`.
 * Zero runtime imports so both browser client components (`auth-kit/client`) and server modules
 * can share these contracts without crossing `test/package/hygiene.test.ts` module boundaries.
 */

export type ActionErrorCode =
  /** Not signed in, or the session ended. */
  | 'unauthenticated'
  /** Signed in, but this needs a sign-in in the last few minutes. */
  | 'step_up_required'
  /** The acting person lacks the capability. */
  | 'forbidden'
  /** A guardrail refused it (see the message). */
  | 'refused'
  /** The input was malformed. */
  | 'invalid'
  /** No such person or record. */
  | 'not_found'
  /** Another conflicting request/state already exists. */
  | 'conflict'
  /** The item changed since the page loaded. Reload and try again. */
  | 'stale'
  /** The audit log couldn't be written before the change, so nothing was changed. */
  | 'audit_unavailable'
  /** The change was made and its intent is logged, but the result row couldn't be written. */
  | 'audit_incomplete'
  /** Cognito (or the mailer) refused or couldn't be reached. `changed` says how far it got. */
  | 'failed'
  /** Cognito or AWS couldn't be reached to check the person or the actor. Nothing was changed. */
  | 'unavailable';

/**
 * What an action did. `changed` is honest about partial work: a failure can still have changed
 * something, and the screen must say so.
 */
export type ActionResult =
  | { ok: true; message: string; auditId?: string; subject?: { sub: string; email?: string } }
  | {
      ok: false;
      code: ActionErrorCode;
      error: string;
      changed: 'nothing' | 'partly' | 'yes';
      /** For `step_up_required`: the maximum sign-in age. */
      maxAgeSeconds?: number;
      /** The guardrail that refused, for `refused`. */
      guardrail?: string;
      auditId?: string;
    };

/** Supported cropped headshot MIME types (never SVG/HTML). */
export type AvatarMimeType = 'image/webp' | 'image/jpeg' | 'image/png';

/** A server action as React `useActionState` calls it. */
export type FormAction = (previous: ActionResult | null, data: FormData) => Promise<ActionResult>;

/** Safe clean single-line text normalization used in profiles and upgrade requests. */
export function cleanProfileText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

/** Deterministic two-letter initials fallback from a display name or email address. */
export function computePersonInitials(nameOrEmail: string): string {
  const cleaned = cleanProfileText(nameOrEmail, 120);
  if (!cleaned) return '??';
  const localPart = cleaned.includes('@') ? (cleaned.split('@')[0] ?? cleaned) : cleaned;
  const words = localPart.replace(/[._-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ''}${words[words.length - 1]![0] ?? ''}`.toUpperCase();
  }
  const single = words[0] ?? localPart;
  return single.slice(0, 2).toUpperCase();
}

/** Formats "First Last" with graceful fallback to the Cognito name or email. */
export function formatDirectoryDisplayName(profile: {
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
  email?: string | null;
}): string {
  const first = cleanProfileText(profile.firstName, 80);
  const last = cleanProfileText(profile.lastName, 80);
  const full = [first, last].filter(Boolean).join(' ');
  if (full) return full;
  const cognito = cleanProfileText(profile.name, 120);
  if (cognito) return cognito;
  return cleanProfileText(profile.email, 254) || 'Member';
}

// ---- Operational Role Upgrade Requests ----------------------------------------------------------

export type RoleUpgradeStatus = 'pending' | 'approved' | 'declined' | 'withdrawn';

export interface RequestableRoleOption {
  /** Role identifier: an operational Cognito group (e.g. `analyst`) or custom role slug. */
  readonly roleId: string;
  readonly label: string;
  readonly description?: string;
}

export interface RoleUpgradeRequest {
  readonly id: string;
  readonly sub: string;
  readonly email: string;
  readonly displayName: string;
  readonly currentRoleId: string;
  readonly requestedRoleId: string;
  readonly organizationNote?: string;
  readonly reason: string;
  readonly status: RoleUpgradeStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly resolvedAt?: string;
  readonly resolvedByEmail?: string;
  readonly grantedRoleId?: string;
  readonly decisionNote?: string;
}

/** Builds a client-side optimistic pending role upgrade entry after submission. */
export function buildOptimisticPendingRoleUpgrade(input: {
  requestedRoleId: string;
  reason: string;
  organizationNote?: string;
  nowIso?: string;
}): RoleUpgradeRequest {
  const now = input.nowIso ?? new Date().toISOString();
  const org = cleanProfileText(input.organizationNote, 120);
  return {
    id: 'pending-local',
    sub: '',
    email: '',
    displayName: '',
    currentRoleId: '',
    requestedRoleId: input.requestedRoleId,
    ...(org ? { organizationNote: org } : {}),
    reason: input.reason.trim(),
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };
}
