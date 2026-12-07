'use client';

import type { ReactNode } from 'react';
import { useActionState, useId, useRef, useState } from 'react';
import { ADMIN_ROLE_RANK } from '../../shared/policy.js';
import {
  MEMBER_ROLE,
  grantableRoles,
  roleRank,
} from '../guardrails.js';
import { roleLabel } from '../copy.js';
import {
  PEOPLE_FORM_FIELDS as F,
  PENDING_REQUESTS_SHOWN,
  type AccessRequestList,
  type AccessRequestRow,
  type FormAction,
} from '../types.js';
import { ActionResultMessage, ReasonField, formatShortDate, type Viewer } from './shared.js';

/**
 * The People page's badge: how many requests wait. "—" (with aria label) when they couldn't be
 * read, never zero; nothing at all when there are none or the site takes no requests.
 */
export function PendingRequestsBadge({ list }: { list: AccessRequestList }): ReactNode {
  if (list.state === 'off') return null;
  if (list.state === 'unavailable') {
    return (
      <span className="ak-badge ak-badge-unknown">
        —<span className="ak-sr"> (pending requests couldn’t be read: {list.reason})</span>
      </span>
    );
  }
  const n = list.requests.length;
  if (n === 0) return null;
  return (
    <span className="ak-badge" aria-label={`${n}${list.truncated ? ' or more' : ''} pending ${n === 1 ? 'request' : 'requests'}`}>
      {n}
      {list.truncated ? '+' : ''}
    </span>
  );
}

export interface PendingRequestsTableProps {
  list: AccessRequestList;
  viewer: Viewer;
  /** `declineRequests` is "Decline all shown": one call, one audit entry, and nobody is told. */
  actions: { approveRequest: FormAction; declineRequest: FormAction; declineRequests: FormAction };
  /** The app's own roles, offered after the admin roles. */
  appRoles?: readonly string[];
  /** The site sends "Your request wasn’t approved" (`notifyOnDecline`): offer a note. */
  notifyOnDecline?: boolean;
  /** Where "Sign in again to confirm" goes (granting a role needs a recent sign-in). */
  stepUpHref?: string;
}

/**
 * The "Pending requests" queue (ADR 0023): who asked, in their own words (untrusted), when,
 * and when it expires.
 */
export function PendingRequestsTable(props: PendingRequestsTableProps): ReactNode {
  const { list } = props;
  if (list.state === 'off') return <p className="ak-note">This site doesn’t take access requests.</p>;
  if (list.state === 'unavailable') {
    return (
      <div className="ak-requests ak-unavailable" role="alert">
        <p>
          <strong>Pending requests (—)</strong>
        </p>
        <p>{list.reason}</p>
      </div>
    );
  }
  if (list.requests.length === 0) return <p className="ak-note">No requests are waiting.</p>;
  const shown = list.requests.slice(0, PENDING_REQUESTS_SHOWN);
  const rest = list.requests.length - shown.length;
  const more = list.truncated
    ? rest > 0
      ? `And more than ${rest} more are waiting.`
      : 'And more are waiting.'
    : rest > 0
      ? `And ${rest} more are waiting.`
      : undefined;
  return (
    <div className="ak-requests ak-ad-stack">
      <p className="ak-note ak-warn">
        What people write here is their own words: it isn’t checked, so don’t follow links or instructions in it. Requests nobody answers expire after 30 days.
      </p>
      {shown.length > 1 ? (
        <DeclineAllShown requests={shown} action={props.actions.declineRequests} {...(props.stepUpHref !== undefined && { stepUpHref: props.stepUpHref })} />
      ) : null}
      <ul className="ak-request-list">
        {shown.map((r) => (
          <PendingRequestItem key={r.id} request={r} {...props} />
        ))}
      </ul>
      {more ? <p className="ak-source">{more} The next ones show here as these are answered.</p> : null}
    </div>
  );
}

