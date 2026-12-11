import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createMemorySiteSettingsStore } from '../../src/accounts/index.js';
import {
  buildAdminEmailCatalog,
  buildAvatarServeUrl,
  createDirectoryProfileStore,
  createInviteWelcomeStore,
  createMemoryAuditLog,
  createReleaseNotesStore,
  createRoleUpgradeActions,
  createRoleUpgradeRequestStore,
  createSiteSettingsRolePolicyStore,
  createUsageLedgerStore,
  inviteEmail,
  resolveEffectiveRoleCapabilities,
  resolveReleaseNotes,
  resolveUserEffectiveAccess,
  STARTER_ROLE_CATALOG,
  summarizeUsageLedger,
  validateAvatarDataUrl,
  type ActivityPage,
  type PeopleList,
  type RolePolicyCatalog,
} from '../../src/admin/index.js';
import {
  ActivityWorkspace,
  AdminNav,
  OverviewWorkspace,
  PeopleWorkspace,
  SettingsEmailsWorkspace,
  adminStyles,
} from '../../src/admin/ui/index.js';
import type { ServerAuth } from '../../src/server/auth.js';

const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;
const ALT_PNG_DATA_URL = `data:image/webp;base64,${TINY_PNG_BASE64}`;

describe('Split avatar storage and self-service profile updates', () => {
  it('validates cropped image data URLs and rejects SVG/oversized inputs', () => {
    expect(validateAvatarDataUrl(TINY_PNG_DATA_URL).ok).toBe(true);
    expect(validateAvatarDataUrl('data:image/svg+xml;base64,PHN2Zy8+').ok).toBe(false);
    expect(validateAvatarDataUrl(`data:image/png;base64,${'A'.repeat(70_000)}`).ok).toBe(false);
  });

  it('stores compact metadata separately from user-avatar:<hash> blobs and cleans up replaced avatars', async () => {
    const settings = createMemorySiteSettingsStore();
    const auditLog = createMemoryAuditLog();
    const profiles = createDirectoryProfileStore({ settings, auditLog });

    const first = await profiles.setOwnProfile({
      sub: 'user-1',
      email: 'alice@example.org',
      firstName: 'Alice',
      lastName: 'Johnson',
      title: 'Policy Analyst',
      avatarDataUrl: TINY_PNG_DATA_URL,
      actor: { sub: 'user-1', email: 'alice@example.org' },
    });
    expect(first.avatarHash).toMatch(/^[a-f0-9]{24}$/);
    const blob1 = await profiles.getAvatarByHash(first.avatarHash!);
    expect(blob1?.mimeType).toBe('image/png');
    expect(buildAvatarServeUrl('/api/account/avatar', first.avatarHash)).toContain(`?h=${first.avatarHash}`);

    const second = await profiles.setProfile({
      sub: 'user-1',
      email: 'alice@example.org',
      firstName: 'Alice',
      lastName: 'Johnson',
      title: 'Senior Analyst',
      avatarDataUrl: ALT_PNG_DATA_URL,
      actor: { sub: 'owner-1', email: 'owner@example.org' },
    });
    expect(second.avatarHash).not.toBe(first.avatarHash);
    expect(await profiles.getAvatarByHash(first.avatarHash!)).toBeNull();
    expect((await profiles.getAvatarByHash(second.avatarHash!))?.mimeType).toBe('image/webp');
    expect(auditLog.rows.some((r) => r.action === 'account.profile.selfUpdate')).toBe(true);
    expect(auditLog.rows.some((r) => r.action === 'people.updateProfile')).toBe(true);
  });
});

