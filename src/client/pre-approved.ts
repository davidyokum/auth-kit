/**
 * Client-side pre-approved sign-in preparation: right before `SignIn` requests an emailed code, it
 * asks the site's `/api/auth-kit/pre-approved` route to provision the account if that address was
 * pre-approved by an admin. Errors are swallowed so sign-in falls back cleanly and maintains parity.
 */
import { PRE_APPROVED_SIGN_IN_PATH } from '../shared/pre-approved.js';
import { hrefOr } from './href.js';

export type PreApprovedSignIn = { readonly url?: string; readonly fetch?: typeof fetch } | boolean;

export function resolvePreApproved(
  setting: PreApprovedSignIn | undefined,
  label: string,
): { url: string; fetch?: typeof fetch } | null {
  if (!setting) return null;
  if (setting === true) return { url: PRE_APPROVED_SIGN_IN_PATH };
  return {
    url: hrefOr(`${label} preApproved.url`, setting.url, PRE_APPROVED_SIGN_IN_PATH),
    ...(setting.fetch !== undefined && { fetch: setting.fetch }),
  };
}

const TIMEOUT_MS = 6000;

export async function preparePreApprovedSignIn(
  config: { url: string; fetch?: typeof fetch } | null,
  email: string,
): Promise<void> {
  if (!config) return;
  const trimmed = email.trim();
  if (!trimmed) return;
  const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : undefined;
  try {
    await (config.fetch ?? fetch)(config.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: trimmed }),
      credentials: 'same-origin',
      ...(controller && { signal: controller.signal }),
    });
  } catch {
    // Non-fatal: sign-in proceeds with normal Cognito parity handling.
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
