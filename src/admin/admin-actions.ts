/**
 * Ready-to-bind Admin Mode server action builders (`auth-kit/admin`).
 *
 * Eliminates repetitive boilerplate across sites for:
 * - Directory profile updates (`saveProfile` by admins, `saveOwnProfile` by members on `/account`)
 * - Guarded Role Policy saves + Custom Role assignments (`saveRolePolicy`, `assignCustomRole`)
 * - Settings & Email Studio actions (`saveWelcomeNote`, `resetWelcomeNote`, `sendTestEmail`)
 */
import type { SignInHelpActions } from '../accounts/sign-in-help.js';
import { SettingConflictError } from '../accounts/stores.js';
import type { ServerAuth } from '../server/auth.js';
import { AuthError, StepUpRequiredError } from '../server/errors.js';
import type { SignInMode } from '../shared/sign-in-mode.js';
import type { AccountCreationMode } from '../shared/account-creation.js';
import {
  cleanProfileText,
  type ActionResult,
  type FormAction,
} from '../shared/admin-types.js';
import { renderEmail } from '../shared/emails.js';
import type { AuthTheme, ThemeFamily } from '../themes/index.js';
import { ACCOUNT_AUDIT_ACTIONS } from './audit-actions.js';
import { recordChange, type AuditLogStore } from './audit.js';
import type { DirectoryProfileStore } from './directory-store.js';
import { buildAdminEmailCatalog } from './email-catalog.js';
import type { EmailSender } from './mailer.js';
import {
  parseStoredRolePolicy,
  type RolePolicyCatalog,
  type SiteSettingsRolePolicyStore,
} from './role-policy.js';
import type { InviteWelcomeStore } from './directory-store.js';

function mapActionError(error: unknown, fallback: string): ActionResult {
  if (error instanceof StepUpRequiredError) {
    return {
      ok: false,
      code: 'step_up_required',
      error: error.message,
      changed: 'nothing',
      maxAgeSeconds: 300,
    };
  }
  if (error instanceof AuthError) {
    const code =
      error.status === 401
        ? 'unauthenticated'
        : error.status === 403
          ? 'forbidden'
          : 'unavailable';
    return { ok: false, code, error: error.message, changed: 'nothing' };
  }
  if (error instanceof SettingConflictError) {
    return {
      ok: false,
      code: 'stale',
      error: 'Someone else saved an update after this page loaded. Reload and try again.',
      changed: 'nothing',
    };
  }
  return {
    ok: false,
    code: 'failed',
    error: error instanceof Error ? error.message : fallback,
    changed: 'nothing',
  };
}

function field(data: FormData, key: string): string {
  const v = data.get(key);
  return typeof v === 'string' ? v : '';
}

export interface DirectoryAdminActionsConfig<G extends string = string, C extends string = string> {
  auth: ServerAuth<G, C>;
  profiles: DirectoryProfileStore;
  rolePolicy?: SiteSettingsRolePolicyStore;
  catalog?: RolePolicyCatalog;
  peopleCapability?: C;
  policyCapability?: C;
}

export interface DirectoryAdminActions {
  /** Updates any member's directory profile (`people.manage`, live). */
  saveProfile: FormAction;
  /** Updates the signed-in user's own profile & avatar (`auth.requireUser()`). */
  saveOwnProfile(input: {
    firstName: string;
    lastName: string;
    title: string;
    avatarDataUrl?: string | null;
    removeAvatar?: boolean;
  }): Promise<ActionResult>;
  /** Saves Role Builder overrides and custom roles (`settings.security`, live + recentSignIn). */
  saveRolePolicy: FormAction;
  /** Assigns or clears a custom role slug for a member (`people.manage`, live). */
  assignCustomRole: FormAction;
  forms: {
    saveProfile: FormAction;
    saveOwnProfile: FormAction;
    saveRolePolicy: FormAction;
    assignCustomRole: FormAction;
  };
}

