'use client';

import type { FormEvent, ReactNode } from 'react';
import { useId, useState } from 'react';
import {
  buildOptimisticPendingRoleUpgrade,
  type ActionResult,
  type RequestableRoleOption,
  type RoleUpgradeRequest,
} from '../shared/admin-types.js';
import { ROLE_UPGRADE } from './copy.js';

export interface RoleUpgradeRequestCardProps {
  readonly currentRoleLabel: string;
  readonly requestableRoles: readonly RequestableRoleOption[];
  readonly pendingRequest?: RoleUpgradeRequest | null;
  readonly latestRequest?: RoleUpgradeRequest | null;
  readonly organizationLabel?: string;
  readonly onSubmit: (input: {
    requestedRoleId: string;
    reason: string;
    organizationNote?: string;
  }) => Promise<ActionResult>;
  readonly onWithdraw?: () => Promise<ActionResult>;
}

/**
 * Self-service operational role upgrade card for `/account` or workspace settings.
 * Sends requests directly to Admin → People → Role Upgrades.
 */
export function RoleUpgradeRequestCard({
  currentRoleLabel,
  requestableRoles,
  pendingRequest = null,
  latestRequest = null,
  organizationLabel = ROLE_UPGRADE.organizationLabelDefault,
  onSubmit,
  onWithdraw,
}: RoleUpgradeRequestCardProps): ReactNode {
  const headingId = useId();
  const orgId = useId();
  const reasonId = useId();
  const [selectedRoleId, setSelectedRoleId] = useState<string>(requestableRoles[0]?.roleId ?? '');
  const [organizationNote, setOrganizationNote] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [activePending, setActivePending] = useState<RoleUpgradeRequest | null>(pendingRequest);

  if (requestableRoles.length === 0) return null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedRoleId) {
      setStatus({ kind: 'err', text: ROLE_UPGRADE.selectRoleError });
      return;
    }
    if (reason.trim().length < 5) {
      setStatus({ kind: 'err', text: ROLE_UPGRADE.reasonTooShortError });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const res = await onSubmit({
        requestedRoleId: selectedRoleId,
        reason: reason.trim(),
        ...(organizationNote.trim() ? { organizationNote: organizationNote.trim() } : {}),
      });
      if (!res.ok) {
        setStatus({ kind: 'err', text: res.error });
        return;
      }
      setStatus({ kind: 'ok', text: res.message });
      setActivePending(
        buildOptimisticPendingRoleUpgrade({
          requestedRoleId: selectedRoleId,
          reason,
          ...(organizationNote.trim() ? { organizationNote } : {}),
        }),
      );
    } catch {
      setStatus({ kind: 'err', text: ROLE_UPGRADE.submitNetworkError });
    } finally {
      setBusy(false);
    }
  }

  async function handleWithdraw() {
    if (!onWithdraw) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await onWithdraw();
      if (!res.ok) {
        setStatus({ kind: 'err', text: res.error });
        return;
      }
      setActivePending(null);
      setStatus({ kind: 'ok', text: res.message });
    } catch {
      setStatus({ kind: 'err', text: ROLE_UPGRADE.withdrawNetworkError });
    } finally {
      setBusy(false);
    }
  }

  const labelFor = (roleId: string) =>
    requestableRoles.find((r) => r.roleId === roleId)?.label ?? roleId;

  return (
    <section data-auth-kit-upgrade="" aria-labelledby={headingId} className="ak-upgrade-card">
      <div className="ak-upgrade-head">
        <div>
          <h2 id={headingId} className="ak-profile-heading">{ROLE_UPGRADE.heading}</h2>
          <p className="ak-profile-sub">
            {ROLE_UPGRADE.currentRolePrefix}{' '}<strong>{currentRoleLabel}</strong>
          </p>
        </div>
      </div>

      {activePending ? (
        <div className="ak-upgrade-pending">
          <p className="ak-profile-sub">
            {ROLE_UPGRADE.pendingPrefix}{' '}<strong>{labelFor(activePending.requestedRoleId)}</strong>: “{activePending.reason}”
          </p>
          {onWithdraw ? (
            <button type="button" className="ak-profile-btn ak-profile-btn-quiet" disabled={busy} onClick={() => void handleWithdraw()}>
              {busy ? ROLE_UPGRADE.withdrawing : ROLE_UPGRADE.withdrawButton}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {latestRequest && latestRequest.status === 'declined' ? (
            <p className="ak-profile-hint">
              {ROLE_UPGRADE.declinedNotice(labelFor(latestRequest.requestedRoleId), latestRequest.decisionNote)}
            </p>
          ) : null}

          <form noValidate onSubmit={(e) => void handleSubmit(e)} className="ak-profile-form">
            <fieldset className="ak-upgrade-choices">
              <legend className="ak-upgrade-legend">{ROLE_UPGRADE.requestedRoleLegend}</legend>
              <div className="ak-upgrade-role-grid">
                {requestableRoles.map((opt) => {
                  const selected = selectedRoleId === opt.roleId;
                  return (
                    <label key={opt.roleId} className="ak-upgrade-role-option" data-selected={selected ? 'true' : undefined}>
                      <input
                        type="radio"
                        name="requestedRoleId"
                        value={opt.roleId}
                        checked={selected}
                        onChange={() => setSelectedRoleId(opt.roleId)}
                      />
                      <span className="ak-upgrade-role-body">
                        <strong>{opt.label}</strong>
                        {opt.description ? <span>{opt.description}</span> : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <label htmlFor={orgId} className="ak-profile-field">
              <span>{organizationLabel}</span>
              <input
                id={orgId}
                type="text"
                value={organizationNote}
                maxLength={120}
                onChange={(e) => setOrganizationNote(e.target.value)}
              />
            </label>

            <label htmlFor={reasonId} className="ak-profile-field">
              <span>{ROLE_UPGRADE.reasonLabel}</span>
              <textarea
                id={reasonId}
                rows={3}
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>

            <div className="ak-profile-footer">
              <span className="ak-profile-hint">{ROLE_UPGRADE.adminHint}</span>
              <button type="submit" className="ak-profile-submit" disabled={busy}>
                {busy ? ROLE_UPGRADE.submitting : ROLE_UPGRADE.submitButton}
              </button>
            </div>
          </form>
        </>
      )}

      {status ? (
        <p
          className={status.kind === 'ok' ? 'ak-profile-status-ok' : 'ak-profile-error'}
          role={status.kind === 'ok' ? 'status' : 'alert'}
        >
          {status.text}
        </p>
      ) : null}
    </section>
  );
}
