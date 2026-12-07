'use client';

import type { FormEvent, ReactNode } from 'react';
import { useActionState, useId, useMemo, useRef, useState } from 'react';
import {
  CORE_GOVERNANCE_ROLES,
  LEGACY_ADMIN_ROLES,
  MAX_CUSTOM_ROLES,
  parseStoredRolePolicy,
  resolveEffectiveRoleCapabilities,
  roleKindTrackLabel,
  roleSortWeight,
  slugifyRoleLabel,
  validateRolePolicyDraft,
  type CustomRoleDefinition,
  type RoleCapabilityDef,
  type RolePolicyCatalog,
  type RolePolicyKind,
  type RolePolicySnapshot,
  type StoredRolePolicy,
} from '../../shared/role-catalog.js';
import type { FormAction, PersonRow } from '../types.js';
import {
  AdminCheckIcon,
  AdminLockIcon,
  AdminModalDialog,
  AdminPopoverDisclosure,
  AdminSelect,
} from './primitives.js';
import { ActionResultMessage, unavailableFormAction } from './shared.js';

type RoleSortOrder = 'authority-desc' | 'authority-asc' | 'track' | 'headcount';

interface DisplayRoleRow {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly kind: RolePolicyKind;
  readonly locked: boolean;
  readonly capabilities: ReadonlySet<string>;
  readonly members: readonly PersonRow[];
}

export interface RoleMatrixPanelProps {
  readonly catalog: RolePolicyCatalog;
  readonly policySnapshot: RolePolicySnapshot;
  readonly people: readonly PersonRow[];
  readonly canEditPolicy: boolean;
  readonly saveAction?: FormAction;
  readonly stepUpHref?: string;
  readonly onFilterDirectoryByRole?: (roleId: string) => void;
}

function stableCapKey(caps: Iterable<string>): string {
  return [...new Set(caps)].sort().join('|');
}

function defaultRoleCapabilities(catalog: RolePolicyCatalog, roleId: string): readonly string[] {
  return catalog.builtInRoles.find((r) => r.id === roleId)?.defaultCapabilities ?? [];
}

