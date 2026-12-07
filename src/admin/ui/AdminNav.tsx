'use client';

import type { ReactNode } from 'react';
import { PersonAvatar } from '../../client/Avatar.js';

export interface AdminNavItem {
  readonly id: string;
  readonly href: string;
  readonly label: string;
  readonly badge?: number | string;
}

export interface AdminNavProps {
  /** Active pathname or tab key used to mark `aria-current="page"`. */
  readonly currentPath: string;
  readonly siteName?: string;
  readonly roleLabel: string;
  readonly canAudit?: boolean;
  readonly canSettings?: boolean;
  readonly pendingRequestsCount?: number;
  /** Optional site-specific Admin tabs rendered alongside Overview, People, Activity, and Settings. */
  readonly extraTabs?: readonly AdminNavItem[];
  readonly exitHref?: string;
  readonly exitLabel?: string;
  /** Current acting admin display name and optional avatar URL. */
  readonly viewerName?: string;
  readonly viewerAvatarUrl?: string | null;
}

function isTabActive(currentPath: string, href: string): boolean {
  if (href === '/admin') return currentPath === '/admin';
  return currentPath === href || currentPath.startsWith(`${href}/`);
}

/**
 * Shared dark Admin Mode navigation bar (`auth-kit/admin/ui`).
 * Supports app-specific `extraTabs`, pending badges, and acting admin identity.
 */
export function AdminNav({
  currentPath,
  siteName,
  roleLabel,
  canAudit = false,
  canSettings = false,
  pendingRequestsCount = 0,
  extraTabs = [],
  exitHref = '/',
  exitLabel = 'Exit Admin',
  viewerName,
  viewerAvatarUrl,
}: AdminNavProps): ReactNode {
  const items: AdminNavItem[] = [
    { id: 'overview', href: '/admin', label: 'Overview' },
    {
      id: 'people',
      href: '/admin/people',
      label: 'People',
      ...(pendingRequestsCount > 0 ? { badge: pendingRequestsCount } : {}),
    },
    ...(canAudit ? [{ id: 'activity', href: '/admin/activity', label: 'Activity' }] : []),
    ...(canSettings ? [{ id: 'settings', href: '/admin/settings', label: 'Settings & Emails' }] : []),
    ...extraTabs,
  ];

  return (
    <header className="ak-ad-topbar">
      <div className="ak-ad-topbar-inner">
        <div className="ak-ad-brand">
          <span className="ak-ad-brand-badge">Admin Mode</span>
          {siteName ? <span className="ak-ad-brand-site">{siteName}</span> : null}
        </div>

        <nav aria-label="Admin sections" className="ak-ad-nav">
          {items.map((item) => {
            const active = isTabActive(currentPath, item.href);
            return (
              <a
                key={item.id}
                href={item.href}
                className="ak-ad-nav-link"
                aria-current={active ? 'page' : undefined}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge !== 0 ? (
                  <span className="ak-ad-nav-badge">{item.badge}</span>
                ) : null}
              </a>
            );
          })}
        </nav>

        <div className="ak-ad-topbar-right">
          {viewerName ? (
            <span className="ak-ad-viewer-chip">
              <PersonAvatar nameOrEmail={viewerName} avatarUrl={viewerAvatarUrl} sizePx={22} variant="dark" />
              <span>{roleLabel}</span>
            </span>
          ) : (
            <span className="ak-ad-role-pill">{roleLabel}</span>
          )}
          <a href={exitHref} className="ak-ad-exit-link">
            {exitLabel}
          </a>
        </div>
      </div>
    </header>
  );
}
