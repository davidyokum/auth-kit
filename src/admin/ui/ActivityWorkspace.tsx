'use client';

import type { ReactNode } from 'react';
import { useId, useMemo, useState } from 'react';
import { describeActivity, type ActivityItem } from '../copy.js';
import type { UsageSummary } from '../directory-store.js';
import type { ActivityPage } from '../types.js';
import {
  AdminSegmentedControl,
  AdminSelect,
  AdminTabs,
  AdminUntilFoundPanel,
} from './primitives.js';
import { formatDateTimeDisplay } from './shared.js';

export interface ActivityExtraTab {
  readonly id: string;
  readonly label: string;
  readonly content: ReactNode;
}

export interface ActivityWorkspaceProps {
  readonly activity: ActivityPage;
  readonly usageSummary?: UsageSummary | null;
  readonly names?: Readonly<Record<string, string>>;
  readonly items?: Readonly<Record<string, ActivityItem>>;
  readonly initialTab?: string;
  readonly nextHref?: string;
  readonly prevHref?: string;
  readonly extraTabs?: readonly ActivityExtraTab[];
}

type AuditCategory = 'all' | 'people' | 'settings' | 'resources' | 'system';

function categorizeAction(action: string): Exclude<AuditCategory, 'all'> {
  if (action.startsWith('people.') || action.startsWith('account.')) return 'people';
  if (action.startsWith('settings.')) return 'settings';
  if (action.startsWith('resources.')) return 'resources';
  return 'system';
}

/**
 * Rich ADR 0031 Activity & Usage workspace (`auth-kit/admin/ui`).
 * Displays usage KPIs and recent active accounts alongside the searchable immutable audit trail.
 */