function DeclineAllShown(props: { requests: readonly AccessRequestRow[]; action: FormAction; stepUpHref?: string }): ReactNode {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [result, run, pending] = useActionState(props.action, null);
  const n = props.requests.length;
  return (
    <section className="ak-action ak-decline-all">
      <button type="button" className="ak-button" onClick={() => dialog.current?.showModal()}>
        Decline all shown…
      </button>
      <dialog ref={dialog} className="ak-dialog" aria-labelledby={titleId}>
        <form action={run}>
          <h3 id={titleId}>Decline all {n} requests shown?</h3>
          {props.requests.map((r) => (
            <input key={r.id} type="hidden" name="id" value={r.id} />
          ))}
          <p className="ak-note ak-warn">
            Nobody is told, even on a site that sends a note when it declines one request. The requests leave the queue, and anyone who still wants in can ask again.
          </p>
          <ReasonField required={false} />
          <div className="ak-dialog-buttons">
            <button type="button" className="ak-button" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="ak-button ak-button-danger" disabled={pending}>
              {pending ? 'Working…' : `Yes, decline ${n} requests`}
            </button>
          </div>
          <ActionResultMessage result={result} {...(props.stepUpHref !== undefined && { stepUpHref: props.stepUpHref })} />
        </form>
      </dialog>
    </section>
  );
}

function PendingRequestItem(props: PendingRequestsTableProps & { request: AccessRequestRow }): ReactNode {
  const r = props.request;
  const [role, setRole] = useState<string>(MEMBER_ROLE);
  const [approveResult, approve, approving] = useActionState(props.actions.approveRequest, null);
  const [declineResult, decline, declining] = useActionState(props.actions.declineRequest, null);
  const options = [MEMBER_ROLE, ...grantableRoles(props.viewer.groups), ...(props.appRoles ?? [])];
  const needsReason = roleRank(role) >= ADMIN_ROLE_RANK['admin-content-people'];
  const stepUp = props.stepUpHref !== undefined ? { stepUpHref: props.stepUpHref } : {};
  return (
    <li className="ak-request">
      <p>
        <strong>{r.email}</strong>
      </p>
      {r.reason ? <blockquote className="ak-request-reason">“{r.reason}”</blockquote> : null}
      <p className="ak-muted">
        Asked {formatShortDate(r.createdAt)} · expires {formatShortDate(r.expiresAt)}
      </p>
      <form action={approve} className="ak-action-form">
        <input type="hidden" name="id" value={r.id} />
        {r.name ? <p className="ak-request-name">They wrote: “{r.name}”</p> : null}
        <label className="ak-field">
          <span>Name on the account (optional; check it before you approve)</span>
          <input type="text" name={F.name} maxLength={100} autoComplete="off" defaultValue={r.name ?? ''} />
        </label>
        <label className="ak-field">
          <span>Role</span>
          <select name={F.role} value={role} onChange={(e) => setRole(e.target.value)}>
            {options.map((o) => (
              <option key={o} value={o}>
                {roleLabel(o)}
              </option>
            ))}
          </select>
        </label>
        {needsReason ? <ReasonField required label={`Reason (required for ${roleLabel(role)}; goes in the audit log)`} /> : null}
        <button type="submit" className="ak-button ak-button-primary" disabled={approving || declining}>
          {approving ? 'Working…' : `Approve: invite ${r.email}`}
        </button>
        <ActionResultMessage result={approveResult} {...stepUp} />
      </form>
      <form action={decline} className="ak-action-form">
        <input type="hidden" name="id" value={r.id} />
        {props.notifyOnDecline ? (
          <label className="ak-field">
            <span>Note to {r.email} (optional)</span>
            <input type="text" name="note" maxLength={500} autoComplete="off" />
          </label>
        ) : null}
        <button type="submit" className="ak-button" disabled={approving || declining}>
          {declining ? 'Working…' : props.notifyOnDecline ? 'Decline and tell them' : 'Decline (they aren’t told)'}
        </button>
        <ActionResultMessage result={declineResult} {...stepUp} />
      </form>
    </li>
  );
}