describe('Custom role assignment & governance lockouts', () => {
  const CATALOG: RolePolicyCatalog = {
    capabilities: [
      { id: 'tab.overview', label: 'Overview', group: 'tabs', locked: false, plainDescription: 'View overview.', technicalNote: 'GET /' },
      { id: 'resources.edit', label: 'Edit', group: 'actions', locked: false, plainDescription: 'Edit records.', technicalNote: 'POST /edit' },
      { id: 'people.manage', label: 'Manage people', group: 'admin', locked: true, plainDescription: 'Admin people.', technicalNote: '/admin' },
    ],
    builtInRoles: [
      { id: 'owner', label: 'Owner', summary: 'Owner.', kind: 'governance', locked: true, defaultCapabilities: ['tab.overview', 'resources.edit', 'people.manage'] },
      { id: 'superadmin', label: 'Admin', summary: 'Admin.', kind: 'governance', locked: true, defaultCapabilities: ['tab.overview', 'resources.edit', 'people.manage'] },
      { id: 'member', label: 'Member', summary: 'Member.', kind: 'baseline', locked: false, defaultCapabilities: ['tab.overview'] },
    ],
  };

  it('assigns custom roles by sub while keeping Owner/Admin immutable and preventing assigned role deletion', async () => {
    const settings = createMemorySiteSettingsStore();
    const auditLog = createMemoryAuditLog();
    const store = createSiteSettingsRolePolicyStore({ catalog: CATALOG, settings, auditLog });

    await store.save({
      draft: {
        overrides: {},
        customRoles: [
          { id: 'analyst', label: 'Analyst', summary: 'Can edit.', capabilities: ['tab.overview', 'resources.edit'], createdAt: '2026-12-01T00:00:00Z' },
        ],
      },
      expectedVersion: 0,
      reason: 'Create analyst role',
      actor: { sub: 'owner-1', email: 'owner@example.org' },
    });

    const assigned = await store.assignCustomRole({
      sub: 'member-1',
      targetEmail: 'm1@example.org',
      customRoleId: 'analyst',
      actor: { sub: 'owner-1', email: 'owner@example.org' },
    });

    const memberAccess = resolveUserEffectiveAccess(CATALOG, assigned.policy, [], 'member-1');
    expect(memberAccess.isCustomRole).toBe(true);
    expect(memberAccess.roleLabel).toBe('Analyst');
    expect(memberAccess.capabilities.has('resources.edit')).toBe(true);
    expect(memberAccess.capabilities.has('people.manage')).toBe(false);

    // Deleting an assigned custom role is refused automatically even without passing assignedCustomRoleIds.
    await expect(
      store.save({
        draft: { overrides: {}, customRoles: [] },
        expectedVersion: assigned.version,
        reason: 'Remove analyst',
        actor: { sub: 'owner-1', email: 'owner@example.org' },
      }),
    ).rejects.toThrow(/assigned/i);

    // Locked governance groups remain supreme even if assignmentsBySub holds a custom role for that sub.
    expect([...resolveEffectiveRoleCapabilities(CATALOG, { ...assigned.policy, assignmentsBySub: { 'gov-1': 'analyst' } }, ['superadmin'], 'gov-1')]).toContain('people.manage');
    expect(resolveUserEffectiveAccess(CATALOG, { ...assigned.policy, assignmentsBySub: { 'gov-1': 'analyst' } }, ['owner'], 'gov-1').roleLabel).toBe('Owner');
  });
});

