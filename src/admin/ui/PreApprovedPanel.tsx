'use client';

import { type ReactNode, useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { PersonAvatar } from '../../client/Avatar.js';
import type { EligiblePersonRecord } from '../../shared/pre-approved.js';
import { displayRoleLabel, type CustomRoleDefinition, type RolePolicyCatalog } from '../../shared/role-catalog.js';
import { type FormAction, INVITE_MANY_MAX, type InviteManyResult, PEOPLE_FORM_FIELDS as F } from '../types.js';
import { ActionResultMessage, formatDateTimeDisplay, unavailableFormAction } from './shared.js';

export interface PreApprovedPanelProps {
  readonly people: readonly EligiblePersonRecord[];
  readonly roleCatalog: RolePolicyCatalog;
  readonly customRoles?: readonly CustomRoleDefinition[];
  readonly canManage: boolean;
  readonly inviteEligibleAction?: FormAction;
  readonly removeEligibleAction?: FormAction;
  readonly onOpenPreApprove?: () => void;
}

export function PreApprovedPanel({
  people,
  roleCatalog,
  customRoles,
  canManage,
  inviteEligibleAction,
  removeEligibleAction,
  onOpenPreApprove,
}: PreApprovedPanelProps): ReactNode {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [inviteRes, runInvite, inviting] = useActionState(inviteEligibleAction ?? unavailableFormAction, null);
  const [removeRes, runRemove, removing] = useActionState(removeEligibleAction ?? unavailableFormAction, null);
  const handledInviteRef = useRef<InviteManyResult | null>(null);

  // Prune any emails that were just invited/removed or no longer exist in `people`.
  useEffect(() => {
    const present = new Set(people.map((p) => p.email));
    setSelected((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const e of prev) {
        if (present.has(e)) next.add(e);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [people]);

  useEffect(() => {
    if (!inviteRes || inviteRes === handledInviteRef.current) return;
    handledInviteRef.current = inviteRes;
    const many = inviteRes as InviteManyResult;
    if (!many.ok) return;
    const clear = new Set((many.invited ?? []).map((e) => e.toLowerCase()));
    for (const s of many.skipped ?? []) {
      if (s.status === 'exists' || s.status === 'not-logged') clear.add(s.email.toLowerCase());
    }
    if (clear.size > 0) {
      setSelected((prev) => {
        const next = new Set(prev);
        for (const e of clear) next.delete(e);
        return next;
      });
    }
  }, [inviteRes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return people;
    return people.filter((p) => {
      const fullName = [p.firstName, p.lastName].filter(Boolean).join(' ').toLowerCase();
      return p.email.includes(q) || fullName.includes(q) || p.role.toLowerCase().includes(q);
    });
  }, [people, search]);

  const filteredEmails = useMemo(() => filtered.map((p) => p.email), [filtered]);
  const allFilteredSelected =
    filteredEmails.length > 0 && filteredEmails.every((email) => selected.has(email));

  const toggleOne = (email: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const toggleAllFiltered = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const e of filteredEmails) next.delete(e);
      } else {
        for (const e of filteredEmails) next.add(e);
      }
      return next;
    });
  };

  const selectedList = useMemo(() => [...selected], [selected]);
  const selectedJson = useMemo(() => JSON.stringify(selectedList), [selectedList]);
  const busy = inviting || removing;

  return (
    <div className="ak-ad-stack">
      <div className="ak-ad-toolbar">
        <div className="ak-ad-toolbar-group">
          <input
            type="search"
            className="ak-ad-search"
            placeholder="Search pre-approved name or email…"
            aria-label="Search pre-approved people"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search.trim() ? (
            <button type="button" className="ak-ad-btn-ghost" onClick={() => setSearch('')}>
              Clear search
            </button>
          ) : null}
        </div>
        <div className="ak-ad-row-btns">
          <span className="ak-ad-muted-note">
            {people.length} pre-approved · sign in anytime with a code, or send invites in batch
          </span>
          {canManage && onOpenPreApprove ? (
            <button type="button" className="ak-ad-btn-primary" onClick={onOpenPreApprove}>
              + Pre-approve people
            </button>
          ) : null}
        </div>
      </div>

      {canManage && selectedList.length > 0 ? (
        <div className="ak-ad-selection-bar" role="region" aria-label="Selected pre-approved actions">
          <span className="ak-ad-bulk-summary">
            {selectedList.length} selected
            {selectedList.length > INVITE_MANY_MAX ? ` (invite batches are capped at ${INVITE_MANY_MAX})` : ''}
          </span>
          <div className="ak-ad-row-btns">
            {inviteEligibleAction ? (
              <form action={runInvite}>
                <input type="hidden" name={F.emails} value={selectedJson} />
                <button
                  type="submit"
                  className="ak-ad-btn-primary"
                  disabled={busy || selectedList.length > INVITE_MANY_MAX}
                >
                  {inviting
                    ? 'Sending…'
                    : `Send invite ${selectedList.length === 1 ? 'email' : 'emails'} (${selectedList.length})`}
                </button>
              </form>
            ) : null}
            {removeEligibleAction ? (
              <form action={runRemove}>
                <input type="hidden" name={F.emails} value={selectedJson} />
                <button type="submit" className="ak-ad-btn-secondary" disabled={busy}>
                  {removing ? 'Removing…' : 'Remove selected'}
                </button>
              </form>
            ) : null}
            <button
              type="button"
              className="ak-ad-btn-ghost"
              disabled={busy}
              onClick={() => setSelected(new Set())}
            >
              Clear selection
            </button>
          </div>
        </div>
      ) : null}

      <ActionResultMessage result={inviteRes} />
      <ActionResultMessage result={removeRes} />

      <div className="ak-ad-table-wrap">
        <table className="ak-ad-table">
          <thead>
            <tr>
              {canManage ? (
                <th scope="col" className="ak-ad-check-col">
                  <input
                    type="checkbox"
                    aria-label="Select all visible pre-approved people"
                    checked={allFilteredSelected}
                    disabled={filtered.length === 0}
                    onChange={toggleAllFiltered}
                  />
                </th>
              ) : null}
              <th scope="col">Person</th>
              <th scope="col">Role</th>
              <th scope="col">Pre-approved</th>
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
                <td colSpan={canManage ? 5 : 3} className="ak-ad-empty-cell">
                  {people.length === 0
                    ? 'No pre-approved people waiting. Pre-approve people without emailing them yet so they can sign in anytime or receive invites later.'
                    : 'No pre-approved people match your search.'}
                </td>
              </tr>
            ) : (
              filtered.map((person) => {
                const fullName = [person.firstName, person.lastName].filter(Boolean).join(' ');
                const displayName = fullName || person.email;
                const isSelected = selected.has(person.email);
                const oneJson = JSON.stringify([person.email]);

                return (
                  <tr key={person.email} data-selected={isSelected ? 'true' : undefined}>
                    {canManage ? (
                      <td className="ak-ad-check-col">
                        <input
                          type="checkbox"
                          aria-label={`Select ${person.email}`}
                          checked={isSelected}
                          onChange={() => toggleOne(person.email)}
                        />
                      </td>
                    ) : null}
                    <td>
                      <div className="ak-ad-person-cell">
                        <PersonAvatar nameOrEmail={displayName} sizePx={30} />
                        <div>
                          <div className="ak-ad-person-name">
                            <span>{displayName}</span>
                          </div>
                          {fullName ? <div className="ak-ad-cell-sub">{person.email}</div> : null}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="ak-ad-role-cell-label">
                        {displayRoleLabel(person.role, roleCatalog, customRoles)}
                      </span>
                    </td>
                    <td className="ak-ad-num-cell">
                      {person.addedAt ? formatDateTimeDisplay(person.addedAt) : <span className="ak-ad-quiet-dash">—</span>}
                    </td>
                    {canManage ? (
                      <td className="ak-ad-action-cell">
                        <div className="ak-ad-row-btns">
                          {inviteEligibleAction ? (
                            <form action={runInvite}>
                              <input type="hidden" name={F.emails} value={oneJson} />
                              <button type="submit" className="ak-ad-inspect-btn" disabled={busy}>
                                Send invite
                              </button>
                            </form>
                          ) : null}
                          {removeEligibleAction ? (
                            <form action={runRemove}>
                              <input type="hidden" name={F.emails} value={oneJson} />
                              <button type="submit" className="ak-ad-link-danger" disabled={busy}>
                                Remove
                              </button>
                            </form>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