/** Guarded Staged Role Matrix & Custom Role Builder (`auth-kit/admin/ui`, ADR 0031). */
export function RoleMatrixPanel({
  catalog,
  policySnapshot,
  people,
  canEditPolicy,
  saveAction,
  stepUpHref,
  onFilterDirectoryByRole,
}: RoleMatrixPanelProps): ReactNode {
  const modalRef = useRef<HTMLDialogElement | null>(null);
  const reasonId = useId();

  const [draft, setDraft] = useState<StoredRolePolicy>(() =>
    parseStoredRolePolicy(catalog, policySnapshot.policy),
  );
  const [sortOrder, setSortOrder] = useState<RoleSortOrder>('authority-desc');
  const [showLegacyTiers, setShowLegacyTiers] = useState<boolean>(
    Boolean(policySnapshot.policy.showLegacyAdminTiers),
  );
  const [reason, setReason] = useState('');

  // Custom role creation modal state
  const [newLabel, setNewLabel] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [newSummary, setNewSummary] = useState('');
  const [newCaps, setNewCaps] = useState<readonly string[]>(() =>
    catalog.capabilities.filter((c) => !c.locked && c.group === 'tabs').slice(0, 1).map((c) => c.id),
  );
  const [modalError, setModalError] = useState<string | null>(null);

  const [saveResult, runSave, saving] = useActionState(saveAction ?? unavailableFormAction, null);

  const editableCaps = useMemo(
    () => catalog.capabilities.filter((c) => !c.locked && c.group !== 'admin'),
    [catalog.capabilities],
  );

  const membersByRoleId = useMemo(() => {
    const map = new Map<string, PersonRow[]>();
    const builtInIds = new Set(catalog.builtInRoles.map((r) => r.id));
    const assignments = draft.assignmentsBySub ?? {};
    for (const p of people) {
      let primary = p.groups.find((g) => (CORE_GOVERNANCE_ROLES as readonly string[]).includes(g));
      if (!primary) primary = p.groups.find((g) => (LEGACY_ADMIN_ROLES as readonly string[]).includes(g));
      if (!primary && assignments[p.sub]) primary = assignments[p.sub];
      if (!primary) primary = p.groups.find((g) => builtInIds.has(g)) ?? 'member';
      const arr = map.get(primary) ?? [];
      arr.push(p);
      map.set(primary, arr);
    }
    return map;
  }, [catalog.builtInRoles, draft.assignmentsBySub, people]);

  const assignedCustomRoleIds = useMemo(() => {
    const set = new Set<string>();
    for (const roleId of Object.values(draft.assignmentsBySub ?? {})) {
      if (roleId) set.add(roleId);
    }
    return set;
  }, [draft.assignmentsBySub]);

  const validation = useMemo(
    () => validateRolePolicyDraft(catalog, draft, { assignedCustomRoleIds }),
    [assignedCustomRoleIds, catalog, draft],
  );

  const dirtyCount = useMemo(() => {
    const base = parseStoredRolePolicy(catalog, policySnapshot.policy);
    let count = 0;
    const roleIds = new Set([...Object.keys(base.overrides), ...Object.keys(draft.overrides)]);
    for (const id of roleIds) {
      const a = stableCapKey(base.overrides[id] ?? defaultRoleCapabilities(catalog, id));
      const b = stableCapKey(draft.overrides[id] ?? defaultRoleCapabilities(catalog, id));
      if (a !== b) count++;
    }
    const baseCustom = new Map(base.customRoles.map((r) => [r.id, r]));
    const draftCustom = new Map(draft.customRoles.map((r) => [r.id, r]));
    for (const [id, r] of draftCustom) {
      const prev = baseCustom.get(id);
      if (!prev || prev.label !== r.label || prev.summary !== r.summary || stableCapKey(prev.capabilities) !== stableCapKey(r.capabilities)) {
        count++;
      }
    }
    for (const id of baseCustom.keys()) {
      if (!draftCustom.has(id)) count++;
    }
    return count;
  }, [catalog, draft, policySnapshot.policy]);

  const displayRows = useMemo<DisplayRoleRow[]>(() => {
    const builtIns: DisplayRoleRow[] = catalog.builtInRoles
      .filter((r) => showLegacyTiers || r.kind !== 'legacy')
      .map((r) => ({
        id: r.id,
        label: r.label,
        summary: r.summary,
        kind: r.kind,
        locked: r.locked,
        capabilities: resolveEffectiveRoleCapabilities(catalog, draft, [r.id]),
        members: membersByRoleId.get(r.id) ?? [],
      }));

    const customs: DisplayRoleRow[] = draft.customRoles.map((r) => ({
      id: r.id,
      label: r.label,
      summary: r.summary || 'Custom site-specific operational role.',
      kind: 'custom' as const,
      locked: false,
      capabilities: resolveEffectiveRoleCapabilities(catalog, draft, [r.id]),
      members: membersByRoleId.get(r.id) ?? [],
    }));

    const combined = [...builtIns, ...customs];
    combined.sort((a, b) => {
      if (sortOrder === 'headcount') {
        return b.members.length - a.members.length || a.label.localeCompare(b.label);
      }
      if (sortOrder === 'track') {
        const order: Record<RolePolicyKind, number> = { governance: 0, app: 1, baseline: 2, custom: 3, legacy: 4 };
        return order[a.kind] - order[b.kind] || a.label.localeCompare(b.label);
      }
      const wa = roleSortWeight(a.kind, a.id);
      const wb = roleSortWeight(b.kind, b.id);
      if (sortOrder === 'authority-asc') return wa - wb || a.label.localeCompare(b.label);
      return wb - wa || a.label.localeCompare(b.label);
    });
    return combined;
  }, [catalog, draft, membersByRoleId, showLegacyTiers, sortOrder]);

  function toggleBuiltInCap(roleId: string, capId: string) {
    const roleDef = catalog.builtInRoles.find((r) => r.id === roleId);
    if (!roleDef || roleDef.locked) return;
    const current = new Set(draft.overrides[roleId] ?? roleDef.defaultCapabilities);
    if (current.has(capId)) current.delete(capId);
    else current.add(capId);
    setDraft((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        [roleId]: [...current].sort(),
      },
    }));
  }

  function toggleCustomCap(roleId: string, capId: string) {
    setDraft((prev) => ({
      ...prev,
      customRoles: prev.customRoles.map((role) => {
        if (role.id !== roleId) return role;
        const set = new Set(role.capabilities);
        if (set.has(capId)) set.delete(capId);
        else set.add(capId);
        return { ...role, capabilities: [...set].sort() };
      }),
    }));
  }

  function deleteCustomRole(roleId: string) {
    if (assignedCustomRoleIds.has(roleId)) return;
    setDraft((prev) => ({
      ...prev,
      customRoles: prev.customRoles.filter((r) => r.id !== roleId),
    }));
  }

  function openNewRoleModal() {
    setNewLabel('');
    setNewSlug('');
    setSlugEdited(false);
    setNewSummary('');
    setNewCaps(catalog.capabilities.filter((c) => !c.locked && c.group === 'tabs').slice(0, 1).map((c) => c.id));
    setModalError(null);
    modalRef.current?.showModal();
  }

  function handleAddCustomRole(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const label = newLabel.trim();
    const slug = (slugEdited ? newSlug : slugifyRoleLabel(label)).trim();
    const candidate: CustomRoleDefinition = {
      id: slug,
      label,
      summary: newSummary.trim() || `Custom role (${label}).`,
      capabilities: [...newCaps].sort(),
      createdAt: new Date().toISOString(),
    };
    const nextDraft: StoredRolePolicy = {
      ...draft,
      customRoles: [...draft.customRoles, candidate],
    };
    const check = validateRolePolicyDraft(catalog, nextDraft, { assignedCustomRoleIds });
    if (!check.ok) {
      setModalError(check.errors[0] ?? 'Check custom role settings.');
      return;
    }
    setDraft(nextDraft);
    modalRef.current?.close();
  }

  const groupedCaps = useMemo(() => {
    const tabs = catalog.capabilities.filter((c) => c.group === 'tabs');
    const actions = catalog.capabilities.filter((c) => c.group === 'actions');
    const admin = catalog.capabilities.filter((c) => c.group === 'admin');
    return { tabs, actions, admin };
  }, [catalog.capabilities]);

  const allCapsInOrder: readonly RoleCapabilityDef[] = useMemo(
    () => [...groupedCaps.tabs, ...groupedCaps.actions, ...groupedCaps.admin],
    [groupedCaps],
  );

  return (
    <div className="ak-ad-stack">
      <div className="ak-ad-toolbar">
        <div className="ak-ad-toolbar-group">
          <AdminSelect
            prefix="Sort"
            ariaLabel="Sort role matrix rows"
            value={sortOrder}
            onChange={(v) => setSortOrder(v)}
            options={[
              { value: 'authority-desc', label: 'Authority (High → Low)' },
              { value: 'authority-asc', label: 'Authority (Low → High)' },
              { value: 'track', label: 'Role track' },
              { value: 'headcount', label: 'Active headcount' },
            ]}
          />
          {catalog.builtInRoles.some((r) => r.kind === 'legacy') ? (
            <label className="ak-ad-inline-check">
              <input
                type="checkbox"
                checked={showLegacyTiers}
                onChange={(e) => setShowLegacyTiers(e.target.checked)}
              />
              <span>Show legacy admin tiers</span>
            </label>
          ) : null}
        </div>

        <div className="ak-ad-toolbar-group">
          {canEditPolicy ? (
            <button
              type="button"
              className="ak-ad-btn-secondary"
              disabled={draft.customRoles.length >= MAX_CUSTOM_ROLES}
              onClick={openNewRoleModal}
            >
              + New custom role
            </button>
          ) : (
            <span className="ak-ad-muted-note">Read-only view (only Owner or Admin can edit role policy)</span>
          )}
        </div>
      </div>

      {canEditPolicy && saveAction && (dirtyCount > 0 || !validation.ok) ? (
        <form action={runSave} className="ak-ad-staged-bar">
          <input type="hidden" name="policyJson" value={JSON.stringify(draft)} />
          <input type="hidden" name="expectedVersion" value={String(policySnapshot.version)} />
          <div className="ak-ad-staged-head">
            <div>
              <strong>
                {dirtyCount} staged role {dirtyCount === 1 ? 'change' : 'changes'}
              </strong>
              <span className="ak-ad-muted-note">
                Governance roles and administration permissions stay code-locked.
              </span>
            </div>
            <div className="ak-ad-staged-actions">
              <button
                type="button"
                className="ak-ad-btn-ghost"
                disabled={saving}
                onClick={() => {
                  setDraft(parseStoredRolePolicy(catalog, policySnapshot.policy));
                  setReason('');
                }}
              >
                Discard
              </button>
            </div>
          </div>

          {!validation.ok ? (
            <p className="ak-ad-inline-err" role="alert">
              {validation.errors[0]}
            </p>
          ) : null}

          <div className="ak-ad-staged-save-row">
            <label htmlFor={reasonId} className="ak-ad-staged-reason">
              <span>Audit reason</span>
              <input
                id={reasonId}
                name="reason"
                type="text"
                required
                minLength={3}
                maxLength={500}
                value={reason}
                placeholder="Explain this policy update for the audit log…"
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="ak-ad-btn-primary"
              disabled={saving || !validation.ok || reason.trim().length < 3}
            >
              {saving ? 'Saving…' : 'Save role policy'}
            </button>
          </div>
          <ActionResultMessage result={saveResult} {...(stepUpHref !== undefined && { stepUpHref })} />
        </form>
      ) : saveResult ? (
        <ActionResultMessage result={saveResult} {...(stepUpHref !== undefined && { stepUpHref })} />
      ) : null}

      <div className="ak-ad-table-wrap">
        <table className="ak-ad-matrix-table">
          <thead>
            <tr>
              <th scope="col" className="ak-ad-matrix-role-col">Role &amp; track</th>
              <th scope="col" className="ak-ad-matrix-count-col">Accounts</th>
              {allCapsInOrder.map((cap) => (
                <th key={cap.id} scope="col" className="ak-ad-matrix-cap-col">
                  <AdminPopoverDisclosure
                    ariaLabel={`Details for ${cap.label}`}
                    triggerClassName="ak-ad-matrix-col-trigger"
                    trigger={
                      <span className="ak-ad-matrix-col-head">
                        <span>{cap.label}</span>
                        {cap.locked ? <AdminLockIcon size={11} /> : null}
                      </span>
                    }
                  >
                    {() => (
                      <div className="ak-ad-cap-popover">
                        <strong>{cap.label}</strong>
                        <p>{cap.plainDescription}</p>
                        <code>{cap.technicalNote}</code>
                      </div>
                    )}
                  </AdminPopoverDisclosure>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row) => (
              <tr key={row.id} data-locked={row.locked ? 'true' : undefined}>
                <th scope="row" className="ak-ad-matrix-role-cell">
                  <div className="ak-ad-matrix-role-top">
                    <span className="ak-ad-role-cell-label">{row.label}</span>
                    <span className="ak-ad-track-chip" data-kind={row.kind}>
                      {row.locked ? <AdminLockIcon size={10} /> : null}
                      <span>{roleKindTrackLabel(row.kind)}</span>
                    </span>
                    {canEditPolicy && row.kind === 'custom' && row.members.length === 0 ? (
                      <button
                        type="button"
                        className="ak-ad-link-danger"
                        onClick={() => deleteCustomRole(row.id)}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                  <div className="ak-ad-cell-sub">{row.summary}</div>
                </th>

                <td className="ak-ad-matrix-count-col">
                  {row.members.length > 0 ? (
                    <AdminPopoverDisclosure
                      ariaLabel={`${row.members.length} accounts in ${row.label}`}
                      triggerClassName="ak-ad-count-pill"
                      trigger={<span>{row.members.length}</span>}
                    >
                      {(close) => (
                        <div className="ak-ad-roster-popover">
                          <div className="ak-ad-roster-head">
                            <strong>{row.label}</strong>
                            {onFilterDirectoryByRole ? (
                              <button
                                type="button"
                                className="ak-ad-link-btn"
                                onClick={() => {
                                  close();
                                  onFilterDirectoryByRole(row.id);
                                }}
                              >
                                Filter Directory
                              </button>
                            ) : null}
                          </div>
                          <ul className="ak-ad-roster-list">
                            {row.members.slice(0, 12).map((m) => (
                              <li key={m.sub}>
                                <span>{m.name || m.email}</span>
                                <small>{m.email}</small>
                              </li>
                            ))}
                            {row.members.length > 12 ? (
                              <li className="ak-ad-muted-note">+{row.members.length - 12} more in Directory</li>
                            ) : null}
                          </ul>
                        </div>
                      )}
                    </AdminPopoverDisclosure>
                  ) : (
                    <span className="ak-ad-quiet-dash">0</span>
                  )}
                </td>

                {allCapsInOrder.map((cap) => {
                  const granted = row.capabilities.has(cap.id);
                  const isLockedCell = row.locked || cap.locked || !canEditPolicy || !saveAction;
                  return (
                    <td key={cap.id} className="ak-ad-matrix-cell" data-granted={granted ? 'true' : undefined}>
                      {isLockedCell ? (
                        <span
                          className={granted ? 'ak-ad-cell-mark-on' : 'ak-ad-cell-mark-off'}
                          aria-label={granted ? 'Granted (locked)' : 'Not granted (locked)'}
                        >
                          {granted ? <AdminCheckIcon size={13} /> : '—'}
                        </span>
                      ) : (
                        <input
                          type="checkbox"
                          className="ak-ad-matrix-check"
                          aria-label={`${row.label}: ${cap.label}`}
                          checked={granted}
                          onChange={() =>
                            row.kind === 'custom' ? toggleCustomCap(row.id, cap.id) : toggleBuiltInCap(row.id, cap.id)
                          }
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AdminModalDialog
        dialogRef={modalRef}
        title="New custom operational role"
        kicker="Guarded Role Builder"
        maxWidthPx={560}
        onDismiss={() => setModalError(null)}
      >
        <form onSubmit={handleAddCustomRole} className="ak-ad-modal-form">
          <label className="ak-ad-field">
            <span>Display name</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={48}
              value={newLabel}
              placeholder="e.g. Budget Reviewer"
              onChange={(e) => {
                setNewLabel(e.target.value);
                if (!slugEdited) setNewSlug(slugifyRoleLabel(e.target.value));
              }}
            />
          </label>

          <label className="ak-ad-field">
            <span>Role ID (slug)</span>
            <input
              type="text"
              required
              pattern="^[a-z][a-z0-9-]{1,31}$"
              value={slugEdited ? newSlug : slugifyRoleLabel(newLabel)}
              onChange={(e) => {
                setSlugEdited(true);
                setNewSlug(e.target.value.toLowerCase());
              }}
            />
          </label>

          <label className="ak-ad-field">
            <span>Short summary</span>
            <input
              type="text"
              maxLength={160}
              value={newSummary}
              placeholder="What this operational role is intended for…"
              onChange={(e) => setNewSummary(e.target.value)}
            />
          </label>

          <fieldset className="ak-ad-cap-fieldset">
            <legend>Allowed operational capabilities (Admin powers remain locked)</legend>
            <div className="ak-ad-cap-checks">
              {editableCaps.map((cap) => {
                const checked = newCaps.includes(cap.id);
                return (
                  <label key={cap.id} className="ak-ad-cap-choice">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setNewCaps((prev) =>
                          prev.includes(cap.id) ? prev.filter((id) => id !== cap.id) : [...prev, cap.id],
                        )
                      }
                    />
                    <span>
                      <strong>{cap.label}</strong>
                      <small>{cap.plainDescription}</small>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {modalError ? (
            <p className="ak-ad-inline-err" role="alert">
              {modalError}
            </p>
          ) : null}

          <div className="ak-ad-modal-actions">
            <button type="button" className="ak-ad-btn-ghost" onClick={() => modalRef.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="ak-ad-btn-primary">
              Stage custom role
            </button>
          </div>
        </form>
      </AdminModalDialog>
    </div>
  );
}
