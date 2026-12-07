'use client';

import type { ReactNode } from 'react';
import {
  MEMBER_ROLE,
  type PeopleAction,
  checkPeopleAction,
  grantableRoles,
} from '../guardrails.js';
import { type PeopleActionDetail } from '../copy.js';
import { PEOPLE_FORM_FIELDS as F, type ActionResult, type FormAction, type PersonRow } from '../types.js';

export const unavailableFormAction: FormAction = () =>
  Promise.resolve({ ok: false, code: 'unavailable', error: 'Action unavailable.', changed: 'nothing' });

export interface Viewer {
  readonly sub: string;
  /** Live groups (from `requireCan(…, { live: true })`). */
  readonly groups: readonly string[];
  /** Their capabilities, when the app's map differs from the standard one. */
  readonly capabilities?: readonly string[];
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toISOString().slice(0, 10);
}

export function formatDateTimeDisplay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function describePersonStatus(p: PersonRow): { label: string; tone: 'active' | 'invited' | 'warning' | 'danger'; note?: string } {
  if (!p.enabled) {
    return {
      label: 'Disabled',
      tone: 'danger',
      note: p.emailVerified ? 'Re-enabling restores member access only' : 'Invite revoked or expired',
    };
  }
  switch (p.invite.status) {
    case 'accepted':
      return { label: 'Active', tone: 'active' };
    case 'pending':
      return { label: `Invited · expires ${formatShortDate(p.invite.expiresAt)}`, tone: 'invited', note: 'Hasn’t signed in yet' };
    case 'expiring-soon':
      return { label: `Expiring ${formatShortDate(p.invite.expiresAt)}`, tone: 'warning', note: 'Hasn’t signed in yet' };
    case 'expired':
      return { label: 'Invite expired', tone: 'warning', note: 'Disabled by the next expiry sweep' };
    case 'disabled':
      return { label: 'Disabled', tone: 'danger' };
  }
}

/** Which actions this viewer may take on this person, as the server will judge them (it re-checks). */
export function allowedPeopleActions(viewer: Viewer, person: PersonRow, ownerCount: number, appRoles: readonly string[] = []): PeopleAction[] {
  const actor = {
    sub: viewer.sub,
    groups: viewer.groups,
    ...(viewer.capabilities !== undefined && { capabilities: new Set(viewer.capabilities) }),
  };
  const target = { sub: person.sub, groups: person.groups, enabled: person.enabled, invite: person.invite.status };
  const candidates: PeopleAction[] = person.enabled
    ? ['changeRole', 'transferOwnership', 'resend', 'signOutEverywhere', 'disable']
    : ['enable', 'delete'];
  return candidates.filter((action) => {
    const toRole = action === 'changeRole' ? (grantableRoles(viewer.groups).find((r) => r !== person.adminRole) ?? MEMBER_ROLE) : undefined;
    return checkPeopleAction({
      action,
      actor,
      target,
      knownRoles: appRoles,
      ownerCount,
      ...(toRole !== undefined && { toRole }),
      ...((action === 'changeRole' || action === 'transferOwnership') && { reason: 'precheck' }),
    }).ok;
  });
}

/** The result of an action, said plainly. Failures say whether anything changed. */
export function ActionResultMessage({ result, stepUpHref }: { result: ActionResult | null; stepUpHref?: string }): ReactNode {
  if (!result) return null;
  if (result.ok) {
    return (
      <p className="ak-result ak-result-ok" role="status">
        {result.message}
      </p>
    );
  }
  return (
    <div className="ak-result ak-result-error" role="alert">
      <p>{result.error}</p>
      {result.code === 'step_up_required' && stepUpHref ? (
        <p>
          <a href={stepUpHref}>Sign in again to confirm</a>
        </p>
      ) : null}
      {result.changed !== 'nothing' ? (
        <p className="ak-result-changed">
          {result.changed === 'yes' ? 'The change was made.' : 'Part of the change was made.'} The Activity page shows exactly which calls ran.
        </p>
      ) : null}
    </div>
  );
}

/** What a button does: what the screen says, the Cognito calls, and what lands now versus later. */
export function ActionExplainer({ detail }: { detail: PeopleActionDetail }): ReactNode {
  return (
    <div className="ak-explain">
      <p className="ak-says">{detail.says}</p>
      <dl className="ak-timing">
        <dt>Now</dt>
        <dd>{detail.now}</dd>
        {detail.later ? (
          <>
            <dt>Later</dt>
            <dd>{detail.later}</dd>
          </>
        ) : null}
        <dt>Cognito calls (after the intent is in the audit log)</dt>
        <dd>
          <ul className="ak-calls">
            {detail.calls.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ul>
        </dd>
      </dl>
    </div>
  );
}

export function ReasonField({ required, label }: { required: boolean; label?: string }): ReactNode {
  return (
    <label className="ak-field ak-ad-field">
      <span>{label ?? (required ? 'Reason (goes in the audit log)' : 'Reason (optional; goes in the audit log)')}</span>
      <input type="text" name={F.reason} required={required} minLength={required ? 3 : undefined} maxLength={500} autoComplete="off" />
    </label>
  );
}
