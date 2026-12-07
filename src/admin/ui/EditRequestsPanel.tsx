'use client';

import type { ReactNode } from 'react';
import { useActionState, useId, useMemo, useState } from 'react';
import type { RequestableRoleOption, RoleUpgradeRequest } from '../../shared/admin-types.js';
import type { FormAction } from '../types.js';
import { AdminCloseIcon, AdminSegmentedControl, AdminSelect } from './primitives.js';
import { ActionResultMessage, formatDateTimeDisplay, unavailableFormAction } from './shared.js';

export interface EditRequestsPanelProps {
  readonly requests: readonly RoleUpgradeRequest[];
  readonly grantableRoles: readonly RequestableRoleOption[];
  readonly canManage: boolean;
  readonly approveAction?: FormAction;
  readonly declineAction?: FormAction;
  readonly stepUpHref?: string;
}

type FilterMode = 'pending' | 'resolved' | 'all';

type DrawerState =
  | { readonly kind: 'closed' }
  | { readonly kind: 'approve'; readonly request: RoleUpgradeRequest }
  | { readonly kind: 'decline'; readonly request: RoleUpgradeRequest };

function RequestDecisionDrawer({
  mode,
  request,
  grantableRoles,
  action,
  stepUpHref,
  onClose,
}: {
  readonly mode: 'approve' | 'decline';
  readonly request: RoleUpgradeRequest;
  readonly grantableRoles: readonly RequestableRoleOption[];
  readonly action?: FormAction;
  readonly stepUpHref?: string;
  readonly onClose: () => void;
}): ReactNode {
  const noteId = useId();
  const [grantedRoleId, setGrantedRoleId] = useState(
    grantableRoles.some((r) => r.roleId === request.requestedRoleId)
      ? request.requestedRoleId
      : (grantableRoles[0]?.roleId ?? request.requestedRoleId),
  );
  const [note, setNote] = useState('');
  const [result, run, pending] = useActionState(action ?? unavailableFormAction, null);

  return (
    <aside className="ak-ad-side-panel" aria-label={mode === 'approve' ? 'Approve role upgrade request' : 'Decline role upgrade request'}>
      <div className="ak-ad-panel-stack">
        <div className="ak-ad-panel-head">
          <div>
            <h3 className="ak-ad-panel-title">{mode === 'approve' ? 'Approve access request' : 'Decline request'}</h3>
            <p className="ak-ad-cell-sub">{request.displayName} ({request.email})</p>
          </div>
          <button type="button" className="ak-ad-icon-btn" aria-label="Close drawer" onClick={onClose}>
            <AdminCloseIcon />
          </button>
        </div>

        <dl className="ak-ad-kv">
          <dt>Requested role</dt>
          <dd>{grantableRoles.find((r) => r.roleId === request.requestedRoleId)?.label ?? request.requestedRoleId}</dd>
          {request.organizationNote ? (
            <>
              <dt>Team or org</dt>
              <dd>{request.organizationNote}</dd>
            </>
          ) : null}
          <dt>Reason given</dt>
          <dd>{request.reason}</dd>
        </dl>

        <form action={run} className="ak-ad-panel-form">
          <input type="hidden" name="id" value={request.id} />
          {mode === 'approve' && grantableRoles.length > 0 ? (
            <div className="ak-ad-field">
              <span>Grant role</span>
              <AdminSelect
                name="grantedRoleId"
                fullWidth
                size="md"
                value={grantedRoleId}
                onChange={setGrantedRoleId}
                options={grantableRoles.map((r) => ({
                  value: r.roleId,
                  label: r.label,
                  ...(r.description !== undefined && { description: r.description }),
                }))}
              />
            </div>
          ) : null}

          <label htmlFor={noteId} className="ak-ad-field">
            <span>{mode === 'approve' ? 'Optional note to requester' : 'Optional note explaining why'}</span>
            <textarea
              id={noteId}
              name="note"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>

          <button
            type="submit"
            disabled={pending || !action}
            className={mode === 'approve' ? 'ak-ad-btn-primary' : 'ak-ad-btn-danger'}
          >
            {pending ? 'Working…' : mode === 'approve' ? 'Approve and email member' : 'Decline and email member'}
          </button>

          <ActionResultMessage result={result} {...(stepUpHref !== undefined && { stepUpHref })} />
        </form>
      </div>
    </aside>
  );
}

