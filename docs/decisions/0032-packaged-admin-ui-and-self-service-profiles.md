# ADR 0032: Packaged Admin Mode UI, CSS Exports, Self-Service Profiles, and Role Upgrade Queue

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

ADR 0031 added the backend Admin Mode stores (`createSiteSettingsRolePolicyStore`, `createDirectoryProfileStore`, `createUsageLedgerStore`, `createInviteWelcomeStore`) inside `auth-kit/admin` (`0.1.21-alpha.3`), while the Admin Mode React UI, navigation chrome, role catalog helpers, and CSS were authored in `site-auth-kit-template`. As a result, downstream sites bumping `auth-kit` via Renovate or `npx auth-kit upgrade` did not inherit the upgraded Admin Mode console, custom-role assignments (`assignmentsBySub`), invite welcome-paragraph delivery, self-service profile headshots, or the in-app role-upgrade request queue.

## Decision

1. **Package the full Admin Mode UI and stylesheets inside `auth-kit`.**
   - `auth-kit/admin/ui` now ships `<AdminNav>`, `<OverviewWorkspace>`, `<PeopleWorkspace>`, `<RoleMatrixPanel>`, `<EditRequestsPanel>`, `<ActivityWorkspace>`, `<SettingsEmailsWorkspace>`, and accessible popover/modal primitives (`<AdminSelect>`, `<AdminTabs>`, `<AdminUntilFoundPanel>`, `<AdminSegmentedControl>`, `<AdminModalDialog>`, `<AdminPopoverDisclosure>`), using zero inline `<style>` tags, zero native `<select>` controls inside new workspaces, and CSS Anchor Positioning (`@supports (position-area: block-end)`) with a bounding-rect fallback.
   - `auth-kit` exports compiled, zero-copy stylesheets via `./admin/styles.css` (`adminStyles`) and `./client/styles.css` (`authKitStyles` + `accountProfileStyles`) so sites importing the CSS subpaths inherit layout and accessibility updates automatically on every package upgrade with zero CSP inline style exceptions.
   - Sites preserve customization through clean composition: `RolePolicyCatalog`, `extraTabs`, `extraSections`, `extraCards`, and `renderMemberExtra`.

2. **Make Custom Roles, Welcome Notes, and Email Studio work end-to-end.**
   - `StoredRolePolicy` (`src/shared/role-catalog.ts`) supports optional `assignmentsBySub` (`assignCustomRole`), `resolveUserEffectiveAccess`, and built-in `STARTER_ROLE_CATALOG`, while keeping `owner`, `superadmin`, legacy admin tiers, and `admin` capabilities immutable.
   - `createPeopleActions` accepts `inviteWelcome` (`InviteWelcomeStore | (() => Promise<string | null>)`) and threads sanitized plain-text `welcomeNote` paragraphs directly into outgoing invite emails (`inviteEmail` and `resend`).
   - `buildAdminEmailCatalog` (`auth-kit/admin`) renders Email Studio previews directly from `auth-kit`'s live email builders alongside `createSettingsAdminActions` (`sendTestEmail`, `saveWelcomeNote`, `resetWelcomeNote`).

3. **Add portable self-service Profiles + Split Avatars and an Operational Role Upgrade Queue.**
   - `createDirectoryProfileStore` supports `setOwnProfile` and stores cropped 160×160 JPEG/WebP/PNG avatars in split `SiteSettingsTable` records (`user-avatar:<24-char-sha256>`) with orphaned avatar cleanup and strict payload validation (no SVG/HTML).
   - `auth-kit/client` exports `<PersonAvatar>`, `cropImageFileToAvatarDataUrl`, `<AccountProfileCard>`, and `<RoleUpgradeRequestCard>`.
   - `createRoleUpgradeRequestStore` and `createRoleUpgradeActions` store and audit operational upgrade requests under `admin-role-upgrade-requests`, strictly refusing governance role targets.

## Consequences

- Downstream sites replace hundreds of lines of copy-pasted Admin components with thin wrappers over `auth-kit/admin/ui` and import `auth-kit/admin/styles.css`.
- Future Admin Mode UX improvements, accessibility fixes, and email templates roll out cleanly via standard `auth-kit` version bumps.
