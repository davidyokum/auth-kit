/**
 * Pure contract for pre-approved (eligible) people who can self-provision via emailed-code sign-in
 * or be invited in batch later, without starting a 7-day invite expiry timer upfront.
 * Zero imports so client, server, and admin modules can share it cleanly.
 */

export const PRE_APPROVED_SIGN_IN_PATH = '/api/auth-kit/pre-approved' as const;

/** Maximum number of stored pre-approved people in `SiteSettingsTable`. */
export const PRE_APPROVED_MAX_LIST = 500;

export interface EligiblePersonRecord {
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: string;
  readonly addedAt: string;
  readonly addedBySub: string;
  readonly addedByEmail?: string;
}

export type EligiblePeopleMap = Readonly<Record<string, EligiblePersonRecord>>;