/** Operational role-upgrade request queue rendered inside Admin → People. */
export function EditRequestsPanel({
  requests,
  grantableRoles,
  canManage,
  approveAction,
  declineAction,
  stepUpHref,
}: EditRequestsPanelProps): ReactNode {
  const [filter, setFilter] = useState<FilterMode>('pending');
  const [drawer, setDrawer] = useState<DrawerState>({ kind: 'closed' });

  const filtered = useMemo(() => {
    if (filter === 'pending') return requests.filter((r) => r.status === 'pending');
    if (filter === 'resolved') return requests.filter((r) => r.status !== 'pending');
    return requests;
  }, [filter, requests]);

  const pendingCount = useMemo(() => requests.filter((r) => r.status === 'pending').length, [requests]);
  const roleLabelFor = (id: string) => grantableRoles.find((r) => r.roleId === id)?.label ?? id;

  return (
    <div className={drawer.kind !== 'closed' ? 'ak-ad-split-layout' : 'ak-ad-stack'}>
      <div className="ak-ad-stack">
        <div className="ak-ad-toolbar">
          <AdminSegmentedControl
            ariaLabel="Filter role upgrade requests"
            value={filter}
            onChange={(v) => setFilter(v)}
            options={[
              { value: 'pending', label: `Pending (${pendingCount})` },
              { value: 'resolved', label: 'Resolved' },
              { value: 'all', label: `All (${requests.length})` },
            ]}
          />
        </div>

        <div className="ak-ad-table-wrap">
          <table className="ak-ad-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Requested</th>
                <th scope="col">Reason</th>
                <th scope="col">Submitted</th>
                <th scope="col">Status</th>
                {canManage ? (
                  <th scope="col" className="ak-ad-action-cell">
                    <span className="ak-sr">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="ak-ad-empty-cell">
                    {filter === 'pending' ? 'No pending role upgrade requests.' : 'No role upgrade requests match this filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((req) => (
                  <tr key={req.id}>
                    <td>
                      <div className="ak-ad-person-name">{req.displayName}</div>
                      <div className="ak-ad-cell-sub">{req.email}</div>
                      {req.organizationNote ? <div className="ak-ad-cell-sub">{req.organizationNote}</div> : null}
                    </td>
                    <td>{roleLabelFor(req.requestedRoleId)}</td>
                    <td className="ak-ad-reason-col">{req.reason}</td>
                    <td className="ak-ad-num-cell">{formatDateTimeDisplay(req.createdAt)}</td>
                    <td>
                      <span
                        className="ak-ad-status-word"
                        data-tone={
                          req.status === 'pending'
                            ? 'warning'
                            : req.status === 'approved'
                              ? 'active'
                              : 'muted'
                        }
                      >
                        {req.status === 'approved' && req.grantedRoleId
                          ? `Approved (${roleLabelFor(req.grantedRoleId)})`
                          : req.status.charAt(0).toUpperCase() + req.status.slice(1)}
                      </span>
                    </td>
                    {canManage ? (
                      <td className="ak-ad-action-cell">
                        {req.status === 'pending' ? (
                          <div className="ak-ad-row-btns">
                            <button
                              type="button"
                              className="ak-ad-inspect-btn"
                              aria-pressed={drawer.kind === 'approve' && drawer.request.id === req.id}
                              onClick={() => setDrawer({ kind: 'approve', request: req })}
                            >
                              Review
                            </button>
                            <button
                              type="button"
                              className="ak-ad-btn-ghost"
                              onClick={() => setDrawer({ kind: 'decline', request: req })}
                            >
                              Decline
                            </button>
                          </div>
                        ) : (
                          <span className="ak-ad-quiet-dash">—</span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {drawer.kind !== 'closed' ? (
        <RequestDecisionDrawer
          key={`${drawer.kind}:${drawer.request.id}`}
          mode={drawer.kind}
          request={drawer.request}
          grantableRoles={grantableRoles}
          action={drawer.kind === 'approve' ? approveAction : declineAction}
          {...(stepUpHref !== undefined && { stepUpHref })}
          onClose={() => setDrawer({ kind: 'closed' })}
        />
      ) : null}
    </div>
  );
}