export function createDirectoryAdminActions<G extends string = string, C extends string = string>(
  config: DirectoryAdminActionsConfig<G, C>,
): DirectoryAdminActions {
  const peopleCap = (config.peopleCapability ?? 'people.manage') as C;
  const policyCap = (config.policyCapability ?? 'settings.security') as C;

  const saveProfile: FormAction = async (_prev, data) => {
    let actorUser;
    try {
      actorUser = await config.auth.requireCan(peopleCap, { live: true });
    } catch (err) {
      return mapActionError(err, 'Permission denied.');
    }
    const sub = field(data, 'sub').trim();
    if (!sub) return { ok: false, code: 'invalid', error: 'Missing account identifier.', changed: 'nothing' };
    const email = field(data, 'email').trim() || undefined;
    const avatarDataUrl = field(data, 'avatarDataUrl') || undefined;
    const removeAvatar = field(data, 'removeAvatar') === 'true' || field(data, 'removeAvatar') === 'on';

    try {
      await config.profiles.setProfile({
        sub,
        ...(email !== undefined && { email }),
        firstName: field(data, 'firstName'),
        lastName: field(data, 'lastName'),
        title: field(data, 'title'),
        ...(avatarDataUrl !== undefined && { avatarDataUrl }),
        ...(removeAvatar && { removeAvatar: true }),
        actor: {
          sub: actorUser.sub,
          ...(actorUser.profile?.email !== undefined && { email: actorUser.profile.email }),
        },
      });
      return { ok: true, message: 'Saved directory profile.', subject: { sub, ...(email !== undefined && { email }) } };
    } catch (err) {
      return mapActionError(err, 'Could not save directory profile.');
    }
  };

  async function saveOwnProfile(input: {
    firstName: string;
    lastName: string;
    title: string;
    avatarDataUrl?: string | null;
    removeAvatar?: boolean;
  }): Promise<ActionResult> {
    let user;
    try {
      user = await config.auth.requireUser();
    } catch (err) {
      return mapActionError(err, 'Sign in required.');
    }
    const firstName = cleanProfileText(input.firstName, 80);
    if (!firstName) {
      return { ok: false, code: 'invalid', error: 'Enter your first name before saving.', changed: 'nothing' };
    }
    const email = cleanProfileText(user.profile?.email, 254).toLowerCase() || undefined;
    try {
      await config.profiles.setOwnProfile({
        sub: user.sub,
        ...(email !== undefined && { email }),
        firstName,
        lastName: cleanProfileText(input.lastName, 80),
        title: cleanProfileText(input.title, 120),
        ...(input.avatarDataUrl !== undefined && { avatarDataUrl: input.avatarDataUrl }),
        ...(input.removeAvatar && { removeAvatar: true }),
        actor: { sub: user.sub, ...(email !== undefined && { email }) },
      });
      return { ok: true, message: 'Profile saved.', subject: { sub: user.sub, ...(email !== undefined && { email }) } };
    } catch (err) {
      return mapActionError(err, 'Could not save your profile.');
    }
  }

  const saveOwnProfileForm: FormAction = async (_prev, data) =>
    saveOwnProfile({
      firstName: field(data, 'firstName'),
      lastName: field(data, 'lastName'),
      title: field(data, 'title'),
      ...(field(data, 'avatarDataUrl') ? { avatarDataUrl: field(data, 'avatarDataUrl') } : {}),
      ...(field(data, 'removeAvatar') === 'true' ? { removeAvatar: true } : {}),
    });

  const saveRolePolicy: FormAction = async (_prev, data) => {
    if (!config.rolePolicy || !config.catalog) {
      return { ok: false, code: 'unavailable', error: 'Role policy store is not configured.', changed: 'nothing' };
    }
    let actorUser;
    try {
      actorUser = await config.auth.requireCan(policyCap, { live: true, recentSignIn: true });
    } catch (err) {
      return mapActionError(err, 'Only Administrators with a recent sign-in may change the role policy.');
    }
    const rawPolicy = field(data, 'policyJson');
    const expectedVersion = Number.parseInt(field(data, 'expectedVersion'), 10);
    const reason = field(data, 'reason').trim();
    if (!rawPolicy || !Number.isFinite(expectedVersion)) {
      return { ok: false, code: 'invalid', error: 'Malformed role policy submission.', changed: 'nothing' };
    }
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawPolicy);
    } catch {
      return { ok: false, code: 'invalid', error: 'Malformed role policy JSON.', changed: 'nothing' };
    }
    const draft = parseStoredRolePolicy(config.catalog, parsedRaw);
    try {
      await config.rolePolicy.save({
        draft,
        expectedVersion,
        reason,
        actor: {
          sub: actorUser.sub,
          ...(actorUser.profile?.email !== undefined && { email: actorUser.profile.email }),
        },
      });
      return { ok: true, message: 'Saved Role Builder policy.' };
    } catch (err) {
      return mapActionError(err, 'Could not save role policy.');
    }
  };

  const assignCustomRole: FormAction = async (_prev, data) => {
    if (!config.rolePolicy) {
      return { ok: false, code: 'unavailable', error: 'Role policy store is not configured.', changed: 'nothing' };
    }
    let actorUser;
    try {
      actorUser = await config.auth.requireCan(peopleCap, { live: true });
    } catch (err) {
      return mapActionError(err, 'Permission denied.');
    }
    const sub = field(data, 'sub').trim();
    const targetEmail = field(data, 'email').trim() || undefined;
    const customRoleId = field(data, 'customRoleId').trim() || null;
    const reason = field(data, 'reason').trim() || undefined;
    if (!sub) return { ok: false, code: 'invalid', error: 'Missing account identifier.', changed: 'nothing' };
    if (sub === actorUser.sub) {
      return { ok: false, code: 'refused', error: 'You cannot change your own role.', changed: 'nothing' };
    }
    try {
      await config.rolePolicy.assignCustomRole({
        sub,
        ...(targetEmail !== undefined && { targetEmail }),
        customRoleId,
        ...(reason !== undefined && { reason }),
        actor: {
          sub: actorUser.sub,
          ...(actorUser.profile?.email !== undefined && { email: actorUser.profile.email }),
        },
      });
      return { ok: true, message: customRoleId ? 'Assigned custom role.' : 'Cleared custom role.' };
    } catch (err) {
      return mapActionError(err, 'Could not update custom role assignment.');
    }
  };

  return Object.freeze({
    saveProfile,
    saveOwnProfile,
    saveRolePolicy,
    assignCustomRole,
    forms: Object.freeze({
      saveProfile,
      saveOwnProfile: saveOwnProfileForm,
      saveRolePolicy,
      assignCustomRole,
    }),
  });
}