export function ActivityWorkspace({
  activity,
  usageSummary = null,
  names = {},
  items = {},
  initialTab,
  nextHref,
  prevHref,
  extraTabs = [],
}: ActivityWorkspaceProps): ReactNode {
  const baseId = useId();
  const defaultTab = initialTab ?? (usageSummary ? 'usage' : 'audit');
  const [activeTab, setActiveTab] = useState<string>(defaultTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<AuditCategory>('all');
  const [usageWindow, setUsageWindow] = useState<'7' | '28' | '90'>('28');

  const tabs = useMemo(
    () => [
      ...(usageSummary ? [{ id: 'usage', label: 'Usage & sign-ins', badge: usageSummary.activeInWindow }] : []),
      {
        id: 'audit',
        label: 'Audit log',
        badge: activity.state === 'ok' ? activity.entries.length : undefined,
      },
      ...extraTabs.map((t) => ({ id: t.id, label: t.label })),
    ],
    [activity, extraTabs, usageSummary],
  );

  const windowDays = Number(usageWindow) as 7 | 28 | 90;
  const filteredRecentAccounts = useMemo(() => {
    if (!usageSummary) return [];
    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    return usageSummary.recentAccounts.filter((acc) => {
      const ts = Date.parse(acc.lastSeenAt);
      return Number.isFinite(ts) ? ts >= cutoff : true;
    });
  }, [usageSummary, windowDays]);

  const filteredAuditEntries = useMemo(() => {
    if (activity.state !== 'ok') return [];
    const q = searchQuery.trim().toLowerCase();
    return activity.entries
      .map((entry) => ({
        entry,
        line: describeActivity(entry, (sub) => names[sub], {
          items: (recordId) => items[recordId],
        }),
      }))
      .filter(({ entry, line }) => {
        if (category !== 'all' && categorizeAction(entry.event.action) !== category) return false;
        if (!q) return true;
        return [line.actor, line.verb, line.target, line.change ?? '', line.reason ?? '', entry.event.action]
          .join(' ')
          .toLowerCase()
          .includes(q);
      });
  }, [activity, category, items, names, searchQuery]);

  const resolvedTab = tabs.some((t) => t.id === activeTab) ? activeTab : (tabs[0]?.id ?? 'audit');

  return (
    <div className="ak-ad-stack">
      <div className="ak-ad-kpi-grid">
        <div className="ak-ad-kpi-card">
          <div className="ak-ad-kpi-label">Tracked accounts</div>
          <div className="ak-ad-kpi-val">{usageSummary ? usageSummary.trackedAccounts : '—'}</div>
        </div>
        <div className="ak-ad-kpi-card">
          <div className="ak-ad-kpi-label">Active ({usageWindow}d)</div>
          <div className="ak-ad-kpi-val">{usageSummary ? filteredRecentAccounts.length : '—'}</div>
        </div>
        <div className="ak-ad-kpi-card">
          <div className="ak-ad-kpi-label">Recorded visits (90d)</div>
          <div className="ak-ad-kpi-val">{usageSummary ? usageSummary.totalVisitsRecorded : '—'}</div>
        </div>
        <div className="ak-ad-kpi-card">
          <div className="ak-ad-kpi-label">Audit events loaded</div>
          <div className="ak-ad-kpi-val">{activity.state === 'ok' ? activity.entries.length : '—'}</div>
        </div>
      </div>

      <AdminTabs
        ariaLabel="Activity views"
        tabs={tabs}
        activeId={resolvedTab}
        baseId={baseId}
        onChange={setActiveTab}
      />

      {usageSummary ? (
        <AdminUntilFoundPanel
          id={`${baseId}-panel-usage`}
          labelledBy={`${baseId}-tab-usage`}
          active={resolvedTab === 'usage'}
          onReveal={() => setActiveTab('usage')}
        >
          <div className="ak-ad-stack">
            <div className="ak-ad-toolbar">
              <AdminSegmentedControl
                ariaLabel="Usage lookback window"
                value={usageWindow}
                onChange={setUsageWindow}
                options={[
                  { value: '7', label: '7 days' },
                  { value: '28', label: '28 days' },
                  { value: '90', label: '90 days' },
                ]}
              />
              {usageSummary.topPaths.length > 0 ? (
                <div className="ak-ad-top-paths">
                  <span>Top pages:</span>
                  {usageSummary.topPaths.slice(0, 4).map((p) => (
                    <code key={p.path}>
                      {p.path} ({p.count})
                    </code>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="ak-ad-table-wrap">
              <table className="ak-ad-table">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Last visited path</th>
                    <th scope="col">Visits</th>
                    <th scope="col">Last seen</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecentAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="ak-ad-empty-cell">
                        No signed-in page visits recorded inside the last {usageWindow} days.
                      </td>
                    </tr>
                  ) : (
                    filteredRecentAccounts.map((acc) => (
                      <tr key={acc.sub}>
                        <td>{acc.email ?? acc.sub}</td>
                        <td>
                          <code>{acc.lastPath}</code>
                        </td>
                        <td className="ak-ad-num-cell">{acc.visits30d}</td>
                        <td className="ak-ad-num-cell">{formatDateTimeDisplay(acc.lastSeenAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </AdminUntilFoundPanel>
      ) : null}

      <AdminUntilFoundPanel
        id={`${baseId}-panel-audit`}
        labelledBy={`${baseId}-tab-audit`}
        active={resolvedTab === 'audit'}
        onReveal={() => setActiveTab('audit')}
      >
        <div className="ak-ad-stack">
          <div className="ak-ad-toolbar">
            <input
              type="search"
              className="ak-ad-search"
              placeholder="Search actor, action, target, or reason…"
              aria-label="Search audit events"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <AdminSelect
              prefix="Category"
              ariaLabel="Filter audit category"
              value={category}
              onChange={setCategory}
              options={[
                { value: 'all', label: 'All events' },
                { value: 'people', label: 'People & access' },
                { value: 'settings', label: 'Settings & policies' },
                { value: 'resources', label: 'Shared items' },
                { value: 'system', label: 'System jobs' },
              ]}
            />
          </div>

          {activity.state === 'unavailable' ? (
            <div className="ak-ad-unavailable" role="alert">
              <strong>Activity unavailable</strong>
              <p>{activity.reason}</p>
            </div>
          ) : (
            <div className="ak-ad-table-wrap">
              <table className="ak-ad-table">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Event</th>
                    <th scope="col">Details</th>
                    <th scope="col">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAuditEntries.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="ak-ad-empty-cell">
                        No audit events match your current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredAuditEntries.map(({ entry, line }) => (
                      <tr key={entry.event.id}>
                        <td className="ak-ad-num-cell">{formatDateTimeDisplay(entry.event.at)}</td>
                        <td>
                          <strong>{line.actor}</strong> {line.verb} {line.target ? <strong>{line.target}</strong> : null}
                          {line.change ? <div className="ak-ad-cell-sub">{line.change}</div> : null}
                          {line.reason ? <div className="ak-ad-cell-sub">Reason: “{line.reason}”</div> : null}
                        </td>
                        <td>
                          <details className="ak-ad-trail-details">
                            <summary>{entry.event.action}</summary>
                            <div className="ak-ad-trail-body">
                              <code>{line.trail}</code>
                              {line.from ? <span>Origin: {line.from}</span> : null}
                            </div>
                          </details>
                        </td>
                        <td>
                          <span
                            className="ak-ad-status-word"
                            data-tone={entry.status === 'ok' ? 'active' : entry.status === 'refused' ? 'warning' : 'danger'}
                          >
                            {line.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {prevHref || nextHref ? (
            <nav aria-label="Audit pagination" className="ak-ad-pagination">
              {prevHref ? <a href={prevHref} className="ak-ad-btn-secondary">Newer entries</a> : <span />}
              {nextHref ? <a href={nextHref} className="ak-ad-btn-secondary">Older entries</a> : null}
            </nav>
          ) : null}
        </div>
      </AdminUntilFoundPanel>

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
