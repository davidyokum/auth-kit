/**
 * Live Email Studio catalog generator (`auth-kit/admin`).
 *
 * Builds previews for every transactional, security notice, and owner-alert email directly from
 * `auth-kit`'s actual pure email builders so Settings & Emails previews can never drift from sent
 * emails. Zero DOM or AWS SDK runtime dependencies — safe on server or in tests.
 */
import type { AccountCreationMode } from '../shared/account-creation.js';
import type { SignInMode } from '../shared/sign-in-mode.js';
import {
  accessRequestDigestEmail,
  accountDeletedEmail,
  confirmNewEmailEmail,
  emailChangedEmail,
  footerLine,
  inviteEmail,
  passkeyAddedEmail,
  passwordChangedEmail,
  requestDeclinedEmail,
  safeLine,
  signInCodeEmail,
  signUpCodeEmail,
  type EmailSite,
  type RenderedEmail,
} from '../shared/emails.js';
import {
  renderOwnershipTransferEmail,
  renderSignInHelpChangedEmail,
  renderSuperadminGrantEmail,
} from './mailer.js';
import type { AuthTheme, ThemeFamily } from '../themes/index.js';

export type AdminEmailCategory = 'invitations' | 'codes' | 'account-notices' | 'admin-alerts';

export interface AdminEmailPreviewSpec {
  readonly id: string;
  readonly name: string;
  readonly category: AdminEmailCategory;
  readonly trigger: string;
  readonly subject: string;
  readonly preheader: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly steps?: readonly string[];
  readonly code?: string;
  readonly safeLine?: string;
  readonly ctaUrl?: string;
  readonly footer: string;
  readonly text: string;
  readonly editableWelcomeNote?: boolean;
}

export interface EmailCatalogInput {
  readonly siteName: string;
  readonly helpEmail: string;
  readonly signInUrl: string;
  readonly welcomeNote?: string | null;
  readonly theme?: AuthTheme | ThemeFamily;
  readonly signInMode?: SignInMode;
  readonly accountCreation?: AccountCreationMode;
}

function previewCardParts(
  email: RenderedEmail,
  opts: {
    id: string;
    name: string;
    category: AdminEmailCategory;
    trigger: string;
    footer: string;
    ctaUrl?: string;
    code?: string;
    safeNote?: string;
    editableWelcomeNote?: boolean;
  },
): AdminEmailPreviewSpec {
  const blocks = email.text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  const heading = blocks[0] ?? opts.name;
  const bodyBlocks = blocks.slice(1).filter((b) => b !== opts.footer && b !== opts.safeNote && b !== opts.code);

  const stepsBlock = bodyBlocks.find((b) => /^\d+\.\s/m.test(b));
  const steps = stepsBlock
    ? stepsBlock
        .split('\n')
        .filter((l) => /^\d+\.\s/.test(l))
        .map((l) => l.replace(/^\d+\.\s*/, '').trim())
    : undefined;
  const paragraphs = bodyBlocks.filter((b) => b !== stepsBlock);

  return {
    id: opts.id,
    name: opts.name,
    category: opts.category,
    trigger: opts.trigger,
    subject: email.subject,
    preheader: email.preheader ?? '',
    heading,
    paragraphs,
    ...(steps !== undefined && { steps }),
    ...(opts.code !== undefined && { code: opts.code }),
    ...(opts.safeNote !== undefined && { safeLine: opts.safeNote }),
    ...(opts.ctaUrl !== undefined && { ctaUrl: opts.ctaUrl }),
    footer: opts.footer,
    text: email.text,
    ...(opts.editableWelcomeNote === true && { editableWelcomeNote: true }),
  };
}

/**
 * Generates the live Email Studio catalog for Admin → Settings & Emails from `auth-kit`'s actual
 * email builders. Filtered cleanly to the modes the site uses.
 */