export interface SettingsAdminActionsConfig<G extends string = string, C extends string = string> {
  auth: ServerAuth<G, C>;
  auditLog: AuditLogStore;
  signInHelpActions: SignInHelpActions;
  inviteWelcome: InviteWelcomeStore;
  siteName: string;
  signInUrl: string;
  helpEmailResolver: () => Promise<string>;
  mailer?: EmailSender;
  theme?: AuthTheme | ThemeFamily;
  signInMode?: SignInMode;
  accountCreation?: AccountCreationMode;
  settingsCapability?: C;
}

export interface SettingsAdminActions {
  setSignInHelp: FormAction;
  clearSignInHelp: FormAction;
  saveWelcomeNote: FormAction;
  resetWelcomeNote: FormAction;
  sendTestEmail: FormAction;
}

/** Unified server actions for Settings & Email Studio. */
export function createSettingsAdminActions<G extends string = string, C extends string = string>(
  config: SettingsAdminActionsConfig<G, C>,
): SettingsAdminActions {
  const cap = (config.settingsCapability ?? 'settings.security') as C;

  const saveWelcomeNote: FormAction = async (_prev, data) => {
    let user;
    try {
      user = await config.auth.requireCan(cap, { live: true, recentSignIn: true });
    } catch (err) {
      return mapActionError(err, 'Permission denied.');
    }
    const note = field(data, 'welcomeNote');
    const expectedVersion = Number.parseInt(field(data, 'version'), 10);
    if (!Number.isFinite(expectedVersion)) {
      return { ok: false, code: 'invalid', error: 'Missing version token.', changed: 'nothing' };
    }
    try {
      const saved = await config.inviteWelcome.save({
        note,
        expectedVersion,
        actor: { sub: user.sub, ...(user.profile?.email !== undefined && { email: user.profile.email }) },
      });
      return {
        ok: true,
        message: saved.note ? 'Saved custom invite welcome paragraph.' : 'Cleared invite welcome override.',
      };
    } catch (err) {
      return mapActionError(err, 'Could not save invite welcome paragraph.');
    }
  };

  const resetWelcomeNote: FormAction = async (_prev, data) => {
    const fd = new FormData();
    fd.set('welcomeNote', '');
    fd.set('version', field(data, 'version'));
    return saveWelcomeNote(null, fd);
  };

  const sendTestEmail: FormAction = async (_prev, data) => {
    let user;
    try {
      user = await config.auth.requireCan(cap, { live: true });
    } catch (err) {
      return mapActionError(err, 'Permission denied.');
    }
    const recipient = cleanProfileText(user.profile?.email, 254).toLowerCase();
    if (!recipient) {
      return { ok: false, code: 'invalid', error: 'Your signed-in session has no email address.', changed: 'nothing' };
    }
    if (!config.mailer) {
      return { ok: false, code: 'unavailable', error: 'Email delivery is not configured in this environment.', changed: 'nothing' };
    }
    const templateId = field(data, 'templateId').trim();
    const welcome = (await config.inviteWelcome.get().catch(() => ({ note: null }))).note;
    const helpEmail = await config.helpEmailResolver();
    const catalog = buildAdminEmailCatalog({
      siteName: config.siteName,
      helpEmail,
      signInUrl: config.signInUrl,
      welcomeNote: welcome,
      ...(config.theme !== undefined && { theme: config.theme }),
      ...(config.signInMode !== undefined && { signInMode: config.signInMode }),
      ...(config.accountCreation !== undefined && { accountCreation: config.accountCreation }),
    });
    const spec = catalog.find((item) => item.id === templateId);
    if (!spec) {
      return { ok: false, code: 'invalid', error: 'Unknown email template.', changed: 'nothing' };
    }
    const rendered = renderEmail({
      site: {
        siteName: config.siteName,
        helpEmail,
        signInUrl: config.signInUrl,
        ...(config.theme !== undefined && { theme: config.theme }),
      },
      subject: `[Test preview] ${spec.subject}`,
      preheader: spec.preheader || spec.subject,
      blocks: [
        { kind: 'heading', text: spec.heading },
        ...spec.paragraphs.map((text) => ({ kind: 'paragraph' as const, parts: [text] })),
        ...(spec.code ? [{ kind: 'code' as const, code: spec.code }] : []),
        ...(spec.steps ? [{ kind: 'steps' as const, title: 'To accept', items: spec.steps.map((s) => [s]) }] : []),
      ],
    });
    try {
      await recordChange(config.auditLog, {
        intent: {
          actor: { sub: user.sub, email: recipient },
          action: ACCOUNT_AUDIT_ACTIONS.testEmailSend,
          target: { email: recipient },
          after: { templateId: spec.id },
        },
        run: async (steps) => {
          await steps.call('SES.sendEmail', () => config.mailer!.sendEmail({ to: [recipient], email: rendered }));
          return { value: true };
        },
      });
      return { ok: true, message: `Sent test “${spec.name}” preview to ${recipient}.` };
    } catch (err) {
      return mapActionError(err, 'Could not send test email.');
    }
  };

  return Object.freeze({
    setSignInHelp: config.signInHelpActions.forms.set,
    clearSignInHelp: config.signInHelpActions.forms.clear,
    saveWelcomeNote,
    resetWelcomeNote,
    sendTestEmail,
  });
}
