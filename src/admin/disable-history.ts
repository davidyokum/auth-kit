import type { AuditLogStore } from './audit.js';
import { PEOPLE_AUDIT_ACTIONS } from './audit-actions.js';

export interface LastPeopleDisableEvent {
  action: typeof PEOPLE_AUDIT_ACTIONS.disable | typeof PEOPLE_AUDIT_ACTIONS.expireInvite;
  at: Date;
}

/**
 * The newest effective disable event (`people.disable` or `people.expireInvite`) for an account,
 * or `null` if it was re-enabled more recently or has no disable row in the audit log.
 * Walks newest-first up to 10 pages (same bounded scan previously in `people.ts`).
 */
export async function lastPeopleDisableEvent(
  auditLog: AuditLogStore,
  sub: string,
): Promise<LastPeopleDisableEvent | null> {
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const out = await auditLog.list({
      targetSub: sub,
      action: 'people.',
      limit: 100,
      ...(cursor !== undefined && { cursor }),
    });
    for (const e of out.events) {
      if (e.phase !== 'result' || e.outcome === 'failed') continue;
      if (e.action === PEOPLE_AUDIT_ACTIONS.enable) return null;
      if (e.action === PEOPLE_AUDIT_ACTIONS.disable || e.action === PEOPLE_AUDIT_ACTIONS.expireInvite) {
        return { action: e.action, at: new Date(e.at) };
      }
    }
    if (!out.nextCursor) return null;
    cursor = out.nextCursor;
  }
  return null;
}