export function buildAdminEmailCatalog(input: EmailCatalogInput): readonly AdminEmailPreviewSpec[] {
  const site: EmailSite = {
    siteName: input.siteName,
    helpEmail: input.helpEmail,
    signInUrl: input.signInUrl,
    ...(input.theme !== undefined && { theme: input.theme }),
  };
  const domain = (() => {
    try {
      return new URL(input.signInUrl).host;
    } catch {
      return input.signInUrl;
    }
  })();
  const footer = footerLine(site);
  const safeNote = safeLine(domain, input.siteName);
  const sampleDate = new Date('2026-10-23T17:00:00.000Z');
  const expiresAt = new Date(sampleDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  const signInMode = input.signInMode ?? 'full';
  const alertSite = { helpEmail: input.helpEmail, signInUrl: input.signInUrl, ...(input.theme !== undefined && { theme: input.theme }) };

  const invite = inviteEmail(site, {
    email: 'colleague@example.org',
    expiresAt,
    invitedBy: { name: 'Alex Jordan' },
    roleLabel: 'Member',
    signInMode,
    ...(input.welcomeNote ? { welcomeNote: input.welcomeNote } : {}),
  });

  const sampleCode = '48219034';
  const signInCode = signInCodeEmail(site, { code: sampleCode, codeLifetimeMinutes: 10 });
  const signUpCode = signUpCodeEmail(site, { code: sampleCode, codeLifetimeMinutes: 10 });
  const passkeyAdded = passkeyAddedEmail(site, { at: sampleDate });
  const passwordChanged = passwordChangedEmail(site, { at: sampleDate });
  const emailChanged = emailChangedEmail(site, { newEmail: 'alex.new@example.org', at: sampleDate });
  const accountDeleted = accountDeletedEmail(site, {
    email: 'member@example.org',
    at: sampleDate,
    comeBack: input.accountCreation === 'domains' || input.accountCreation === 'open' ? 'sign-up' : 'invite',
  });
  const declined = requestDeclinedEmail(site, {
    requestedAt: sampleDate,
    note: 'Please use your organization email address when requesting access.',
  });
  const digest = accessRequestDigestEmail(site, {
    peopleUrl: `${input.signInUrl.replace(/\/sign-in.*$/, '')}/admin/people`,
    requests: [
      {
        name: 'Jordan Taylor',
        email: 'jordan@example.org',
        reason: 'Needs access to review Q3 budgets.',
        requestedAt: sampleDate,
        expiresAt: new Date(sampleDate.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
    ],
  });
  const grantAlert = renderSuperadminGrantEmail(
    {
      siteName: input.siteName,
      owners: [{ sub: 'owner-1', email: 'owner@example.org' }],
      grantedTo: { sub: 'admin-2', email: 'admin@example.org', name: 'Jordan Lee' },
      grantedBy: { sub: 'owner-1', email: 'owner@example.org' },
      via: 'changeRole',
      reason: 'Delegated site governance.',
      at: sampleDate,
    },
    alertSite,
  );
  const transferAlert = renderOwnershipTransferEmail(
    {
      siteName: input.siteName,
      previousOwner: { sub: 'owner-1', email: 'owner1@example.org' },
      newOwner: { sub: 'owner-2', email: 'owner2@example.org' },
      reason: 'Scheduled ownership transition.',
      at: sampleDate,
    },
    alertSite,
  );
  const helpAlert = renderSignInHelpChangedEmail(
    {
      siteName: input.siteName,
      owners: [{ sub: 'owner-1', email: 'owner@example.org' }],
      changedBy: { sub: 'admin-2', email: 'admin@example.org' },
      from: 'support@example.org',
      to: input.helpEmail || 'help@example.org',
      reverted: false,
      reason: 'Routed sign-in questions to our shared desk.',
      at: sampleDate,
    },
    alertSite,
  );

  const originBase = input.signInUrl.replace(/\/sign-in.*$/, '');

  const catalog: AdminEmailPreviewSpec[] = [
    previewCardParts(invite, {
      id: 'invite',
      name: 'Account invitation',
      category: 'invitations',
      trigger: 'Sent when an administrator invites someone or approves an access request.',
      footer,
      ctaUrl: `${input.signInUrl}?first=1`,
      editableWelcomeNote: true,
    }),
    previewCardParts(signInCode, {
      id: 'sign-in-code',
      name: 'Emailed sign-in code',
      category: 'codes',
      trigger: 'Sent via Cognito when a user signs in with an emailed 8-digit code.',
      footer,
      code: sampleCode,
      safeNote,
    }),
    ...(input.accountCreation === 'domains' || input.accountCreation === 'open'
      ? [
          previewCardParts(signUpCode, {
            id: 'sign-up-code',
            name: 'Self sign-up code',
            category: 'codes',
            trigger: 'Sent when a visitor starts self-service sign-up on Sign up.',
            footer,
            code: sampleCode,
            safeNote,
          }),
        ]
      : []),
    ...(input.accountCreation === 'request' || input.accountCreation === 'domains'
      ? [
          previewCardParts(digest, {
            id: 'request-digest',
            name: 'Daily access-request digest',
            category: 'admin-alerts',
            trigger: 'Sent daily when access requests are waiting in Admin → People.',
            footer,
          }),
          previewCardParts(declined, {
            id: 'request-declined',
            name: 'Access request declined',
            category: 'invitations',
            trigger: 'Sent if an admin declines a request on sites with decline notices enabled.',
            footer,
          }),
        ]
      : []),
    ...(signInMode === 'full'
      ? [
          previewCardParts(passkeyAdded, {
            id: 'passkey-added',
            name: 'Passkey added notice',
            category: 'account-notices',
            trigger: 'Sent automatically after someone saves a passkey on My account.',
            footer,
            safeNote,
          }),
          previewCardParts(passwordChanged, {
            id: 'password-changed',
            name: 'Password changed notice',
            category: 'account-notices',
            trigger: 'Sent automatically after someone changes their password.',
            footer,
            safeNote,
          }),
        ]
      : []),
    previewCardParts(emailChanged, {
      id: 'email-changed',
      name: 'Email address changed notice',
      category: 'account-notices',
      trigger: 'Sent to the previous address when a member updates their email.',
      footer,
    }),
    previewCardParts(confirmNewEmailEmail(site, { code: sampleCode }), {
      id: 'confirm-new-email',
      name: 'Confirm new email code',
      category: 'codes',
      trigger: 'Sent to the new address to verify an email change before it takes effect.',
      footer,
      code: sampleCode,
      safeNote,
    }),
    previewCardParts(accountDeleted, {
      id: 'account-deleted',
      name: 'Account deleted notice',
      category: 'account-notices',
      trigger: 'Sent to the closed account’s address when deleted by the user or an admin.',
      footer,
    }),
    previewCardParts(grantAlert, {
      id: 'superadmin-grant',
      name: 'Super admin grant owner alert',
      category: 'admin-alerts',
      trigger: 'Required owner alert when Super admin access is granted. Rollback fires if delivery fails.',
      footer,
    }),
    previewCardParts(transferAlert, {
      id: 'ownership-transfer',
      name: 'Ownership transfer notice',
      category: 'admin-alerts',
      trigger: 'Sent to both outgoing and incoming owners on Transfer ownership.',
      footer,
    }),
    previewCardParts(helpAlert, {
      id: 'help-address-changed',
      name: 'Sign-in help address changed',
      category: 'admin-alerts',
      trigger: 'Sent to the Owner and all Super admins whenever Settings → Sign-in help changes.',
      footer,
      ctaUrl: `${originBase}/admin/settings`,
    }),
  ];

  return catalog;
}