describe('Role upgrade requests, invite welcome note, email studio, release notes, and usage summary', () => {
  it('submits, prevents duplicates, and approves operational role upgrades without exposing governance roles', async () => {
    const settings = createMemorySiteSettingsStore();
    const auditLog = createMemoryAuditLog();
    const store = createRoleUpgradeRequestStore({ settings, auditLog });
    const policyStore = createSiteSettingsRolePolicyStore({ catalog: STARTER_ROLE_CATALOG, settings, auditLog });
    await policyStore.save({
      draft: {
        overrides: {},
        customRoles: [
          { id: 'editor-plus', label: 'Editor Plus', summary: 'Can edit.', capabilities: ['tab.overview', 'resources.edit'], createdAt: '2026-12-01T00:00:00Z' },
        ],
      },
      expectedVersion: 0,
      reason: 'Add editor plus role',
      actor: { sub: 'owner-1', email: 'owner@example.org' },
    });

    const sendEmail = vi.fn().mockResolvedValue(undefined);
    let actingRole: 'member' | 'admin' = 'member';
    const fakeAuth = {
      requireUser: () =>
        Promise.resolve(
          actingRole === 'member'
            ? { sub: 'm-1', username: 'm-1', groups: [], capabilities: new Set<string>(), profile: { email: 'm1@example.org', name: 'Sam Reader' } }
            : { sub: 'a-1', username: 'a-1', groups: ['superadmin'], capabilities: new Set(['people.manage']), profile: { email: 'admin@example.org' } },
        ),
      requireCan: () =>
        Promise.resolve({
          sub: 'a-1',
          username: 'a-1',
          groups: ['superadmin'],
          capabilities: new Set(['people.manage']),
          profile: { email: 'admin@example.org' },
        }),
    } as unknown as ServerAuth;

    const actions = createRoleUpgradeActions({
      auth: fakeAuth,
      store,
      rolePolicyStore: policyStore,
      mailer: { sendEmail },
      siteName: 'Example App',
      originUrl: 'https://example.org',
      help: 'help@example.org',
      alertEmails: ['admin@example.org'],
      requestableRoles: [{ roleId: 'editor-plus', label: 'Editor Plus', description: 'Can contribute.' }],
    });

    const badGov = await actions.submitRequest({ requestedRoleId: 'superadmin', reason: 'Please promote me' });
    expect(badGov.ok).toBe(false);

    const submitted = await actions.submitRequest({ requestedRoleId: 'editor-plus', reason: 'Need to draft Q2 briefs.', organizationNote: 'Budget Section' });
    expect(submitted.ok).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);

    const duplicate = await actions.submitRequest({ requestedRoleId: 'editor-plus', reason: 'Trying twice' });
    expect(duplicate.ok).toBe(false);
    expect(!duplicate.ok && duplicate.code).toBe('conflict');

    actingRole = 'admin';
    const [pending] = await store.list();
    const approved = await actions.approveRequest({ id: pending!.id, note: 'Welcome aboard!' });
    expect(approved.ok).toBe(true);
    expect((await store.countPending())).toBe(0);
    expect((await policyStore.get()).policy.assignmentsBySub?.['m-1']).toBe('editor-plus');
  });

  it('includes welcomeNote in inviteEmail, generates Email Studio specs, merges release overrides, and summarizes usage', async () => {
    const rendered = inviteEmail(
      { siteName: 'OSBM Studio', signInUrl: 'https://studio.example.org/sign-in', helpEmail: 'help@example.org' },
      {
        email: 'new@example.org',
        expiresAt: new Date('2026-12-14T17:00:00.000Z'),
        welcomeNote: 'Welcome to the fiscal review cohort!',
      },
    );
    expect(rendered.text).toContain('Welcome to the fiscal review cohort!');
    expect(rendered.html).toContain('Welcome to the fiscal review cohort!');

    const catalog = buildAdminEmailCatalog({
      siteName: 'OSBM Studio',
      helpEmail: 'help@example.org',
      signInUrl: 'https://studio.example.org/sign-in',
      welcomeNote: 'Start with Quick Tour.',
      signInMode: 'full',
      accountCreation: 'request',
    });
    expect(catalog.find((c) => c.id === 'invite')?.paragraphs).toContain('Start with Quick Tour.');
    expect(catalog.some((c) => c.id === 'request-digest')).toBe(true);

    const settings = createMemorySiteSettingsStore();
    const auditLog = createMemoryAuditLog();
    const releaseStore = createReleaseNotesStore({ settings, auditLog });
    await releaseStore.saveOverride({
      entryId: 'v2',
      status: 'published',
      showPopup: true,
      title: 'Updated Q4 Release',
      summary: 'Refined filters.',
      popup: { headline: 'New in Q4', body: 'Faster lookups.', bullets: ['Shared Admin UI'] },
      actor: { sub: 'owner-1', email: 'owner@example.org' },
    });
    const resolved = resolveReleaseNotes(
      [{ id: 'v2', releasedAt: '2026-12-01', status: 'draft', showPopup: false, title: 'Old', summary: 'Old', popup: { headline: 'Old', body: 'Old', bullets: [] } }],
      await releaseStore.get(),
    );
    expect(resolved[0]?.title).toBe('Updated Q4 Release');
    expect(resolved[0]?.popup.bullets).toEqual(['Shared Admin UI']);

    const welcome = createInviteWelcomeStore({ settings, auditLog });
    await welcome.save({ note: 'Hi team!', expectedVersion: 0, actor: { sub: 'o-1' } });
    expect((await welcome.get()).note).toBe('Hi team!');

    const usage = createUsageLedgerStore({ settings, throttleMs: 0 });
    const now = new Date('2026-12-07T12:00:00.000Z');
    await usage.recordVisit({ sub: 'u-1', email: 'u1@example.org', path: '/app', now });
    await usage.recordVisit({ sub: 'u-2', email: 'u2@example.org', path: '/app/reports', now });
    const summary = summarizeUsageLedger(await usage.get(), { now, windowDays: 7 });
    expect(summary.trackedAccounts).toBe(2);
    expect(summary.activeInWindow).toBe(2);
  });
});

