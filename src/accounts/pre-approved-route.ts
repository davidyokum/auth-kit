/**
 * Pre-approved (eligible) sign-in provisioning route (`PRE_APPROVED_SIGN_IN_PATH`):
 * Called by `SignIn` right before `requestEmailCode(email)`. If the address is on the admin's
 * pre-approved list and has no Cognito account yet, it silently provisions the passwordless account
 * with their saved name and role, claims them from the pre-approved list, and logs an audit row.
 *
 * Parity (ADR 0018): unknown, unapproved, and pre-approved addresses all get the exact same
 * `200 { ok: true }` response after the response-time floor, so callers cannot enumerate who is
 * pre-approved.
 */
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { emailOf, record } from '../admin/action-kit.js';
import { type AuditLogStore, runAudited } from '../admin/audit.js';
import { ACCOUNT_AUDIT_ACTIONS, PRE_APPROVED_ACTOR } from '../admin/audit-actions.js';
import { describeAwsError } from '../admin/aws-errors.js';
import { CognitoAdmin } from '../admin/cognito-admin.js';
import type { EligiblePeopleStore } from '../admin/eligible-people.js';
import { MEMBER_ROLE } from '../admin/guardrails.js';
import { createInvitedAccount, INVITE_CALLS, removeInvitedAccount } from '../admin/invite-core.js';
import { createQuotaLimiter, type QuotaLimiterOptions, realSleep, type Sleep } from '../admin/quota.js';
import { rateLimitAddress } from '../shared/account-creation.js';
import type { RateLimitRule } from '../shared/policy.js';
import { type RequestFacts, forwardedForClientIp } from './routes.js';
import { type RateLimitStore, rateLimitKey } from './stores.js';

export { PRE_APPROVED_SIGN_IN_PATH } from '../shared/pre-approved.js';

const MAX_BODY_BYTES = 4096;
const DEFAULT_FLOOR_MS = 350;
const DEFAULT_RULES = {
  perAddress: { limit: 10, windowMinutes: 60 },
  perIp: { limit: 30, windowMinutes: 60 },
} as const;

export interface PreApprovedSignInRouteConfig {
  eligible: EligiblePeopleStore;
  pool: { userPoolId: string; region?: string };
  auditLog: AuditLogStore;
  rateLimits: RateLimitStore;
  allowedOrigins?: readonly string[];
  clientIp?: (request: Request) => string | undefined;
  minimumResponseMs?: number;
  rateLimitRules?: Partial<Record<'perAddress' | 'perIp', RateLimitRule>>;
  cognito?: CognitoIdentityProviderClient;
  quota?: QuotaLimiterOptions;
  now?: () => number;
  sleep?: Sleep;
  onError?: (error: unknown, context: string) => void;
}

export type PreApprovedSignInBody =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: string; readonly error: string; readonly retryAfterSeconds?: number };

export interface PreApprovedSignInResult {
  readonly status: 200 | 400 | 403 | 405 | 413 | 415 | 429 | 503;
  readonly body: PreApprovedSignInBody;
}

export interface PreApprovedSignInRoute {
  POST(request: Request): Promise<Response>;
  handlePrepare(input: unknown, facts?: RequestFacts): Promise<PreApprovedSignInResult>;
}

const ok = (): PreApprovedSignInResult => ({ status: 200, body: { ok: true } });
const refuse = (
  status: PreApprovedSignInResult['status'],
  body: Extract<PreApprovedSignInBody, { ok: false }>,
): PreApprovedSignInResult => ({ status, body });

