// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormAction, PeopleList } from '../../src/admin/index.js';
import { PeopleWorkspace } from '../../src/admin/ui/index.js';

afterEach(() => cleanup());

const PEOPLE: PeopleList = {
  state: 'ok',
  fetchedAt: '2026-12-10T12:00:00.000Z',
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

describe('Bulk invite UI with email-to-name prediction', () => {
  it('stages pasted emails on Enter, predicts names, supports accept/clear/restore/edit, guards IME, and submits recipients JSON', async () => {
    const user = userEvent.setup();
    const inviteMany = vi.fn<FormAction>().mockImplementation((_prev, data) => {
      const raw = data.get('recipients');
      const parsed = JSON.parse(typeof raw === 'string' ? raw : '[]') as Array<{ email: string }>;
      return Promise.resolve({
        ok: true,
        message: `Sent ${parsed.length} invites as Member.`,
        invited: parsed.map((r) => r.email),
        skipped: [],
      });
    });

    render(
      h(PeopleWorkspace, {
        viewer: { sub: 'o-1', groups: ['owner'], capabilities: ['people.read', 'people.manage'] },
        people: PEOPLE,
        accessRequests: { state: 'off' },
        inviteDomains: ['example.org'],
        actions: { invite: vi.fn<FormAction>(), inviteMany },
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Invite several' }));

    const textarea = screen.getByLabelText(/Email addresses/i);
    await user.type(textarea, 'ada.lovelace@example.org, grace.hopper@example.org, info@example.org');

    // IME composition Enter must not trigger staging prematurely.
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true, keyCode: 229 });
    expect(screen.queryByRole('region', { name: 'Review recipients and predicted names' })).toBeNull();

    // Real Enter stages and predicts names.
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: false, keyCode: 13 });

    const review = screen.getByRole('region', { name: 'Review recipients and predicted names' });
    expect(within(review).getByText('3 people ready · 2 predicted')).toBeTruthy();

    const adaFirst = within(review).getByLabelText<HTMLInputElement>('First name for ada.lovelace@example.org');
    const adaLast = within(review).getByLabelText<HTMLInputElement>('Last name for ada.lovelace@example.org');
    expect(adaFirst.value).toBe('Ada');
    expect(adaLast.value).toBe('Lovelace');

    const graceFirst = within(review).getByLabelText<HTMLInputElement>('First name for grace.hopper@example.org');
    const graceLast = within(review).getByLabelText<HTMLInputElement>('Last name for grace.hopper@example.org');
    expect(graceFirst.value).toBe('Grace');
    expect(graceLast.value).toBe('Hopper');

    const infoFirst = within(review).getByLabelText<HTMLInputElement>('First name for info@example.org');
    expect(infoFirst.value).toBe('');

    // Accept Ada's prediction.
    await user.click(within(review).getByRole('button', { name: 'Accept predicted name for ada.lovelace@example.org' }));
    const adaRow = within(review).getByText('ada.lovelace@example.org').closest('li')!;
    expect(within(adaRow).getByText('Accepted')).toBeTruthy();

    // Clear Grace's name, then restore it, then clear it again.
    await user.click(within(review).getByRole('button', { name: 'Clear name for grace.hopper@example.org' }));
    expect(graceFirst.value).toBe('');
    expect(graceLast.value).toBe('');
    await user.click(within(review).getByRole('button', { name: 'Restore predicted name for grace.hopper@example.org' }));
    expect(graceFirst.value).toBe('Grace');
    expect(graceLast.value).toBe('Hopper');
    await user.click(within(review).getByRole('button', { name: 'Clear name for grace.hopper@example.org' }));

    // Edit info@example.org's name manually.
    await user.type(infoFirst, 'Info');
    const infoLast = within(review).getByLabelText<HTMLInputElement>('Last name for info@example.org');
    await user.type(infoLast, 'Desk');

    // Submit and verify the exact recipients payload.
    await user.click(screen.getByRole('button', { name: 'Send 3 invites' }));
    await waitFor(() => expect(inviteMany).toHaveBeenCalledTimes(1));

    const submitted = inviteMany.mock.calls[0]![1];
    const rawRecipients = submitted.get('recipients');
    const recipients = JSON.parse(typeof rawRecipients === 'string' ? rawRecipients : '[]') as Array<{
      email: string;
      firstName: string;
      lastName: string;
    }>;
    expect(recipients).toEqual([
      { email: 'ada.lovelace@example.org', firstName: 'Ada', lastName: 'Lovelace' },
      { email: 'grace.hopper@example.org', firstName: '', lastName: '' },
      { email: 'info@example.org', firstName: 'Info', lastName: 'Desk' },
    ]);
  });

  it('supports Clear all names and Accept all predictions batch controls', async () => {
    const user = userEvent.setup();
    render(
      h(PeopleWorkspace, {
        viewer: { sub: 'o-1', groups: ['owner'], capabilities: ['people.read', 'people.manage'] },
        people: PEOPLE,
        accessRequests: { state: 'off' },
        actions: { invite: vi.fn<FormAction>(), inviteMany: vi.fn<FormAction>() },
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Invite several' }));
    const textarea = screen.getByLabelText(/Email addresses/i);
    await user.type(textarea, 'ada.lovelace@example.org, grace.hopper@example.org');
    await user.click(screen.getByRole('button', { name: /Add & predict names/i }));

    const review = screen.getByRole('region', { name: 'Review recipients and predicted names' });
    await user.click(within(review).getByRole('button', { name: 'Accept all predictions' }));
    expect(within(review).getAllByText('Accepted')).toHaveLength(2);
    expect(within(review).queryByRole('button', { name: 'Accept all predictions' })).toBeNull();

    await user.click(within(review).getByRole('button', { name: 'Clear all names' }));
    expect(within(review).getByLabelText<HTMLInputElement>('First name for ada.lovelace@example.org').value).toBe('');
    expect(within(review).getByLabelText<HTMLInputElement>('Last name for grace.hopper@example.org').value).toBe('');
  });
});
