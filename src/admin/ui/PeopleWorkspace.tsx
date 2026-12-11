'use client';

import type { ReactNode } from 'react';
import { useActionState, useEffect, useId, useMemo, useRef, useState } from 'react';
import { PersonAvatar } from '../../client/Avatar.js';
import type { RequestableRoleOption, RoleUpgradeRequest } from '../../shared/admin-types.js';
import { ADMIN_ROLE_RANK, OWNER_GROUP } from '../../shared/policy.js';
import type { EligiblePersonRecord } from '../../shared/pre-approved.js';
import {
  CORE_GOVERNANCE_ROLES,
  LEGACY_ADMIN_ROLES,
  STARTER_ROLE_CATALOG,
  displayRoleLabel,
  type RolePolicyCatalog,
  type RolePolicySnapshot,
} from '../../shared/role-catalog.js';
import { normalizeSignIn, type SignInSettings } from '../../shared/sign-in-mode.js';
import { lostPasskeyGuidance, ownerCountWarning, peopleActionDetails, roleLabel, SUPERADMIN_GRANT_NOTE, TRANSFER_OWNERSHIP_NOTE } from '../copy.js';
import type { DirectoryProfileMap, UsageLedgerSnapshot } from '../directory-store.js';
import {
  MEMBER_ROLE,
  grantableRoles,
  roleRank,
  type InviteMode,
} from '../guardrails.js';
import { predictNameFromEmail, splitFullName } from '../invite-list.js';
import {
  PEOPLE_FORM_FIELDS as F,
  INVITE_MANY_MAX,
  type AccessRequestList,
  type FormAction,
  type PeopleList,
  type PersonRow,
} from '../types.js';
import { BulkInviteEditor } from './BulkInviteEditor.js';
import { EditRequestsPanel } from './EditRequestsPanel.js';
import { PendingRequestsTable } from './PendingRequestsPanel.js';
import { PreApprovedPanel } from './PreApprovedPanel.js';
import {
  AdminCloseIcon,
  AdminModalDialog,
  AdminSegmentedControl,
  AdminSelect,
  AdminTabs,
  AdminUntilFoundPanel,
} from './primitives.js';
import { RoleMatrixPanel } from './RoleMatrixPanel.js';
import {
  ActionResultMessage,
  ReasonField,
  allowedPeopleActions,
  describePersonStatus,
  formatDateTimeDisplay,
  unavailableFormAction,
  type Viewer,
} from './shared.js';

export interface PeopleWorkspaceActions {
  readonly invite?: FormAction;
  readonly inviteMany?: FormAction;
  readonly preApproveMany?: FormAction;
  readonly inviteEligible?: FormAction;
  readonly removeEligible?: FormAction;
  readonly resend?: FormAction;
  readonly changeRole?: FormAction;
  readonly transferOwnership?: FormAction;
  readonly disable?: FormAction;
  readonly enable?: FormAction;
  readonly signOutEverywhere?: FormAction;
  readonly deleteUser?: FormAction;
  readonly approveRequest?: FormAction;
  readonly declineRequest?: FormAction;
  readonly declineRequests?: FormAction;
  readonly saveProfile?: FormAction;
  readonly saveRolePolicy?: FormAction;
  readonly assignCustomRole?: FormAction;
  readonly approveRoleUpgrade?: FormAction;
  readonly declineRoleUpgrade?: FormAction;
}

export interface PeopleWorkspaceExtraTab {
  readonly id: string;
  readonly label: string;
  readonly badge?: number | string;
  readonly content: ReactNode;
}

export interface PeopleWorkspaceProps {
  readonly viewer: Viewer;
  readonly people: PeopleList;
  readonly eligiblePeople?: readonly EligiblePersonRecord[];
  readonly accessRequests: AccessRequestList;
  readonly actions: PeopleWorkspaceActions;
  readonly profiles?: DirectoryProfileMap;
  /** Internal endpoint prefix serving split avatars, e.g. `/api/account/avatar` (`?h=<hash>`). */
  readonly avatarBasePath?: string;
  readonly usage?: UsageLedgerSnapshot;
  readonly roleCatalog?: RolePolicyCatalog;
  readonly rolePolicy?: RolePolicySnapshot;
  readonly roleUpgradeRequests?: readonly RoleUpgradeRequest[];
  readonly grantableUpgradeRoles?: readonly RequestableRoleOption[];
  readonly appRoles?: readonly string[];
  readonly inviteDomains?: readonly string[];
  readonly notifyOnDecline?: boolean;
  readonly emailCodes?: boolean;
  readonly signIn?: SignInSettings;
  readonly stepUpHref?: string;
  readonly initialTab?: string;
  readonly extraTabs?: readonly PeopleWorkspaceExtraTab[];
  readonly renderMemberExtra?: (person: PersonRow) => ReactNode;
}

type StatusFilter = 'all' | 'active' | 'invited' | 'disabled';

type DrawerState =
  | { readonly kind: 'closed' }
  | { readonly kind: 'person'; readonly person: PersonRow }
  | { readonly kind: 'invite-one'; readonly defaultDelivery?: 'send-invite' | 'pre-approve' }
  | { readonly kind: 'invite-many'; readonly defaultDelivery?: 'send-invite' | 'pre-approve' };

const PAGE_SIZE = 25;

function primaryGroupRole(person: PersonRow, appRoles: readonly string[]): string {
  if (person.adminRole) return person.adminRole;
  const appMatch = person.groups.find((g) => appRoles.includes(g));
  return appMatch ?? MEMBER_ROLE;
}

function buildAvatarUrl(basePath: string | undefined, hash: string | undefined, updatedAt?: string): string | null {
  if (!basePath || !hash) return null;
  const sep = basePath.includes('?') ? '&' : '?';
  return `${basePath}${sep}h=${encodeURIComponent(hash)}${updatedAt ? `&v=${encodeURIComponent(updatedAt)}` : ''}`;
}

