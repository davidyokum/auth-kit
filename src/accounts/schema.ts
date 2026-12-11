/**
 * Key layouts for the account-creation tables (ADR 0023) and the site settings table (ADR 0024),
 * shared by the stores and the CDK constructs (`auth-kit/admin/cdk`) so they can't drift. No
 * imports: safe anywhere, the Lambda bundles included.
 *
 * **Access requests** (`AccessRequestTable`): one partition, small by nature.
 *
 * | `pk` | `sk` | Holds |
 * |---|---|---|
 * | `requests` | `request#<id>` | `email`, `name`, `reason` (as typed), `status`, `createdAt`, `expiresAt`, `settledAt`, `settledBy`, and `ttl` |
 * | `requests` | `pending#<sha256 of the address>` | `requestId`, `open`, `expiresAt`, and `ttl`: the one-pending-request-per-address marker |
 *
 * Filing a request is one conditional write of the marker and one of the request, whatever the queue
 * holds, so its cost (and how long it takes) can't grow with the queue. The marker holds no name,
 * reason, or address, only the hash; it closes when the request is settled and goes when it expires.
 *
 * `<id>` starts with the creation time (zero-padded milliseconds), so the partition reads newest
 * first. `ttl` (epoch seconds) is when the whole item goes: 30 days after the request is settled,
 * by an admin or by expiring unanswered after 30 days (`ACCOUNT_CREATION_POLICY`). DynamoDB's TTL
 * deletes lazily, so readers ignore items past it and the daily digest deletes them outright.
 *
 * **Rate limits** (`RateLimitTable`): `pk` = `<route>#<sha256 of the address or IP>#<window start>`,
 * `hits` (a counter), `ttl`. Addresses and IPs are stored only as hashes.
 *
 * **Site settings** (`SiteSettingsTable`): `pk` = `setting`, `sk` = the setting's name, `value`
 * (JSON), `version` (the lock every change checks), `updatedAt`, `updatedBy`, `updatedByEmail`.
 */
export const ACCESS_REQUEST_TABLE_SCHEMA = {
  partitionKey: 'pk',
  sortKey: 'sk',
  partition: 'requests',
  requestPrefix: 'request#',
  markerPrefix: 'pending#',
  ttlAttribute: 'ttl',
  formatVersion: 1,
} as const;

export const RATE_LIMIT_TABLE_SCHEMA = {
  partitionKey: 'pk',
  ttlAttribute: 'ttl',
} as const;

export const SITE_SETTINGS_TABLE_SCHEMA = {
  partitionKey: 'pk',
  sortKey: 'sk',
  partition: 'setting',
  formatVersion: 1,
} as const;

/** The site setting names auth-kit uses. */
export const SITE_SETTING = {
  /** The Super admin's override of the help address (`createSignInHelp`). */
  signInHelp: 'sign-in-help',
  /** Guarded Role Builder overrides and custom roles (`createSiteSettingsRolePolicyStore`, ADR 0031). */
  rolePolicy: 'admin-role-policy',
  /** Optional first name, last name, and title directory metadata per account (`createDirectoryProfileStore`). */
  peopleProfiles: 'admin-people-profiles',
  /** Privacy-safe, throttled first-party usage ledger (`createUsageLedgerStore`). */
  usageLedger: 'admin-usage-ledger',
  /** Optional custom welcome paragraph on outgoing invitation emails (`createInviteWelcomeStore`). */
  inviteWelcomeNote: 'invite-welcome-note',
  /** Operational role upgrade request queue (`createRoleUpgradeRequestStore`). */
  roleUpgradeRequests: 'admin-role-upgrade-requests',
  /** Optional Admin-managed release notes / What's New announcements (`createReleaseNotesStore`). */
  releaseNotes: 'admin-release-notes',
  /** Pre-approved (eligible) people who may self-provision via emailed code or be invited later (`createEligiblePeopleStore`). */
  eligiblePeople: 'admin-eligible-people',
  /** Prefix for cropped headshot binary records (`user-avatar:<24-char-hex-sha256>`). */
  avatarPrefix: 'user-avatar:',
} as const;

const AVATAR_HASH_RE = /^[a-f0-9]{24}$/;

/** Returns the `SiteSettingsTable` sort key (`sk`) for a 24-hex-char avatar SHA-256 hash. */
export function userAvatarSettingKey(hash: string): string {
  if (!AVATAR_HASH_RE.test(hash)) {
    throw new Error('auth-kit: invalid avatar hash.');
  }
  return `${SITE_SETTING.avatarPrefix}${hash}`;
}
