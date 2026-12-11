import { describe, expect, it } from 'vitest';
import {
  createMemoryRateLimitStore,
  createMemorySiteSettingsStore,
  createPreApprovedSignInRoute,
  PRE_APPROVED_SIGN_IN_PATH,
} from '../../src/accounts/index.js';
import {
  createEligiblePeopleActions,
  createEligiblePeopleStore,
  PRE_APPROVED_ACTOR,
} from '../../src/admin/index.js';
import { NOW, setup } from './people-fixture.js';

describe('Eligible / Pre-approved people store, actions, and sign-in provisioning', () => {
  function setupEligible(options: { inviteDomains?: readonly string[] } = {}) {
    const t = setup({
      actor: { sub: 'admin-1', groups: ['admin-content-people'] },
      ...(options.inviteDomains !== undefined && { config: { inviteDomains: options.inviteDomains } }),
    });
    const settings = createMemorySiteSettingsStore();
    const rateLimits = createMemoryRateLimitStore();
    const store = createEligiblePeopleStore({ settings, auditLog: t.auditLog });
    const actions = createEligiblePeopleActions({
      auth: t.h.auth,
      store,
      people: t.people,
      auditLog: t.auditLog,
      ...(options.inviteDomains !== undefined && { inviteDomains: options.inviteDomains }),
      cognito: t.pool.client,
      now: () => t.clock.t,
      sleep: () => Promise.resolve(),
      quota: { random: () => 0 },
    });
    const route = createPreApprovedSignInRoute({
      eligible: store,
      pool: { userPoolId: 'us-east-1_TestPool1', region: 'us-east-1' },
      auditLog: t.auditLog,
      rateLimits,
      allowedOrigins: ['https://reports.example.org'],
      cognito: t.pool.client,
      minimumResponseMs: 0,
      now: () => t.clock.t,
      sleep: () => Promise.resolve(),
      quota: { random: () => 0 },
    });
    return { ...t, settings, rateLimits, store, actions, route };
  }

  it('pre-approves recipients without creating Cognito users or sending emails, then lets admins invite selected ones', async () => {
    const t = setupEligible({ inviteDomains: ['example.org'] });
    t.pool.add({ sub: 'existing-1', email: 'existing@example.org', emailVerified: true });

    // Refuses admin roles on pre-approve.
    expect(
      await t.actions.preApproveMany({
        recipients: [{ email: 'ada.lovelace@example.org', firstName: 'Ada', lastName: 'Lovelace' }],
        role: 'admin-view',
      }),
    ).toMatchObject({ ok: false, code: 'invalid' });

    // Enforces outside-domain guardrail before saving.
    const outside = await t.actions.preApproveMany({
      recipients: [{ email: 'bob.smith@other.example', firstName: 'Bob', lastName: 'Smith' }],
    });
    expect(outside).toMatchObject({ ok: false, guardrail: 'domain', outside: ['bob.smith@other.example'] });
    expect(await t.store.list()).toEqual([]);

    // Pre-approve 2 new people + 1 already-existing account (skipped).
    const preRes = await t.actions.preApproveMany({
      recipients: [
        { email: 'ada.lovelace@example.org', firstName: 'Ada', lastName: 'Lovelace' },
        { email: 'grace.hopper@example.org', firstName: 'Grace', lastName: 'Hopper' },
        { email: 'existing@example.org', firstName: 'Existing', lastName: 'User' },
      ],
      role: 'reviewer',
    });
    expect(preRes).toMatchObject({
      ok: true,
      invited: ['ada.lovelace@example.org', 'grace.hopper@example.org'],
      skipped: [{ email: 'existing@example.org', status: 'exists' }],
    });
    expect(preRes.ok && preRes.message).toContain('(no emails sent)');
    expect(t.sent).toEqual([]);
    expect(t.pool.users.find((u) => u.email === 'ada.lovelace@example.org')).toBeUndefined();

    const stored = await t.store.list();
    expect(stored.map((r) => [r.email, r.firstName, r.lastName, r.role])).toEqual([
      ['ada.lovelace@example.org', 'Ada', 'Lovelace', 'reviewer'],
      ['grace.hopper@example.org', 'Grace', 'Hopper', 'reviewer'],
    ]);

    // Selectively send invitation email only to Ada; Grace remains pre-approved.
    const inviteRes = await t.actions.inviteEligible({ emails: ['ada.lovelace@example.org'] });
    expect(inviteRes).toMatchObject({ ok: true, invited: ['ada.lovelace@example.org'] });
    expect(t.sent.map((m) => [m.email, m.name])).toEqual([['ada.lovelace@example.org', 'Ada Lovelace']]);
    expect(t.pool.users.find((u) => u.email === 'ada.lovelace@example.org')?.groups.has('reviewer')).toBe(true);
    expect((await t.store.list()).map((r) => r.email)).toEqual(['grace.hopper@example.org']);

    // Remove Grace from pre-approved list.
    const removeRes = await t.actions.removeEligible({ emails: ['grace.hopper@example.org'] });
    expect(removeRes).toMatchObject({ ok: true, message: 'Removed 1 pre-approved person.' });
    expect(await t.store.list()).toEqual([]);
  });

  it('provisions pre-approved user on /api/auth-kit/pre-approved while returning identical 200 parity for unknown emails', async () => {
    const t = setupEligible({ inviteDomains: ['example.org'] });
    expect(PRE_APPROVED_SIGN_IN_PATH).toBe('/api/auth-kit/pre-approved');

    await t.actions.preApproveMany({
      recipients: [{ email: 'katherine.johnson@example.org', firstName: 'Katherine', lastName: 'Johnson' }],
      role: 'reviewer',
    });

    const post = (body: unknown, origin = 'https://reports.example.org', contentType = 'application/json') =>
      t.route.POST(
        new Request(`https://reports.example.org${PRE_APPROVED_SIGN_IN_PATH}`, {
          method: 'POST',
          headers: { origin, 'content-type': contentType, 'x-forwarded-for': '203.0.113.10' },
          body: typeof body === 'string' ? body : JSON.stringify(body),
        }),
      );

    // Same-origin and JSON checks.
    expect((await post({ email: 'nobody@example.org' }, 'https://evil.example')).status).toBe(403);
    expect((await post('email=x', 'https://reports.example.org', 'text/plain')).status).toBe(415);

    // Unknown address returns 200 { ok: true } without creating a Cognito user (ADR 0018 parity).
    const unknownRes = await post({ email: 'stranger@example.org' });
    expect(unknownRes.status).toBe(200);
    expect(await unknownRes.json()).toEqual({ ok: true });
    expect(t.pool.users.find((u) => u.email === 'stranger@example.org')).toBeUndefined();

    // Pre-approved address returns the same 200 { ok: true }, creates Cognito account, assigns role, and claims the row.
    const okRes = await post({ email: 'katherine.johnson@example.org' });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true });
    const created = t.pool.users.find((u) => u.email === 'katherine.johnson@example.org');
    expect(created).toBeDefined();
    expect(created?.name).toBe('Katherine Johnson');
    expect(created?.emailVerified).toBe(false);
    expect(created?.groups.has('reviewer')).toBe(true);
    expect(t.sent).toEqual([]);
    expect(await t.store.list()).toEqual([]);

    const claimAudit = t.auditLog.rows.find((r) => r.action === 'people.eligible.claim' && r.phase === 'result');
    expect(claimAudit?.actor).toEqual(PRE_APPROVED_ACTOR);

    // Rate-limits excessive per-address calls.
    t.clock.t = NOW;
    for (let i = 0; i < 10; i++) {
      await post({ email: 'spam@example.org' });
    }
    const throttled = await post({ email: 'spam@example.org' });
    expect(throttled.status).toBe(429);
  });

  it('supports FormData adapters for preApproveMany, inviteEligible, and removeEligible', async () => {
    const t = setupEligible();
    const preData = new FormData();
    preData.set(
      'recipients',
      JSON.stringify([{ email: 'ada.lovelace@example.org', firstName: 'Ada', lastName: 'Lovelace' }]),
    );
    preData.set('role', 'member');
    expect(await t.actions.forms.preApproveMany(null, preData)).toMatchObject({
      ok: true,
      invited: ['ada.lovelace@example.org'],
    });

    const inviteData = new FormData();
    inviteData.set('emails', JSON.stringify(['ada.lovelace@example.org']));
    expect(await t.actions.forms.inviteEligible(null, inviteData)).toMatchObject({
      ok: true,
      invited: ['ada.lovelace@example.org'],
    });
    expect(t.sent).toHaveLength(1);
  });
});