function resolveDisplayPerson(person: PersonRow, profiles: DirectoryProfileMap | undefined): {
  readonly displayName: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly title: string;
  readonly avatarHash?: string;
  readonly avatarUpdatedAt?: string;
} {
  const entry = profiles?.[person.sub];
  const hasProfileName = Boolean(entry?.firstName || entry?.lastName);
  const cognitoSplit = !hasProfileName && person.name ? splitFullName(person.name) : { firstName: '', lastName: '' };
  const firstName = entry?.firstName || cognitoSplit.firstName;
  const lastName = entry?.lastName || cognitoSplit.lastName;
  const title = entry?.title ?? '';
  const full = [firstName, lastName].filter(Boolean).join(' ');
  const displayName = full || person.name || person.email;
  return {
    displayName,
    firstName,
    lastName,
    title,
    ...(entry?.avatarHash !== undefined && { avatarHash: entry.avatarHash }),
    ...(entry?.avatarUpdatedAt !== undefined && { avatarUpdatedAt: entry.avatarUpdatedAt }),
  };
}

function MemberInspectorDrawer({
  person,
  viewer,
  ownerCount,
  inviteMode,
  emailCodes,
  appRoles,
  roleCatalog,
  rolePolicy,
  profiles,
  avatarBasePath,
  actions,
  stepUpHref,
  renderMemberExtra,
  onClose,
}: {
  readonly person: PersonRow;
  readonly viewer: Viewer;
  readonly ownerCount: number;
  readonly inviteMode: InviteMode;
  readonly emailCodes: boolean;
  readonly appRoles: readonly string[];
  readonly roleCatalog: RolePolicyCatalog;
  readonly rolePolicy?: RolePolicySnapshot;
  readonly profiles?: DirectoryProfileMap;
  readonly avatarBasePath?: string;
  readonly actions: PeopleWorkspaceActions;
  readonly stepUpHref?: string;
  readonly renderMemberExtra?: (person: PersonRow) => ReactNode;
  readonly onClose: () => void;
}): ReactNode {
  const stepUp = stepUpHref !== undefined ? { stepUpHref } : {};

  const info = resolveDisplayPerson(person, profiles);
  const avatarUrl = buildAvatarUrl(avatarBasePath, info.avatarHash, info.avatarUpdatedAt);
  const status = describePersonStatus(person);
  const allowed = allowedPeopleActions(viewer, person, ownerCount, appRoles);
  const currentGroupRole = primaryGroupRole(person, appRoles);
  const assignedCustomId = rolePolicy?.policy.assignmentsBySub?.[person.sub] ?? '';
  const isGovernanceTarget = person.groups.some((g) => (CORE_GOVERNANCE_ROLES as readonly string[]).includes(g));
  const canManage = (viewer.capabilities?.includes('people.manage') ?? viewer.groups.some((g) => g === 'owner' || g === 'superadmin' || g === 'admin-content-people'));

  const [firstName, setFirstName] = useState(info.firstName);
  const [lastName, setLastName] = useState(info.lastName);
  const [title, setTitle] = useState(info.title);

  const roleChoices = useMemo(() => {
    const standard = grantableRoles(viewer.groups);
    const ordered = [
      ...standard,
      ...appRoles.filter((r) => !(standard as readonly string[]).includes(r)),
      MEMBER_ROLE,
    ];
    return [...new Set(ordered)].map((r) => ({
      value: r,
      label: displayRoleLabel(r, roleCatalog, rolePolicy?.policy.customRoles),
    }));
  }, [appRoles, roleCatalog, rolePolicy?.policy.customRoles, viewer.groups]);

  const [selectedRole, setSelectedRole] = useState<string>(
    roleChoices.find((o) => o.value !== currentGroupRole)?.value ?? currentGroupRole,
  );
  const [selectedCustomRole, setSelectedCustomRole] = useState<string>(assignedCustomId);
  const [customReason, setCustomReason] = useState('');
  const [profileRes, runProfile, savingProfile] = useActionState(actions.saveProfile ?? unavailableFormAction, null);
  const [roleRes, runRole, changingRole] = useActionState(actions.changeRole ?? unavailableFormAction, null);
  const [customRoleRes, runCustomRole, changingCustom] = useActionState(actions.assignCustomRole ?? unavailableFormAction, null);
  const [resendRes, runResend, resending] = useActionState(actions.resend ?? unavailableFormAction, null);
  const [signOutRes, runSignOut, signingOut] = useActionState(actions.signOutEverywhere ?? unavailableFormAction, null);
  const [disableRes, runDisable, disabling] = useActionState(actions.disable ?? unavailableFormAction, null);
  const [enableRes, runEnable, enabling] = useActionState(actions.enable ?? unavailableFormAction, null);
  const [deleteRes, runDelete, deleting] = useActionState(actions.deleteUser ?? unavailableFormAction, null);
  const [transferRes, runTransfer, transferring] = useActionState(actions.transferOwnership ?? unavailableFormAction, null);

  const transferDialogRef = useRef<HTMLDialogElement | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement | null>(null);

  const viewerIsOwner = viewer.groups.includes(OWNER_GROUP);
  const canTransfer = viewerIsOwner && allowed.includes('transferOwnership') && actions.transferOwnership;
  const details = peopleActionDetails(inviteMode);
  const passkeyGuide = lostPasskeyGuidance({ emailCodes });
  const customRoleOptions = rolePolicy?.policy.customRoles ?? [];

  return (
    <aside className="ak-ad-side-panel" aria-label="Account details">
      <div className="ak-ad-panel-stack">
        <div className="ak-ad-panel-head">
          <div className="ak-ad-drawer-person">
            <PersonAvatar nameOrEmail={info.displayName} avatarUrl={avatarUrl} sizePx={38} />
            <div>
              <h3 className="ak-ad-panel-title">{info.displayName}</h3>
              <p className="ak-ad-cell-sub">{person.email}</p>
            </div>
          </div>
          <button type="button" className="ak-ad-icon-btn" aria-label="Close panel" onClick={onClose}>
            <AdminCloseIcon />
          </button>
        </div>

        <dl className="ak-ad-kv">
          <dt>Status</dt>
          <dd>
            <span className="ak-ad-status-word" data-tone={status.tone}>
              {status.label}
            </span>
          </dd>
          <dt>Cognito role</dt>
          <dd>{displayRoleLabel(currentGroupRole, roleCatalog, customRoleOptions)}</dd>
          {assignedCustomId ? (
            <>
              <dt>Custom role</dt>
              <dd>{displayRoleLabel(assignedCustomId, roleCatalog, customRoleOptions)}</dd>
            </>
          ) : null}
          <dt>Invited / created</dt>
          <dd>{formatDateTimeDisplay(person.createdAt)}</dd>
          {person.lastSignInAt ? (
            <>
              <dt>Last active</dt>
              <dd>{formatDateTimeDisplay(person.lastSignInAt)}</dd>
            </>
          ) : null}
        </dl>

        {renderMemberExtra ? renderMemberExtra(person) : null}

        {canManage && actions.saveProfile ? (
          <form action={runProfile} className="ak-ad-drawer-section">
            <h4>Directory profile</h4>
            <input type="hidden" name="sub" value={person.sub} />
            <input type="hidden" name="email" value={person.email} />
            <div className="ak-ad-two-col">
              <label className="ak-ad-field">
                <span>First name</span>
                <input type="text" name="firstName" maxLength={80} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </label>
              <label className="ak-ad-field">
                <span>Last name</span>
                <input type="text" name="lastName" maxLength={80} value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </label>
            </div>
            <label className="ak-ad-field">
              <span>Title or team</span>
              <input type="text" name="title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <button type="submit" className="ak-ad-btn-secondary" disabled={savingProfile}>
              {savingProfile ? 'Saving…' : 'Save directory metadata'}
            </button>
            <ActionResultMessage result={profileRes} {...stepUp} />
          </form>
        ) : null}

        {allowed.includes('changeRole') && actions.changeRole ? (
          <form action={runRole} className="ak-ad-drawer-section">
            <h4>Site / group role</h4>
            <input type="hidden" name={F.sub} value={person.sub} />
            <input type="hidden" name={F.fromRole} value={currentGroupRole} />
            <div className="ak-ad-field">
              <span>New role</span>
              <AdminSelect
                name={F.toRole}
                fullWidth
                size="md"
                value={selectedRole}
                onChange={setSelectedRole}
                options={roleChoices}
              />
            </div>
            {selectedRole === 'superadmin' ? <p className="ak-ad-inline-warn">{SUPERADMIN_GRANT_NOTE}</p> : null}
            <ReasonField required label="Reason (goes in the audit log)" />
            <button type="submit" className="ak-ad-btn-primary" disabled={changingRole}>
              {changingRole ? 'Updating…' : `Change role to ${displayRoleLabel(selectedRole, roleCatalog, customRoleOptions)}`}
            </button>
            <ActionResultMessage result={roleRes} {...stepUp} />
          </form>
        ) : null}

        {canManage && actions.assignCustomRole && customRoleOptions.length > 0 && !isGovernanceTarget && person.sub !== viewer.sub ? (
          <form action={runCustomRole} className="ak-ad-drawer-section">
            <h4>Custom operational role</h4>
            <input type="hidden" name="sub" value={person.sub} />
            <input type="hidden" name="email" value={person.email} />
            <AdminSelect
              name="customRoleId"
              fullWidth
              size="md"
              value={selectedCustomRole}
              onChange={setSelectedCustomRole}
              options={[
                { value: '', label: 'None (use group baseline)' },
                ...customRoleOptions.map((r) => ({ value: r.id, label: r.label, description: r.summary })),
              ]}
            />
            <label className="ak-ad-field">
              <span>Reason (optional)</span>
              <input type="text" name="reason" maxLength={300} value={customReason} onChange={(e) => setCustomReason(e.target.value)} />
            </label>
            <button type="submit" className="ak-ad-btn-secondary" disabled={changingCustom}>
              {changingCustom ? 'Saving…' : 'Update custom role'}
            </button>
            <ActionResultMessage result={customRoleRes} {...stepUp} />
          </form>
        ) : null}

        <div className="ak-ad-drawer-section">
          <h4>Account actions</h4>
          <div className="ak-ad-action-stack">
            {allowed.includes('resend') && actions.resend ? (
              <form action={runResend} className="ak-ad-panel-form">
                <input type="hidden" name={F.sub} value={person.sub} />
                <button type="submit" className="ak-ad-btn-secondary" disabled={resending}>
                  {resending ? 'Sending…' : details.resend.label}
                </button>
                <ActionResultMessage result={resendRes} {...stepUp} />
              </form>
            ) : null}

            {allowed.includes('signOutEverywhere') && actions.signOutEverywhere ? (
              <form action={runSignOut} className="ak-ad-panel-form">
                <input type="hidden" name={F.sub} value={person.sub} />
                <button type="submit" className="ak-ad-btn-secondary" disabled={signingOut}>
                  {signingOut ? 'Working…' : details.signOutEverywhere.label}
                </button>
                <ActionResultMessage result={signOutRes} {...stepUp} />
              </form>
            ) : null}

            {allowed.includes('disable') && actions.disable ? (
              <form action={runDisable} className="ak-ad-panel-form">
                <input type="hidden" name={F.sub} value={person.sub} />
                <ReasonField required={false} />
                <button type="submit" className="ak-ad-btn-secondary" disabled={disabling}>
                  {disabling ? 'Disabling…' : details.disable.label}
                </button>
                <ActionResultMessage result={disableRes} {...stepUp} />
              </form>
            ) : null}

            {allowed.includes('enable') && actions.enable ? (
              <form action={runEnable} className="ak-ad-panel-form">
                <input type="hidden" name={F.sub} value={person.sub} />
                <ReasonField required={false} />
                <button type="submit" className="ak-ad-btn-secondary" disabled={enabling}>
                  {enabling ? 'Enabling…' : details.enable.label}
                </button>
                <ActionResultMessage result={enableRes} {...stepUp} />
              </form>
            ) : null}

            {canTransfer ? (
              <button type="button" className="ak-ad-btn-secondary" onClick={() => transferDialogRef.current?.showModal()}>
                Transfer site ownership…
              </button>
            ) : null}

            {allowed.includes('delete') && actions.deleteUser ? (
              <button type="button" className="ak-ad-btn-danger" onClick={() => deleteDialogRef.current?.showModal()}>
                Delete account permanently…
              </button>
            ) : null}
          </div>

          <details className="ak-ad-lost-passkey">
            <summary>Lost passkey recovery steps</summary>
            <p>{passkeyGuide.why}</p>
            <ol>
              {passkeyGuide.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        </div>

        {canTransfer ? (
          <AdminModalDialog
            dialogRef={transferDialogRef}
            title={`Transfer ownership to ${info.displayName}`}
            kicker="Permanent ownership change"
          >
            <form action={runTransfer} className="ak-ad-panel-form">
              <input type="hidden" name={F.sub} value={person.sub} />
              <p className="ak-ad-inline-warn">{TRANSFER_OWNERSHIP_NOTE}</p>
              <label className="ak-ad-field">
                <span>Type {person.email} to confirm</span>
                <input type="text" name={F.confirmEmail} required autoComplete="off" spellCheck={false} />
              </label>
              <ReasonField required />
              <div className="ak-ad-modal-actions">
                <button type="button" className="ak-ad-btn-ghost" onClick={() => transferDialogRef.current?.close()}>
                  Cancel
                </button>
                <button type="submit" className="ak-ad-btn-danger" disabled={transferring}>
                  {transferring ? 'Transferring…' : 'Transfer ownership'}
                </button>
              </div>
              <ActionResultMessage result={transferRes} {...stepUp} />
            </form>
          </AdminModalDialog>
        ) : null}

        {allowed.includes('delete') && actions.deleteUser ? (
          <AdminModalDialog
            dialogRef={deleteDialogRef}
            title={`Delete ${info.displayName}`}
            kicker="Permanent account deletion"
          >
            <form action={runDelete} className="ak-ad-panel-form">
              <input type="hidden" name={F.sub} value={person.sub} />
              <label className="ak-ad-field">
                <span>Type {person.email} to confirm</span>
                <input type="text" name={F.confirmEmail} required autoComplete="off" spellCheck={false} />
              </label>
              <ReasonField required />
              <div className="ak-ad-modal-actions">
                <button type="button" className="ak-ad-btn-ghost" onClick={() => deleteDialogRef.current?.close()}>
                  Cancel
                </button>
                <button type="submit" className="ak-ad-btn-danger" disabled={deleting}>
                  {deleting ? 'Deleting…' : 'Delete account'}
                </button>
              </div>
              <ActionResultMessage result={deleteRes} {...stepUp} />
            </form>
          </AdminModalDialog>
        ) : null}
      </div>
    </aside>
  );
}

function InviteDrawer({
  mode,
  defaultDelivery = 'send-invite',
  viewer,
  appRoles,
  roleCatalog,
  inviteDomains,
  inviteMode,
  signIn,
  inviteAction,
  inviteManyAction,
  preApproveAction,
  existingEmails,
  eligibleEmails,
  stepUpHref,
  onChangeMode,
  onClose,
}: {
  readonly mode: 'one' | 'many';
  readonly defaultDelivery?: 'send-invite' | 'pre-approve';
  readonly viewer: Viewer;
  readonly appRoles: readonly string[];
  readonly roleCatalog: RolePolicyCatalog;
  readonly inviteDomains: readonly string[];
  readonly inviteMode: InviteMode;
  readonly signIn?: SignInSettings;
  readonly inviteAction?: FormAction;
  readonly inviteManyAction?: FormAction;
  readonly preApproveAction?: FormAction;
  readonly existingEmails: ReadonlySet<string>;
  readonly eligibleEmails: ReadonlySet<string>;
  readonly stepUpHref?: string;
  readonly onChangeMode: (mode: 'one' | 'many') => void;
  readonly onClose: () => void;
}): ReactNode {
  const deliveryId = useId();
  const [oneEmail, setOneEmail] = useState('');
  const [oneName, setOneName] = useState('');
  const [oneRole, setOneRole] = useState<string>(MEMBER_ROLE);
  const [oneDelivery, setOneDelivery] = useState<'send-invite' | 'pre-approve'>(
    preApproveAction ? defaultDelivery : 'send-invite',
  );

  useEffect(() => {
    setOneDelivery(preApproveAction ? defaultDelivery : 'send-invite');
  }, [defaultDelivery, preApproveAction]);

  const [oneRes, runOne, sendingOne] = useActionState(inviteAction ?? unavailableFormAction, null);
  const [onePreApproveRes, runOnePreApprove, savingOnePreApprove] = useActionState(
    preApproveAction ?? unavailableFormAction,
    null,
  );

  const domains = inviteDomains.map((d) => d.toLowerCase().replace(/^@/, ''));
  const oneDomain = oneEmail.includes('@') ? oneEmail.slice(oneEmail.lastIndexOf('@') + 1).toLowerCase() : '';
  const oneOutside = oneDomain !== '' && domains.length > 0 && !domains.includes(oneDomain);
  const onePredicted = useMemo(() => predictNameFromEmail(oneEmail), [oneEmail]);

  const oneRoleOptions = useMemo(() => {
    const standard = grantableRoles(viewer.groups);
    const list = [MEMBER_ROLE, ...appRoles, ...standard];
    return [...new Set(list)].map((r) => ({ value: r, label: displayRoleLabel(r, roleCatalog) }));
  }, [appRoles, roleCatalog, viewer.groups]);

  const manyRoleOptions = useMemo(
    () => [MEMBER_ROLE, ...appRoles].map((r) => ({ value: r, label: displayRoleLabel(r, roleCatalog) })),
    [appRoles, roleCatalog],
  );

  const signInMode = normalizeSignIn(signIn).mode;
  const detail = peopleActionDetails(inviteMode, { signInMode }).invite;
  const needsReason = roleRank(oneRole) >= ADMIN_ROLE_RANK['admin-content-people'];
  const canOnePreApprove = Boolean(preApproveAction) && roleRank(oneRole) === 0;
  const isOnePreApprove = canOnePreApprove && oneDelivery === 'pre-approve';
  const activeOneRes = isOnePreApprove ? onePreApproveRes : oneRes;
  const activeOneRun = isOnePreApprove ? runOnePreApprove : runOne;
  const activeOnePending = sendingOne || savingOnePreApprove;

  return (
    <aside className="ak-ad-side-panel" aria-label={mode === 'one' ? 'Invite one person' : 'Invite several people'}>
      <div className="ak-ad-panel-stack">
        <div className="ak-ad-panel-head">
          <div>
            <h3 className="ak-ad-panel-title">
              {mode === 'one'
                ? isOnePreApprove
                  ? 'Pre-approve person'
                  : 'Invite person'
                : 'Add several at once'}
            </h3>
            <p className="ak-ad-cell-sub">
              {mode === 'one'
                ? isOnePreApprove
                  ? 'Save their address so they can sign in with a code anytime, without emailing them yet.'
                  : detail.now
                : `Paste up to ${INVITE_MANY_MAX} email addresses, review predicted names, and pre-approve or invite.`}
            </p>
          </div>
          <button type="button" className="ak-ad-icon-btn" aria-label="Close drawer" onClick={onClose}>
            <AdminCloseIcon />
          </button>
        </div>

        {inviteManyAction ? (
          <AdminSegmentedControl
            ariaLabel="Invite mode"
            size="sm"
            value={mode}
            onChange={onChangeMode}
            options={[
              { value: 'one', label: 'One person' },
              { value: 'many', label: 'Several at once' },
            ]}
          />
        ) : null}

        {mode === 'one' ? (
          <form action={activeOneRun} className="ak-ad-panel-form">
            <label className="ak-ad-field">
              <span>Email address</span>
              <input
                type="email"
                name={F.email}
                required
                maxLength={254}
                autoComplete="off"
                spellCheck={false}
                value={oneEmail}
                onChange={(e) => setOneEmail(e.target.value.trim())}
              />
            </label>
            <div className="ak-ad-field">
              <label className="ak-ad-field">
                <span>Name (optional)</span>
                <input
                  type="text"
                  name={F.name}
                  maxLength={100}
                  autoComplete="off"
                  value={oneName}
                  onChange={(e) => setOneName(e.target.value)}
                />
              </label>
              {oneName.trim() === '' && onePredicted.fullName !== '' ? (
                <button
                  type="button"
                  className="ak-ad-link-btn ak-ad-predict-hint"
                  onClick={() => setOneName(onePredicted.fullName)}
                >
                  Use predicted name: {onePredicted.fullName}
                </button>
              ) : null}
            </div>
            <div className="ak-ad-field">
              <span>Role</span>
              <AdminSelect name={F.role} fullWidth size="md" value={oneRole} onChange={setOneRole} options={oneRoleOptions} />
            </div>
            {canOnePreApprove ? (
              <fieldset className="ak-ad-delivery-choice">
                <legend>Delivery</legend>
                <label className="ak-ad-delivery-opt" data-selected={oneDelivery === 'pre-approve' ? 'true' : undefined}>
                  <input
                    type="radio"
                    name={`${deliveryId}-one-delivery`}
                    value="pre-approve"
                    checked={oneDelivery === 'pre-approve'}
                    onChange={() => setOneDelivery('pre-approve')}
                  />
                  <span>
                    <strong>Pre-approve for self sign-in (no email)</strong>
                    <small>No 7-day expiry; you can send an invite anytime later.</small>
                  </span>
                </label>
                <label className="ak-ad-delivery-opt" data-selected={oneDelivery === 'send-invite' ? 'true' : undefined}>
                  <input
                    type="radio"
                    name={`${deliveryId}-one-delivery`}
                    value="send-invite"
                    checked={oneDelivery === 'send-invite'}
                    onChange={() => setOneDelivery('send-invite')}
                  />
                  <span>
                    <strong>Send invitation email now</strong>
                    <small>Emails a branded invite (expires in 7 days if unused).</small>
                  </span>
                </label>
              </fieldset>
            ) : preApproveAction ? (
              <p className="ak-ad-muted-note">Admin roles are invited immediately (with a reason in the audit log).</p>
            ) : null}
            {isOnePreApprove ? (
              <input
                type="hidden"
                name={F.recipients}
                value={JSON.stringify([{ email: oneEmail, name: oneName.trim() }])}
              />
            ) : (
              <ReasonField required={needsReason} {...(needsReason && { label: `Reason (required for ${roleLabel(oneRole)})` })} />
            )}
            {oneOutside ? (
              <label className="ak-ad-inline-check ak-ad-warn-check">
                <input
                  type="checkbox"
                  name={isOnePreApprove ? F.confirmedOutside : F.confirmOutsideDomain}
                  value={isOnePreApprove ? oneEmail : 'on'}
                  required
                />
                <span>
                  {oneEmail} is outside the usual domains ({domains.join(', ')}). Confirm this address is intentional.
                </span>
              </label>
            ) : null}
            {oneRole === 'superadmin' ? <p className="ak-ad-inline-warn">{SUPERADMIN_GRANT_NOTE}</p> : null}
            <button type="submit" className="ak-ad-btn-primary" disabled={activeOnePending}>
              {activeOnePending
                ? isOnePreApprove
                  ? 'Pre-approving…'
                  : 'Sending invite…'
                : isOnePreApprove
                  ? 'Pre-approve (no email)'
                  : 'Send invitation'}
            </button>
            <ActionResultMessage result={activeOneRes} {...(stepUpHref !== undefined && { stepUpHref })} />
          </form>
        ) : (
          <BulkInviteEditor
            variant="workspace"
            action={inviteManyAction ?? unavailableFormAction}
            {...(preApproveAction !== undefined && { preApproveAction })}
            roleOptions={manyRoleOptions}
            inviteDomains={inviteDomains}
            existingEmails={existingEmails}
            eligibleEmails={eligibleEmails}
            defaultDelivery={defaultDelivery}
          />
        )}
      </div>
    </aside>
  );
}

/**
 * Unified ADR 0031 People, Roles, and Request Queue workspace (`auth-kit/admin/ui`).
 */
export function PeopleWorkspace({
  viewer,
  people,
  eligiblePeople,
  accessRequests,
  actions,
  profiles,
  avatarBasePath,
  usage,
  roleCatalog = STARTER_ROLE_CATALOG,
  rolePolicy,
  roleUpgradeRequests,
  grantableUpgradeRoles = [],
  appRoles = [],
  inviteDomains = [],
  notifyOnDecline = false,
  emailCodes = true,
  signIn,
  stepUpHref,
  initialTab = 'directory',
  extraTabs = [],
  renderMemberExtra,
}: PeopleWorkspaceProps): ReactNode {
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [pageIndex, setPageIndex] = useState(0);
  const [drawer, setDrawer] = useState<DrawerState>({ kind: 'closed' });

  const canManagePeople = Boolean(
    viewer.capabilities?.includes('people.manage') ||
      viewer.groups.some((g) => g === 'owner' || g === 'superadmin' || g === 'admin-content-people'),
  );
  const canEditPolicy = Boolean(
    viewer.capabilities?.includes('settings.security') ||
      viewer.groups.some((g) => g === 'owner' || g === 'superadmin'),
  );

  const peopleList: readonly PersonRow[] = useMemo(() => {
    if (people.state !== 'ok') return [];
    const accounts = usage?.accounts;
    if (!accounts) return people.people;
    return people.people.map((p) => ({
      ...p,
      lastSignInAt: accounts[p.sub]?.lastSeenAt ?? p.lastSignInAt ?? null,
    }));
  }, [people, usage?.accounts]);

  const existingEmails = useMemo(
    () => new Set(peopleList.map((p) => p.email.toLowerCase())),
    [peopleList],
  );
  const eligibleEmails = useMemo(
    () => new Set((eligiblePeople ?? []).map((p) => p.email.toLowerCase())),
    [eligiblePeople],
  );

  const ownerCount = useMemo(
    () => peopleList.filter((p) => p.groups.includes(OWNER_GROUP) && p.enabled).length,
    [peopleList],
  );
  const ownerWarn = people.state === 'ok' ? ownerCountWarning(ownerCount) : null;

  const customRoles = useMemo(() => rolePolicy?.policy.customRoles ?? [], [rolePolicy?.policy.customRoles]);
  const assignmentsBySub = useMemo(() => rolePolicy?.policy.assignmentsBySub ?? {}, [rolePolicy?.policy.assignmentsBySub]);

  const roleFilterOptions = useMemo(() => {
    const builtIns = roleCatalog.builtInRoles
      .filter((r) => rolePolicy?.policy.showLegacyAdminTiers || r.kind !== 'legacy')
      .map((r) => ({ value: r.id, label: r.label }));
    const customs = customRoles.map((r) => ({ value: r.id, label: `${r.label} (Custom)` }));
    return [{ value: 'all', label: 'All roles' }, ...builtIns, ...customs];
  }, [customRoles, roleCatalog.builtInRoles, rolePolicy?.policy.showLegacyAdminTiers]);

  const filteredPeople = useMemo(() => {
    const q = search.trim().toLowerCase();
    return peopleList.filter((p) => {
      if (statusFilter === 'active' && (!p.enabled || p.invite.status !== 'accepted')) return false;
      if (
        statusFilter === 'invited' &&
        (!p.enabled || (p.invite.status !== 'pending' && p.invite.status !== 'expiring-soon' && p.invite.status !== 'expired'))
      ) {
        return false;
      }
      if (statusFilter === 'disabled' && p.enabled) return false;

      if (roleFilter !== 'all') {
        const assignedCustom = assignmentsBySub[p.sub];
        const groupRole = primaryGroupRole(p, appRoles);
        if (roleFilter !== groupRole && roleFilter !== assignedCustom && !p.groups.includes(roleFilter)) {
          return false;
        }
      }

      if (q) {
        const info = resolveDisplayPerson(p, profiles);
        const hay = [info.displayName, info.title, p.email, p.groups.join(' '), assignmentsBySub[p.sub] ?? '']
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [appRoles, assignmentsBySub, peopleList, profiles, roleFilter, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPeople.length / PAGE_SIZE));
  const clampedPage = Math.min(pageIndex, totalPages - 1);
  const pagePeople = useMemo(
    () => filteredPeople.slice(clampedPage * PAGE_SIZE, (clampedPage + 1) * PAGE_SIZE),
    [clampedPage, filteredPeople],
  );

  const pendingAccessCount = accessRequests.state === 'ok' ? accessRequests.requests.length : 0;
  const pendingUpgradeCount = roleUpgradeRequests ? roleUpgradeRequests.filter((r) => r.status === 'pending').length : 0;

  const tabs = useMemo(
    () => [
      { id: 'directory', label: 'Directory', badge: people.state === 'ok' ? peopleList.length : undefined },
      ...(eligiblePeople !== undefined
        ? [{ id: 'pre-approved', label: 'Pre-approved', badge: eligiblePeople.length || undefined }]
        : []),
      ...(rolePolicy ? [{ id: 'roles', label: 'Role Matrix', badge: customRoles.length > 0 ? `+${customRoles.length}` : undefined }] : []),
      ...(accessRequests.state !== 'off'
        ? [{ id: 'requests', label: 'Access Requests', badge: pendingAccessCount || undefined }]
        : []),
      ...(roleUpgradeRequests !== undefined
        ? [{ id: 'upgrades', label: 'Role Upgrades', badge: pendingUpgradeCount || undefined }]
        : []),
      ...extraTabs.map((t) => ({ id: t.id, label: t.label, ...(t.badge !== undefined && { badge: t.badge }) })),
    ],
    [
      accessRequests.state,
      customRoles.length,
      eligiblePeople,
      extraTabs,
      pendingAccessCount,
      pendingUpgradeCount,
      people.state,
      peopleList.length,
      rolePolicy,
      roleUpgradeRequests,
    ],
  );

  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all' || roleFilter !== 'all';
  const resolvedTab = tabs.some((t) => t.id === activeTab) ? activeTab : 'directory';

  return (
    <div className="ak-ad-stack">
      <div className="ak-ad-page-head">
        <div>
          <h1 className="ak-ad-page-title">People &amp; roles</h1>
          <p className="ak-ad-cell-sub">
            {people.state === 'ok'
              ? `${peopleList.length} ${peopleList.length === 1 ? 'account' : 'accounts'} in directory${eligiblePeople && eligiblePeople.length > 0 ? ` · ${eligiblePeople.length} pre-approved` : ''} · governance controls stay code-locked`
              : 'Directory snapshot'}
          </p>
        </div>

        {canManagePeople && actions.invite ? (
          <div className="ak-ad-row-btns">
            <button
              type="button"
              className="ak-ad-btn-primary"
              onClick={() => setDrawer({ kind: 'invite-one', defaultDelivery: 'send-invite' })}
            >
              + Invite person
            </button>
            {actions.inviteMany ? (
              <button
                type="button"
                className="ak-ad-btn-secondary"
                onClick={() => setDrawer({ kind: 'invite-many', defaultDelivery: 'send-invite' })}
              >
                Invite several
              </button>
            ) : null}
            {actions.preApproveMany ? (
              <button
                type="button"
                className="ak-ad-btn-secondary"
                onClick={() => {
                  setActiveTab('directory');
                  setDrawer({ kind: 'invite-many', defaultDelivery: 'pre-approve' });
                }}
              >
                Pre-approve
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {ownerWarn ? (
        <p className="ak-ad-alert-banner" role="alert">
          {ownerWarn}
        </p>
      ) : null}

      <AdminTabs ariaLabel="People workspace tabs" tabs={tabs} activeId={resolvedTab} baseId={baseId} onChange={setActiveTab} />

      <AdminUntilFoundPanel
        id={`${baseId}-panel-directory`}
        labelledBy={`${baseId}-tab-directory`}
        active={resolvedTab === 'directory'}
        onReveal={() => setActiveTab('directory')}
      >
        {people.state === 'unavailable' ? (
          <div className="ak-ad-unavailable" role="alert">
            <strong>People directory unavailable</strong>
            <p>{people.reason}</p>
          </div>
        ) : (
          <div
            className={drawer.kind !== 'closed' ? 'ak-ad-split-layout' : 'ak-ad-stack'}
            data-wide={drawer.kind === 'invite-many' ? 'true' : undefined}
          >
            <div className="ak-ad-stack">
              <div className="ak-ad-toolbar">
                <div className="ak-ad-toolbar-group">
                  <input
                    type="search"
                    className="ak-ad-search"
                    placeholder="Search name, email, or title…"
                    aria-label="Search directory"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPageIndex(0);
                    }}
                  />
                  <AdminSelect
                    prefix="Status"
                    ariaLabel="Filter by status"
                    value={statusFilter}
                    onChange={(v) => {
                      setStatusFilter(v);
                      setPageIndex(0);
                    }}
                    options={[
                      { value: 'all', label: 'All statuses' },
                      { value: 'active', label: 'Active' },
                      { value: 'invited', label: 'Invited' },
                      { value: 'disabled', label: 'Disabled' },
                    ]}
                  />
                  <AdminSelect
                    prefix="Role"
                    ariaLabel="Filter by role"
                    value={roleFilter}
                    onChange={(v) => {
                      setRoleFilter(v);
                      setPageIndex(0);
                    }}
                    options={roleFilterOptions}
                  />
                  {hasFilters ? (
                    <button
                      type="button"
                      className="ak-ad-btn-ghost"
                      onClick={() => {
                        setSearch('');
                        setStatusFilter('all');
                        setRoleFilter('all');
                        setPageIndex(0);
                      }}
                    >
                      Clear filters
                    </button>
                  ) : null}
                </div>
                <span className="ak-ad-muted-note">
                  Showing {pagePeople.length} of {filteredPeople.length}
                </span>
              </div>

              <div className="ak-ad-table-wrap">
                <table className="ak-ad-table">
                  <thead>
                    <tr>
                      <th scope="col">Person</th>
                      <th scope="col">Role</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last active</th>
                      <th scope="col" className="ak-ad-action-cell">
                        <span className="ak-sr">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagePeople.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="ak-ad-empty-cell">
                          No accounts match the active filters.
                        </td>
                      </tr>
                    ) : (
                      pagePeople.map((person) => {
                        const info = resolveDisplayPerson(person, profiles);
                        const avatarUrl = buildAvatarUrl(avatarBasePath, info.avatarHash, info.avatarUpdatedAt);
                        const status = describePersonStatus(person);
                        const assignedCustom = assignmentsBySub[person.sub];
                        const isGov = person.groups.some((g) => (CORE_GOVERNANCE_ROLES as readonly string[]).includes(g) || (LEGACY_ADMIN_ROLES as readonly string[]).includes(g));
                        const effectiveRoleId = !isGov && assignedCustom ? assignedCustom : primaryGroupRole(person, appRoles);
                        const effectiveRoleLabel = !person.enabled
                          ? 'Member only'
                          : displayRoleLabel(effectiveRoleId, roleCatalog, customRoles);
                        const selected = drawer.kind === 'person' && drawer.person.sub === person.sub;

                        return (
                          <tr key={person.sub} data-selected={selected ? 'true' : undefined}>
                            <td>
                              <div className="ak-ad-person-cell">
                                <PersonAvatar nameOrEmail={info.displayName} avatarUrl={avatarUrl} sizePx={30} />
                                <div>
                                  <div className="ak-ad-person-name">
                                    <span>{info.displayName}</span>
                                    {person.sub === viewer.sub ? <span className="ak-ad-you-tag">You</span> : null}
                                  </div>
                                  <div className="ak-ad-cell-sub">
                                    {info.title ? `${info.title} · ` : ''}
                                    {person.email}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="ak-ad-role-cell-label">{effectiveRoleLabel}</span>
                              {!isGov && assignedCustom ? <div className="ak-ad-cell-sub">Custom role</div> : null}
                            </td>
                            <td>
                              <span className="ak-ad-status-word" data-tone={status.tone}>
                                {status.label}
                              </span>
                            </td>
                            <td className="ak-ad-num-cell">
                              {person.lastSignInAt ? formatDateTimeDisplay(person.lastSignInAt) : <span className="ak-ad-quiet-dash">—</span>}
                            </td>
                            <td className="ak-ad-action-cell">
                              <button
                                type="button"
                                className="ak-ad-inspect-btn"
                                aria-pressed={selected}
                                onClick={() => setDrawer(selected ? { kind: 'closed' } : { kind: 'person', person })}
                              >
                                {selected ? 'Selected' : 'Inspect'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 ? (
                <div className="ak-ad-pagination">
                  <button
                    type="button"
                    className="ak-ad-btn-secondary"
                    disabled={clampedPage === 0}
                    onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                  >
                    Previous
                  </button>
                  <span className="ak-ad-muted-note">
                    Page {clampedPage + 1} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="ak-ad-btn-secondary"
                    disabled={clampedPage + 1 >= totalPages}
                    onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                  >
                    Next
                  </button>
                </div>
              ) : null}
            </div>

            {drawer.kind === 'person' ? (
              <MemberInspectorDrawer
                key={drawer.person.sub}
                person={drawer.person}
                viewer={viewer}
                ownerCount={ownerCount}
                inviteMode={people.inviteMode}
                emailCodes={emailCodes}
                appRoles={appRoles}
                roleCatalog={roleCatalog}
                rolePolicy={rolePolicy}
                profiles={profiles}
                avatarBasePath={avatarBasePath}
                actions={actions}
                stepUpHref={stepUpHref}
                renderMemberExtra={renderMemberExtra}
                onClose={() => setDrawer({ kind: 'closed' })}
              />
            ) : drawer.kind === 'invite-one' || drawer.kind === 'invite-many' ? (
              <InviteDrawer
                mode={drawer.kind === 'invite-one' ? 'one' : 'many'}
                {...(drawer.defaultDelivery !== undefined && { defaultDelivery: drawer.defaultDelivery })}
                viewer={viewer}
                appRoles={appRoles}
                roleCatalog={roleCatalog}
                inviteDomains={inviteDomains}
                inviteMode={people.inviteMode}
                signIn={signIn}
                inviteAction={actions.invite}
                inviteManyAction={actions.inviteMany}
                preApproveAction={actions.preApproveMany}
                existingEmails={existingEmails}
                eligibleEmails={eligibleEmails}
                stepUpHref={stepUpHref}
                onChangeMode={(m) =>
                  setDrawer({
                    kind: m === 'one' ? 'invite-one' : 'invite-many',
                    ...(drawer.defaultDelivery !== undefined && { defaultDelivery: drawer.defaultDelivery }),
                  })
                }
                onClose={() => setDrawer({ kind: 'closed' })}
              />
            ) : null}
          </div>
        )}
      </AdminUntilFoundPanel>

      {eligiblePeople !== undefined ? (
        <AdminUntilFoundPanel
          id={`${baseId}-panel-pre-approved`}
          labelledBy={`${baseId}-tab-pre-approved`}
          active={resolvedTab === 'pre-approved'}
          onReveal={() => setActiveTab('pre-approved')}
        >
          <PreApprovedPanel
            people={eligiblePeople}
            roleCatalog={roleCatalog}
            customRoles={customRoles}
            canManage={canManagePeople}
            inviteEligibleAction={actions.inviteEligible}
            removeEligibleAction={actions.removeEligible}
            onOpenPreApprove={() => {
              setActiveTab('directory');
              setDrawer({ kind: 'invite-many', defaultDelivery: 'pre-approve' });
            }}
          />
        </AdminUntilFoundPanel>
      ) : null}

      {rolePolicy ? (
        <AdminUntilFoundPanel
          id={`${baseId}-panel-roles`}
          labelledBy={`${baseId}-tab-roles`}
          active={resolvedTab === 'roles'}
          onReveal={() => setActiveTab('roles')}
        >
          <RoleMatrixPanel
            catalog={roleCatalog}
            policySnapshot={rolePolicy}
            people={peopleList}
            canEditPolicy={canEditPolicy}
            saveAction={actions.saveRolePolicy}
            stepUpHref={stepUpHref}
            onFilterDirectoryByRole={(roleId) => {
              setRoleFilter(roleId);
              setPageIndex(0);
              setActiveTab('directory');
            }}
          />
        </AdminUntilFoundPanel>
      ) : null}

      {accessRequests.state !== 'off' ? (
        <AdminUntilFoundPanel
          id={`${baseId}-panel-requests`}
          labelledBy={`${baseId}-tab-requests`}
          active={resolvedTab === 'requests'}
          onReveal={() => setActiveTab('requests')}
        >
          {actions.approveRequest && actions.declineRequest && actions.declineRequests ? (
            <PendingRequestsTable
              list={accessRequests}
              viewer={viewer}
              actions={{
                approveRequest: actions.approveRequest,
                declineRequest: actions.declineRequest,
                declineRequests: actions.declineRequests,
              }}
              appRoles={appRoles}
              notifyOnDecline={notifyOnDecline}
              stepUpHref={stepUpHref}
            />
          ) : (
            <p className="ak-note">Access request actions are not configured for this workspace.</p>
          )}
        </AdminUntilFoundPanel>
      ) : null}

      {roleUpgradeRequests !== undefined ? (
        <AdminUntilFoundPanel
          id={`${baseId}-panel-upgrades`}
          labelledBy={`${baseId}-tab-upgrades`}
          active={resolvedTab === 'upgrades'}
          onReveal={() => setActiveTab('upgrades')}
        >
          <EditRequestsPanel
            requests={roleUpgradeRequests}
            grantableRoles={grantableUpgradeRoles}
            canManage={canManagePeople}
            approveAction={actions.approveRoleUpgrade}
            declineAction={actions.declineRoleUpgrade}
            stepUpHref={stepUpHref}
          />
        </AdminUntilFoundPanel>
      ) : null}

      {extraTabs.map((tab) => (
        <AdminUntilFoundPanel
          key={tab.id}
          id={`${baseId}-panel-${tab.id}`}
          labelledBy={`${baseId}-tab-${tab.id}`}
          active={resolvedTab === tab.id}
          onReveal={() => setActiveTab(tab.id)}
        >
          {tab.content}
        </AdminUntilFoundPanel>
      ))}
    </div>
  );
}
