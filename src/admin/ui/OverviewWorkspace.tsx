'use client';

import type { ReactNode } from 'react';

export interface OverviewWorkspaceProps {
  readonly siteName: string;
  readonly roleLabel: string;
  readonly canAudit: boolean;
  readonly canSettings: boolean;
  readonly summary?: {
    readonly peopleCount?: number | null;
    readonly pendingAccessRequests?: number;
    readonly pendingRoleUpgrades?: number;
    readonly customRolesCount?: number;
    readonly activeLast28Days?: number | null;
  };
  readonly extraCards?: ReactNode;
}

/** Shared `/admin` landing workspace (`auth-kit/admin/ui`). */
export function OverviewWorkspace({
  siteName,
  roleLabel,
  canAudit,
  canSettings,
  summary,
  extraCards,
}: OverviewWorkspaceProps): ReactNode {
  const totalPending = (summary?.pendingAccessRequests ?? 0) + (summary?.pendingRoleUpgrades ?? 0);

  return (
    <div className="ak-ad-stack">
      <div className="ak-ad-page-head">
        <div>
          <h1 className="ak-ad-page-title">Admin overview</h1>
          <p className="ak-ad-cell-sub">
            Signed into {siteName} as <strong>{roleLabel}</strong>. All role changes, policy updates, and account actions are recorded in the immutable audit log.
          </p>
        </div>
      </div>

      {totalPending > 0 ? (
        <div className="ak-ad-alert-banner" role="status">
          <div>
            <strong>
              {totalPending} pending access {totalPending === 1 ? 'request' : 'requests'} waiting review
            </strong>
            <p>Review incoming account or role-upgrade requests from Admin → People.</p>
          </div>
          <a
            href={(summary?.pendingAccessRequests ?? 0) > 0 ? '/admin/people?view=requests' : '/admin/people?view=upgrades'}
            className="ak-ad-btn-primary"
          >
            Review requests
          </a>
        </div>
      ) : null}

      <div className="ak-ad-overview-grid">
        <a href="/admin/people" className="ak-ad-overview-card">
          <div className="ak-ad-overview-kicker">Directory &amp; Governance</div>
          <h2>People &amp; access</h2>
          <p>Inspect accounts, update directory profiles, invite users, and manage roles.</p>
          {summary?.peopleCount !== undefined && summary.peopleCount !== null ? (
            <div className="ak-ad-overview-stat">{summary.peopleCount} accounts</div>
          ) : null}
        </a>

        <a href="/admin/people?view=roles" className="ak-ad-overview-card">
          <div className="ak-ad-overview-kicker">Guarded Role Builder</div>
          <h2>Roles &amp; capabilities</h2>
          <p>Review code-locked governance controls, adjust operational capabilities, and build custom roles.</p>
          {summary?.customRolesCount !== undefined ? (
            <div className="ak-ad-overview-stat">{summary.customRolesCount} custom roles</div>
          ) : null}
        </a>

        {canAudit ? (
          <a href="/admin/activity" className="ak-ad-overview-card">
            <div className="ak-ad-overview-kicker">Telemetry &amp; Forensics</div>
            <h2>Activity &amp; audit log</h2>
            <p>Inspect signed-in usage metrics and every audited account, role, and settings mutation.</p>
            {summary?.activeLast28Days !== undefined && summary.activeLast28Days !== null ? (
              <div className="ak-ad-overview-stat">{summary.activeLast28Days} active (28d)</div>
            ) : null}
          </a>
        ) : null}

        {canSettings ? (
          <a href="/admin/settings" className="ak-ad-overview-card">
            <div className="ak-ad-overview-kicker">Configuration &amp; Comms</div>
            <h2>Settings &amp; emails</h2>
            <p>Configure the sign-in help mailbox, inspect transactional templates, and customize invite notes.</p>
          </a>
        ) : null}

        {extraCards}
      </div>
    </div>
  );
}
