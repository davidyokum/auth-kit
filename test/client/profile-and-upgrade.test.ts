// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AccountProfileCard,
  PersonAvatar,
  RoleUpgradeRequestCard,
  accountProfileStyles,
} from '../../src/client/index.js';

afterEach(() => cleanup());

describe('AccountProfileCard, PersonAvatar, and RoleUpgradeRequestCard', () => {
  it('renders initials when no avatarUrl is set and saves updated profile fields', async () => {
    const onSaveProfile = vi.fn().mockResolvedValue({ ok: true, message: 'Profile saved.' });
    const user = userEvent.setup();
    render(
      h(AccountProfileCard, {
        email: 'ada@example.org',
        roleLabel: 'Member',
        initialFirstName: 'Ada',
        initialLastName: 'Lovelace',
        initialTitle: 'Analyst',
        onSaveProfile,
      }),
    );

    expect(screen.getByText('AL')).toBeTruthy();
    const titleInput = screen.getByLabelText('Title or team (optional)');
    await user.clear(titleInput);
    await user.type(titleInput, 'Principal Analyst');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));

    expect(onSaveProfile).toHaveBeenCalledWith({
      firstName: 'Ada',
      lastName: 'Lovelace',
      title: 'Principal Analyst',
    });
    expect(await screen.findByText('Profile saved.')).toBeTruthy();
  });

  it('validates empty first name before calling onSaveProfile', async () => {
    const onSaveProfile = vi.fn().mockResolvedValue({ ok: true, message: 'Saved' });
    const user = userEvent.setup();
    render(
      h(AccountProfileCard, {
        email: 'ada@example.org',
        roleLabel: 'Member',
        initialFirstName: '',
        initialLastName: '',
        initialTitle: '',
        onSaveProfile,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(onSaveProfile).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('submits and withdraws an operational role upgrade request', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true, message: 'Requested Analyst access.' });
    const onWithdraw = vi.fn().mockResolvedValue({ ok: true, message: 'Withdrew request.' });
    const user = userEvent.setup();

    render(
      h(RoleUpgradeRequestCard, {
        currentRoleLabel: 'Viewer',
        requestableRoles: [{ roleId: 'analyst', label: 'Analyst', description: 'Can edit records.' }],
        onSubmit,
        onWithdraw,
      }),
    );

    await user.type(screen.getByLabelText('What access do you need and why?'), 'Need to update Q3 numbers.');
    await user.click(screen.getByRole('button', { name: 'Request role upgrade' }));
    expect(onSubmit).toHaveBeenCalledWith({
      requestedRoleId: 'analyst',
      reason: 'Need to update Q3 numbers.',
    });
    expect(await screen.findByText('Requested Analyst access.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Withdraw request' }));
    expect(onWithdraw).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Withdrew request.')).toBeTruthy();
  });

  it('renders PersonAvatar img when avatarUrl is provided and includes profile stylesheet rules', () => {
    const { container } = render(h(PersonAvatar, { nameOrEmail: 'Grace Hopper', avatarUrl: 'data:image/png;base64,AA==' }));
    expect(container.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AA==');
    expect(accountProfileStyles).toContain('.ak-profile-card');
  });
});