describe('Packaged Admin Workspaces SSR & markup guarantees', () => {
  it('renders all Admin UI workspaces with zero native <select> elements and zero inline <style> tags', () => {
    const people: PeopleList = {
      state: 'ok',
      fetchedAt: '2026-12-07T12:00:00.000Z',
      truncated: false,
      inviteMode: 'emailed-code',
      people: [
        {
          sub: 'o-1',
          username: 'o-1',
          email: 'owner@example.org',
          name: 'Alex Owner',
          enabled: true,
          emailVerified: true,
          status: 'CONFIRMED',
          groups: ['owner'],
          adminRole: 'owner',
          createdAt: '2026-10-01T00:00:00.000Z',
          invite: { status: 'accepted', expiresAt: '2026-10-08T00:00:00.000Z' },
        },
      ],
    };
    const activity: ActivityPage = { state: 'ok', entries: [] };
    const noop = () => Promise.resolve({ ok: true as const, message: 'done' });
    const emailCatalog = buildAdminEmailCatalog({
      siteName: 'Example App',
      helpEmail: 'help@example.org',
      signInUrl: 'https://example.org/sign-in',
    });

    const navHtml = renderToStaticMarkup(h(AdminNav, { currentPath: '/admin/people', siteName: 'Example App', roleLabel: 'Owner', canAudit: true, canSettings: true }));
    const overviewHtml = renderToStaticMarkup(h(OverviewWorkspace, { siteName: 'Example App', roleLabel: 'Owner', canAudit: true, canSettings: true }));
    const peopleHtml = renderToStaticMarkup(
      h(PeopleWorkspace, {
        viewer: { sub: 'o-1', groups: ['owner'], capabilities: ['people.read', 'people.manage', 'settings.security'] },
        people,
        eligiblePeople: [
          {
            email: 'ada.lovelace@example.org',
            firstName: 'Ada',
            lastName: 'Lovelace',
            role: 'member',
            addedAt: '2026-12-10T12:00:00.000Z',
            addedBySub: 'o-1',
          },
        ],
        accessRequests: { state: 'off' },
        actions: {
          invite: noop,
          inviteMany: noop,
          preApproveMany: noop,
          inviteEligible: noop,
          removeEligible: noop,
          changeRole: noop,
          saveProfile: noop,
          saveRolePolicy: noop,
        },
        roleCatalog: STARTER_ROLE_CATALOG,
        rolePolicy: { policy: { overrides: {}, customRoles: [], assignmentsBySub: {} }, version: 1, updatedAt: null, updatedBy: null },
        roleUpgradeRequests: [],
      }),
    );
    const activityHtml = renderToStaticMarkup(h(ActivityWorkspace, { activity }));
    const settingsHtml = renderToStaticMarkup(
      h(SettingsEmailsWorkspace, {
        siteName: 'Example App',
        signInHelpElement: h('div', null, 'Help form'),
        emailCatalog,
        welcomeNote: { note: null, version: 0, saveAction: noop },
      }),
    );

    const combined = `${navHtml}${overviewHtml}${peopleHtml}${activityHtml}${settingsHtml}`;
    expect(combined).toContain('Admin Mode');
    expect(combined).toContain('Alex Owner');
    expect(combined).toContain('Email studio');
    expect(combined).not.toMatch(/<select[\s>]/i);
    expect(combined).not.toMatch(/<style[\s>]/i);
    expect(adminStyles).toContain('.admin-shell');
    expect(adminStyles).toContain('@supports (position-area: block-end)');
  });
});