export function createPreApprovedSignInRoute(config: PreApprovedSignInRouteConfig): PreApprovedSignInRoute {
  if (!config.eligible) throw new Error('auth-kit: createPreApprovedSignInRoute needs eligible (createEligiblePeopleStore).');
  if (!config.pool?.userPoolId) throw new Error('auth-kit: createPreApprovedSignInRoute needs pool.userPoolId.');
  if (!config.auditLog) throw new Error('auth-kit: createPreApprovedSignInRoute needs auditLog.');
  if (!config.rateLimits) throw new Error('auth-kit: createPreApprovedSignInRoute needs rateLimits.');

  const allowedOrigins = config.allowedOrigins ? new Set(config.allowedOrigins) : null;
  const clientIp = config.clientIp ?? forwardedForClientIp();
  const floor = config.minimumResponseMs ?? DEFAULT_FLOOR_MS;
  const rules = { ...DEFAULT_RULES, ...config.rateLimitRules };
  const now = config.now ?? Date.now;
  const sleep = config.sleep ?? realSleep;
  const region = config.pool.region ?? config.pool.userPoolId.split('_')[0];
  let client = config.cognito;
  let admin: CognitoAdmin | undefined;
  const cognito = () =>
    (admin ??= new CognitoAdmin(
      (client ??= new CognitoIdentityProviderClient({ region, maxAttempts: 1 })),
      config.pool.userPoolId,
      createQuotaLimiter({ ...(config.sleep !== undefined && { sleep: config.sleep }), ...config.quota }),
    ));
  const report = (error: unknown, context: string) => {
    try {
      config.onError?.(error, context);
    } catch {
      // Ignore error hook failures.
    }
  };

  async function floored(started: number, work: () => Promise<PreApprovedSignInResult>): Promise<PreApprovedSignInResult> {
    let result: PreApprovedSignInResult;
    try {
      result = await work();
    } catch (error) {
      report(error, 'pre-approved: unexpected error');
      result = refuse(503, { ok: false, code: 'unavailable', error: 'We couldn’t check this request just now.' });
    }
    const wait = floor - (now() - started);
    if (wait > 0) await sleep(wait);
    return result;
  }

  async function prepareUnfloored(input: unknown, facts: RequestFacts): Promise<PreApprovedSignInResult> {
    let email: string;
    try {
      const raw = record(input);
      email = emailOf(raw.email);
    } catch {
      return refuse(400, { ok: false, code: 'invalid', error: 'Enter a full email address.' });
    }

    const at = new Date(now());
    try {
      const [addr, ipRes] = await Promise.all([
        config.rateLimits.hit(rateLimitKey('pre-approved:address', rateLimitAddress(email)), rules.perAddress, at),
        facts.ip ? config.rateLimits.hit(rateLimitKey('pre-approved:ip', facts.ip), rules.perIp, at) : Promise.resolve(null),
      ]);
      const over = [addr, ipRes].find((r) => r !== null && !r.allowed);
      if (over) {
        return refuse(429, {
          ok: false,
          code: 'rate_limited',
          error: 'Too many attempts. Try again in a minute.',
          retryAfterSeconds: over.retryAfterSeconds,
        });
      }
    } catch (error) {
      report(error, 'pre-approved: rate limit');
      return refuse(503, { ok: false, code: 'unavailable', error: 'We couldn’t check this request just now.' });
    }

    const eligible = await config.eligible.get(email);
    if (!eligible) return ok();

    let existing;
    try {
      existing = await cognito().findByEmail(email);
    } catch (error) {
      report(error, 'pre-approved: lookup');
      return refuse(503, { ok: false, code: 'unavailable', error: 'We couldn’t check this request just now.' });
    }

    if (existing) {
      try {
        await config.eligible.claim({ email, actor: PRE_APPROVED_ACTOR, now: at });
      } catch (error) {
        report(error, 'pre-approved: claim existing');
      }
      return ok();
    }

    const fullName = [eligible.firstName, eligible.lastName].filter(Boolean).join(' ') || undefined;
    const role = eligible.role || MEMBER_ROLE;
    const run = await runAudited(
      config.auditLog,
      {
        intent: {
          actor: PRE_APPROVED_ACTOR,
          action: ACCOUNT_AUDIT_ACTIONS.eligibleClaim,
          target: { email },
          before: null,
          after: { email, ...(fullName !== undefined && { name: fullName }), role, status: 'provisioned' },
          calls: role !== MEMBER_ROLE ? [INVITE_CALLS.createAccount, `AdminAddUserToGroup ${role}`] : [INVITE_CALLS.createAccount],
          ...(facts.requestId !== undefined && { requestId: facts.requestId }),
          ...((facts.ip ?? facts.userAgent) !== undefined && {
            context: { ...(facts.ip !== undefined && { ip: facts.ip }), ...(facts.userAgent !== undefined && { userAgent: facts.userAgent }) },
          }),
        },
        run: async (steps) => {
          const created = await createInvitedAccount(steps, cognito(), {
            email,
            ...(fullName !== undefined && { name: fullName }),
            mode: 'emailed-code',
          });
          if (role !== MEMBER_ROLE) {
            try {
              await steps.call(`AdminAddUserToGroup ${role}`, () => cognito().addToGroup(created.username, role));
            } catch (error) {
              await removeInvitedAccount(steps, cognito(), created);
              throw error;
            }
          }
          return {
            value: created,
            target: { sub: created.sub, email },
            after: {
              email,
              ...(fullName !== undefined && { name: fullName }),
              role,
              status: 'provisioned',
              createdAt: created.createdAt.toISOString(),
            },
          };
        },
      },
      config.sleep ? { sleep: config.sleep } : {},
    );

    if (run.kind === 'done' || (run.kind === 'failed' && (run.error as { name?: string }).name === 'UsernameExistsException')) {
      try {
        await config.eligible.claim({ email, actor: PRE_APPROVED_ACTOR, now: at });
      } catch (error) {
        report(error, 'pre-approved: claim after provision');
      }
      return ok();
    }

    report(run.error, run.kind === 'not-started' ? 'pre-approved: audit intent' : `pre-approved: ${describeAwsError(run.error)}`);
    return refuse(503, { ok: false, code: 'unavailable', error: 'We couldn’t check this request just now.' });
  }

  return {
    handlePrepare: (input, facts = {}) => floored(now(), () => prepareUnfloored(input, facts)),

    async POST(request) {
      const started = now();
      const headers = (result: PreApprovedSignInResult, extra: Record<string, string> = {}) => ({
        'cache-control': 'no-store',
        ...extra,
        ...(result.status === 429 && result.body.ok === false && result.body.retryAfterSeconds !== undefined && {
          'retry-after': String(result.body.retryAfterSeconds),
        }),
      });
      const early = async (result: PreApprovedSignInResult, extra: Record<string, string> = {}) => {
        const done = await floored(started, () => Promise.resolve(result));
        return Response.json(done.body, { status: done.status, headers: headers(done, extra) });
      };

      if (request.method !== 'POST') return early(refuse(405, { ok: false, code: 'invalid', error: 'Use POST.' }), { allow: 'POST' });
      if (allowedOrigins) {
        const origin = request.headers.get('origin');
        if (!origin || !allowedOrigins.has(origin)) {
          return early(refuse(403, { ok: false, code: 'origin', error: 'This only works on the site itself.' }));
        }
      }
      if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) {
        return early(refuse(415, { ok: false, code: 'invalid', error: 'Send JSON.' }));
      }
      if (Number(request.headers.get('content-length') ?? '0') > MAX_BODY_BYTES) {
        return early(refuse(413, { ok: false, code: 'invalid', error: 'That request is too large.' }));
      }

      let input: unknown;
      try {
        const body = await request.text();
        if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
          return early(refuse(413, { ok: false, code: 'invalid', error: 'That request is too large.' }));
        }
        input = JSON.parse(body);
      } catch {
        return early(refuse(400, { ok: false, code: 'invalid', error: 'That request is invalid.' }));
      }

      let ip: string | undefined;
      try {
        ip = clientIp(request);
      } catch (error) {
        report(error, 'pre-approved: clientIp');
      }
      const requestId = request.headers.get('x-amzn-trace-id') ?? request.headers.get('x-request-id') ?? globalThis.crypto.randomUUID();
      const userAgent = request.headers.get('user-agent')?.slice(0, 256);
      const facts: RequestFacts = { ...(ip !== undefined && { ip }), ...(userAgent !== undefined && { userAgent }), requestId };
      const result = await floored(started, () => prepareUnfloored(input, facts));
      return Response.json(result.body, { status: result.status, headers: headers(result) });
    },
  };
}
