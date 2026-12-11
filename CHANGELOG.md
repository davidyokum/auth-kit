# Changelog

All notable changes to auth-kit. Versions follow [Semantic Versioning](https://semver.org/); `0.x` releases may change APIs between minor versions.

From 0.1.21, every section opens with its release line, which sites' upgrade PRs read ([ADR 0030](docs/decisions/0030-upgrades-by-pull-request.md)): `Upgrade: patch|minor|major. Site steps: none|see Migration. Security: none|<what it fixes>.` A **patch** needs nothing from a site and merges on its own there once checks pass. Anything a site must do (copy a file, new CSS, a prop, a setting) makes it at least a **minor**, with a `### Migration` section. `scripts/check-changelog.mjs` holds every section to it.

## [0.2.0-alpha.4] - 2026-12-11

Upgrade: patch. Site steps: none. Security: none.

### Added

- **Pre-approved (eligible) people without upfront invitation emails (`src/admin/eligible-people.ts`, `src/accounts/pre-approved-route.ts`, `src/admin/ui/PreApprovedPanel.tsx`, `src/client/SignIn.tsx`)**: Added `createEligiblePeopleStore`, `createEligiblePeopleActions` (`preApproveMany`, `inviteEligible`, `removeEligible`), and `createPreApprovedSignInRoute` (`/api/auth-kit/pre-approved`) so admins can pre-approve people in single or bulk mode (with predicted first/last names and roles) without creating Cognito accounts or sending emails yet (no 7-day expiry).
- **Pre-approved tab with multi-select batch invites (`src/admin/ui/PeopleWorkspace.tsx`, `src/admin/ui/BulkInviteEditor.tsx`)**: Added a delivery choice (**Pre-approve for self sign-in** vs. **Send invite emails now**) and a **Pre-approved** tab where admins can select any subset of pre-approved people and send invitation emails on demand or remove them.
- **Zero-enumeration pre-approved sign-in hook (`src/client/pre-approved.ts`)**: `SignIn` (`preApproved`) silently provisions pre-approved accounts right before requesting an emailed sign-in code while keeping identical `200 { ok: true }` parity responses for unknown addresses.

### Fixed

- **Drawer close icon alignment (`src/admin/ui/styles.ts`)**: Added `padding: 0; flex-shrink: 0;` on `.ak-ad-icon-btn` so the close button icon renders unclipped inside the side drawer header.

## [0.2.0-alpha.3] - 2026-12-10

Upgrade: patch. Site steps: none. Security: none.

### Fixed

- **Self-service sign-up fallback after invite expiry (`src/accounts/routes.ts`, `src/admin/disable-history.ts`)**: On `domains` and `open` self-sign-up sites, when an approved-domain user whose unused admin invite expired (`people.expireInvite`) submits `/sign-up`, `createAccountCreationRoutes` now atomically replaces the expired non-owner invite with a fresh baseline `member` self-service account (dropping any pre-granted elevated groups) instead of trapping them behind "You already have an account." Accounts manually disabled by an admin (`people.disable`), owner accounts, or accounts without an `expireInvite` audit row remain locked out (fail closed).
- **Expired-invite deletion after Cognito `EMAIL_OTP` verification quirk (`src/admin/people.ts`)**: `deleteUser` now recognizes disabled accounts whose newest effective disable event is `people.expireInvite` as never-used invites even if Cognito flipped `email_verified` to `true` during a rejected `EMAIL_OTP` sign-in attempt, unblocking immediate renewal without waiting out the 90-day retention period.

## [0.2.0-alpha.2] - 2026-12-10

Upgrade: patch. Site steps: none. Security: none.

### Added

- **Bulk invite email-to-name prediction and interactive review (`src/admin/invite-list.ts`, `src/admin/ui/BulkInviteEditor.tsx`)**: Added pure `predictNameFromEmail`, `parseInviteEntries`, `splitFullName`, and `titleCaseNamePart` helpers plus an interactive bulk-invite staging list in `PeopleWorkspace` and `InviteManyForm`. Pasting addresses and pressing `Enter` (IME-safe) or clicking **Add & predict names** stages each recipient with predicted first and last names that admins can accept individually or in bulk, edit inline, clear, or restore before sending.
- **Per-recipient names in `inviteMany` (`src/admin/types.ts`, `src/admin/people.ts`)**: Extended `InviteManyInput` and `forms.inviteMany` with structured `recipients` (`email`, `name`, `firstName`, `lastName`) so reviewed display names are stored on invited Cognito accounts and included in invite emails while preserving domain guardrails, duplicate detection, and the 50-recipient cap.
- **Single-invite predicted name hint (`src/admin/ui/PeopleWorkspace.tsx`)**: Offers a one-click **Use predicted name** suggestion beneath the optional Name field when inviting one person and Name is still blank.

### Fixed

- **Admin shell class aliases (`src/admin/ui/styles.ts`)**: Applied `.admin-shell` and `.admin-main` theme variables and layout rules to `.ak-ad-shell` and `.ak-ad-main` as well, and widened the bulk-invite side panel (`data-wide="true"`) for comfortable inline name editing.

## [0.2.0-alpha.1] - 2026-12-07

Upgrade: minor. Site steps: see Migration. Security: none.

Packaged the upgraded ADR 0031 Admin Mode UI, CSS stylesheets, live custom-role assignments, invite welcome-note delivery, split 160×160 headshot avatars, self-service `/account` profile/upgrade cards, and operational role upgrade queue directly inside `auth-kit` ([ADR 0032](docs/decisions/0032-packaged-admin-ui-and-self-service-profiles.md)).

### Added

- **Packaged Admin Mode UI & stylesheet exports (`auth-kit/admin/ui`, `auth-kit/admin/styles.css`)**: Added `<AdminNav>`, `<OverviewWorkspace>`, `<PeopleWorkspace>`, `<RoleMatrixPanel>`, `<EditRequestsPanel>`, `<ActivityWorkspace>`, and `<SettingsEmailsWorkspace>` plus custom accessible Popover API (`<AdminSelect>`, `<AdminPopoverDisclosure>`), `<AdminTabs>`/`hidden="until-found"`, and `<AdminModalDialog>` (`<dialog closedby="any">`) primitives without inline `<style>` tags.
- **Role catalog, custom role assignments, and server action facades (`auth-kit/admin`)**: Added `STARTER_ROLE_CATALOG`, `displayRoleLabel`, `resolveUserEffectiveAccess`, `assignCustomRole` (`StoredRolePolicy.assignmentsBySub`), `createDirectoryAdminActions`, `createSettingsAdminActions`, `buildAdminEmailCatalog`, and optional `createReleaseNotesStore`/`createReleaseNotesActions`.
- **Self-service Profiles, Split Cropped Avatars, and Operational Role Upgrades (`auth-kit/client`, `auth-kit/admin`, `auth-kit/client/styles.css`)**: Extended `createDirectoryProfileStore` with `setOwnProfile`, validated `user-avatar:<sha256>` binary records, and orphan cleanup; exported `<AccountProfileCard>`, `<PersonAvatar>`, `cropImageFileToAvatarDataUrl`, `<RoleUpgradeRequestCard>`, `createRoleUpgradeRequestStore`, and `createRoleUpgradeActions`.
- **Actionable lockfile guidance in `upgradeKit` (`src/ops/upgrade.ts`)**: Surfaces `npx -y npm@11 install --package-lock-only` recovery guidance when macOS npm drops bundled `@opentelemetry/core@2.0.0` lockfile entries.

### Fixed

- **Invite welcome paragraph delivery (`src/shared/emails.ts`, `src/admin/mailer.ts`, `src/admin/people.ts`)**: Added sanitized plain-text `welcomeNote` support to `inviteEmail` / `renderInviteEmail` and wired `inviteWelcome` in `createPeopleActions` across single invites, bulk invites, approved access requests, and resends.

### Migration

1. Import `auth-kit/admin/styles.css` in your `/admin` layout (and `auth-kit/client/styles.css` on `/account` if using `<AccountProfileCard />` or `<RoleUpgradeRequestCard />`), removing duplicated `.admin-shell` / `.admin-mode-*` CSS from `app/globals.css`.
2. Replace duplicated local `components/admin/*`, `components/admin-nav.tsx`, and starter `lib/role-catalog.ts` copies with thin wrappers over `auth-kit/admin/ui` and `auth-kit/admin` (`STARTER_ROLE_CATALOG`, `createDirectoryAdminActions`, `createSettingsAdminActions`).
3. Pass `inviteWelcome: inviteWelcomeStore()` into `createPeopleActions(...)` in `lib/admin.ts` so saved welcome notes are included in outgoing invite emails.
4. Add `'conflict': 409` to exhaustive `ActionErrorCode` status maps in `lib/action-response.ts`.
5. Regenerate stale `package-lock.json` files missing bundled `@opentelemetry/core@2.0.0` entries using `npx -y npm@11 install --package-lock-only` and verify with `npx -y npm@10.9.9 ci --dry-run`.

## [0.1.21-alpha.5] - 2026-12-03

Upgrade: patch. Site steps: none. Security: none.

### Fixed

- **Mode-aware no-account guidance on `SignIn` code and help screens (`src/client/SignIn.tsx`, `src/client/SignUp.tsx`, `src/client/copy.ts`)**: On `domains`, `open`, and `request` sites, the "Check your email" (`email-code`), "How do you want to sign in?" (`choose`), and "Didn’t get a code?" (`help` / `code`) screens now clearly explain that sign-in only emails codes to existing accounts and link directly to **Create an account** or **Request access**—handing the typed email address over via `sessionStorage` so `SignUp` pre-fills it automatically without putting it in the URL. Parity (ADR 0018) and `invite`-only screens are unchanged.
- **Invite email deliverability against Microsoft Defender / Exchange Online Protection (`src/shared/emails.ts`)**: Kept invite `Reply-To` aligned on the site's help address, omitted raw inviter email addresses from subjects and opening lines when no human display name is set, and dropped the `#email=` fragment from `firstVisitUrl()` (keeping `?first=1`).

## [0.1.21-alpha.4] - 2026-11-28

Upgrade: patch. Site steps: none. Security: none.

### Fixed

- **`PersonaMenu` leaves `/sign-in` after local persona sign-in (`src/dev/menu.tsx`)**: When signing into a test persona from `/sign-in` (or `/sign-up`, `/signed-out`), `PersonaMenu`'s default handler now navigates to the safe `?next=` destination (falling back to `/`) via `safeRedirect` instead of calling `window.location.reload()` on the sign-in screen. Signing out or switching personas on other routes still reloads in place.

## [0.1.21-alpha.3] - 2026-11-25

Upgrade: patch. Site steps: none. Security: none.

### Fixed

- **DynamoDB audit log queries without time bounds (`src/admin/audit.ts`)**: Omitted unused `#s` from `ExpressionAttributeNames` when neither `since` nor `until` is supplied so real AWS DynamoDB queries never fail with `ValidationException: Value provided in ExpressionAttributeNames unused in expressions: keys: {#s}`.

### Added

- **Guarded Staged Role Builder engine (`src/admin/role-policy.ts`, ADR 0031)**: Exported `validateRolePolicyDraft`, `parseStoredRolePolicy`, `resolveEffectiveRoleCapabilities`, and `createSiteSettingsRolePolicyStore` from `auth-kit/admin` so sites can keep `Owner`, `Admin`, and administration permissions strictly code-locked while managing editable operational tabs/actions and custom roles in `SiteSettingsTable` with full audit logging.
- **`SiteSettingsTable` Admin Mode stores (`src/admin/directory-store.ts`)**: Exported `createDirectoryProfileStore` (`firstName`, `lastName`, `title`), `createUsageLedgerStore` (throttled first-party sign-in and page-visit ledger), and `createInviteWelcomeStore` (audited invite welcome paragraph override), plus matching `SITE_SETTING` keys and `ACCOUNT_AUDIT_ACTIONS`.

## [0.1.21-alpha.2] - 2026-11-24

Upgrade: patch. Site steps: none. Security: none.

### Fixed

- **`auth-kit/ribbon` React Server Components split (`src/dev/ribbon.tsx` and `src/dev/ribbon-client.tsx`)**: Kept `auth-kit/ribbon`'s barrel free of `'use client'` while isolating `<EnvironmentRibbon />` in `./ribbon-client.js` (`auth-kit/ribbon/client`) so `environmentRibbonModel`, `environmentMetadata`, and `resolveEnvironment` remain directly callable inside Next.js `generateMetadata()` and Server Components.

## [0.1.21-alpha.1] - 2026-11-24

Upgrade: patch. Site steps: none. Security: none.

Redesigned `EnvironmentRibbon` (`auth-kit/ribbon`) into a slim 28 px scrollable bar with a `Pin` toggle (`--ak-ribbon-height: 28px`), five distinct environment states, and an 18 px corner badge (`L`, `P`, `?`, `!`) that mounts into `feedback-kit`'s `[data-env-badge-slot]` (or falls back to a 24 px bottom-left badge on sites without `feedback-kit`).

### Changed

- **28 px scrollable/pinnable `EnvironmentRibbon` and five-state palette (`src/dev/ribbon.tsx` and `src/dev/ribbon-model.ts`)**: Replaced the permanently sticky banner with a 28 px bar in document flow (`Pin` keeps it at `top: 0` and sets `--ak-ribbon-height: 28px` on `<html>`), distinguishing calm local placeholder setups (`#3d4757`, `no sandbox yet`, badge `L`), confirmed sandboxes (`#1d4ed8`, badge `L`), preview branches (`#0f766e`, badge `P`), unverified local pools (`#fbd46a` with a `2px #e0a526` window frame, badge `?`), and non-sandbox/live pools (`#b91c1c` stripes with a `3px #b91c1c` window frame, badge `!`).
- **Corner environment badge and details panel (`[data-env-badge-slot]` and `[data-auth-kit-ui]`)**: Once the unpinned bar scrolls off screen (or is collapsed to badge mode), `EnvironmentRibbon` mounts an 18 px circle (`L`, `P`, `?`, `!`) into `feedback-kit`'s sibling `[data-env-badge-slot]` (or a 24 px standalone badge at `bottom: 16px; left: 16px`), opening a frosted environment details panel on click and closing cleanly on `Escape` or outside click.

## [0.1.20-alpha.1] - 2026-11-19

Simple sign-in: a site can choose "Simple: code only", an emailed code every time and nothing else, next to "Full: code, passkey, password" ([ADR 0029](docs/decisions/0029-simple-sign-in-code-only.md)). And "Add several at once" on the People page. And a first sign-in that can't trap anyone halfway through setting up a passkey or a password ([ADR 0002](docs/decisions/0002-mfa-optional-app-enforced-totp.md), amended 2026-11-19). Pre-release. No breaking changes: every site stays Full until it sets `signIn`.

### Fixed

A real first sign-in on a deployed 0.1.19 site ended in a loop between the passkey and authenticator screens. Each of these could wedge someone; none can now.

- **No password without an authenticator, ever.** `ChooseFirstCredential` and My account's "Set a password" saved the password first and then asked for the authenticator. Anyone who stopped there (a reload, a link, a change of mind, even with a passkey already saved) had a password without an authenticator, so every page sent them to `/account/authenticator`. Now the password is held on the screen until the authenticator's first code checks out (`verifyTOTPSetup`), then saved, then the authenticator is turned on (`updateMFAPreference`, tried twice). Stopping before the code checks out saves nothing; the authenticator step has "Back" (the chooser) or "Cancel" (My account). If Cognito refuses the password after the code checked out, the person picks another and isn't asked for a second code. The authenticator step says "Your password is saved once the code checks out" (`FIRST_VISIT.addTotpThenPassword`, `addTotpThenPasswordNoQr`; `MY_ACCOUNT.nowAddIntro` and `setPasswordIntro` reworded; My account's button reads "Continue" until then).
- **A scanned setup key stays valid.** `AuthenticatorSetup` called `setUpTOTP` on every mount, and each call replaces the account's pending key in Cognito. Scanning the QR code, then landing on another setup screen (a redirect, a reload), silently replaced it: the scanned entry's codes then failed every time. The key is now kept for the tab (sessionStorage, keyed by the account's `sub`, for 30 minutes; removed once the authenticator is on), so every setup screen shows the same one. "Get a new QR code" ("Get a new setup key" without a QR code) is the only way to replace it. A wrong code during setup says to check the entry came from the key on screen (`ERRORS.wrongTotpSetup`).
- **A new passkey counts on the next page.** `registerPasskey` now refreshes the session (a failed refresh doesn't fail the saved passkey), and `requireUser` caches only "nothing to set up" (it cached "first credential" and "authenticator" for 30 seconds per token, so someone who saved a passkey and moved on within 30 seconds was sent back to the chooser). An unfinished setup is read from Cognito on every request.
- **The passkey window opens from the click.** "Create a passkey", its "Try again", and "Use a passkey instead" call `registerPasskey` inside the click, not in an effect after the next render, so Safari and the phone (hybrid) option keep the user activation WebAuthn needs.
- **"We didn't get a passkey" says what a first sign-in needs.** Where the browser remembers no passkey for the address, the passkey screen adds "First time signing in? You don't have a passkey yet. Choose Email me a code, and you'll set one up after." (`SIGN_IN.passkeyFirstTimeNext`), above the "Email me a code" button that already leads there. It depends only on this browser, so it tells nobody whether an account exists (ADR 0018).

### Changed

- **No chevron on the links under a form** (ADR 0024, amended 2026-11-19): "Use a password instead", "Email me a code instead", "Send a new code", "Use a different email address", and every other link in slot `alts` are the leading icon and the words, without the trailing right-pointing chevron. On the emailed-code screen it pointed the opposite way from "Use a different email address"'s back arrow. The rows keep their full width and 44px height. The choice screen's rows and the help topics keep their chevrons. `authKitStyles` is unchanged; sites with their own tests that count a link's icons see one fewer.

### Added

- **`AuthenticatorSetup` `beforeTurningOn`**: a step that runs after the code checks out and before the authenticator is turned on (the held first password). If it throws, the authenticator stays off and the next try runs it again without another code. `checkAuthenticatorCode` and `turnOnAuthenticator` (`auth-kit/client` internals behind the driver) are the two halves of `enrollAuthenticator`'s `verify`, which is unchanged.
- **`signIn`**, one setting for how people sign in: `{ mode: 'full' }` (the default) or `{ mode: 'simple', stay }`, where `stay` is `'browser'` or a whole number of days (1 to the tier's ceiling; default 30). Pass the same value to the preset (`authOptions.signIn`), `createServerAuth`, `<SignIn>`, `<MyAccount>`, `createSesInviteMailer`'s `site`, and `createPeopleActions`.
  - **The preset:** on Simple, the emailed code is the only way in: the sign-in policy lists `PASSWORD` and `EMAIL_OTP` (Cognito refuses a policy without PASSWORD), but recovery is admin-only and MFA is OFF, so nobody can set a password or enrol an authenticator. There are no WebAuthn settings, and the app client's refresh token lasts the `stay` (12 hours for `'browser'`). It refuses `refreshTokenMinutes` alongside it, an admin pool, and `accountCreation` `domains` or `open`. `applyAuthStandard` returns `signInMode`.
  - **The server:** on Simple, `requireFirstCredential` defaults to off, and `true` is refused. `poolConfigFromAmplifyOutputs` now reads the deployed pool's mode (`poolSignInMode`, from `mfa_configuration`: NONE is Simple), and `createServerAuth` refuses a `signIn` that doesn't match it (`poolSignInModeFromAmplifyOutputs`).
  - **The card:** on Simple, "Email me a code" sends the code for every address alike, no other way in is offered, the code is the whole sign-in, and the help screens are about codes only (`SIMPLE_SIGN_IN`, `helpScreen(topic, c, { simple: true })`, `contactLines(c, { simple: true })`, `CONTACT.neverSendCode`).
  - **My account:** on Simple, "How you sign in" with the stay (`MY_ACCOUNT.signingInHeading`, `signingInCode`, `staySignedIn`) in place of the passkey, authenticator, and password sections, which aren't read either.
  - **The invite email:** on Simple, step 3 says the code is all there is (`InviteEmailContent.signInMode`, `InviteEmail.signInMode`).
  - **"Every visit":** `configureAuthClient(outputs, { cookies: 'browser' })` and `amplifyAdapterRefresh(deps, { cookies: 'browser' })` write token cookies with no lifetime (`browserSessionSetCookie` in `auth-kit/server`; deletions are left alone). `browserSessionRunner(runWithAmplifyServerContext)` does the same for every server write: the proxy's refresh, server actions, and route handlers.
  - **Helpers** (`auth-kit/client`, `auth-kit/server`, `auth-kit/amplify`): `SIGN_IN_MODE_LABEL`, `normalizeSignIn`, `signInSession` (the refresh-token minutes and whether cookies end with the browser), `stayRefreshTokenMinutes`, `stayWords`, `maxStayDays`, `SignInConfigError`, and the types.
  - **The auth matrix** (`auth-kit/testing`): `signIn` on `authMatrixCases` / `runAuthMatrix`, and on `routesFromNextBuild` (a Simple build has no `/account/sign-in-method` and needs none). On Simple, `codeOnlyMember` is required and by default expects what `member` gets (`otherMember` on item routes), never more.
  - **Preview mode:** `signIn` in the spec draws the Simple card; `PREVIEW_SIMPLE_SCREENS` lists its screens, and naming another throws.
- **"Add several at once"** on the People page: `people.inviteMany`, `forms.inviteMany`, `<InviteManyForm>`, and `inviteMany` on `<InviteForm>`. Up to 50 pasted addresses (`INVITE_MANY_MAX`), as Member or an app role, each the ordinary invite with its own audit entry and email. Nothing is sent for a list with a bad entry, a list over the limit, or an unconfirmed address outside the usual domains; an address that already has an account is skipped and named; a failure stops the rest and says which weren't sent, and so does a 20-second budget (`INVITE_MANY_TIME_BUDGET_MS`). Pasted lists are read by `parseInviteList` (linear, capped at `INVITE_MANY_MAX_CHARS`; `"Last, First" <address>` keeps its comma; a name that is another address is refused). Outside-domain addresses are confirmed by sending them back (`confirmedOutside`; the refusal's `outside` lists them), and each one's audit entry says `outsideDomain: true`. On a Simple site the invite's words leave out the passkey (`peopleActionDetails(mode, { signInMode })`, `PEOPLE_INVITE_COPY_SIMPLE`, `<InviteForm signIn>`).

### Migration

The template's `/account/authenticator` is now auth-kit's card on the backdrop (`AuthScene` and `AuthCard`) with "Sign out everywhere" (`onCancel`, `cancelLabel={MY_ACCOUNT.signOut}`), and `app/globals.css` hides the site header on every `AuthScene` page (`body:has(.auth-scene) > .site-header { display: none; }`): copy both from the template. An account that already has a password without an authenticator still goes to that page until it adds one; its key now stays the same across reloads.

Nothing else for a Full site. To make a site Simple: set `signIn` in each place above, pass `signInSession(signIn, tier)`'s minutes to `configureAuthClient` and `amplifyCookieRuntimeOptions` (and `cookies: 'browser'` with `stay: 'browser'`), drop the `/account/sign-in-method` and authenticator setup pages, and deploy. A Full site can't move to Simple (an account with an authenticator app couldn't sign in; the template's build refuses it, and the preset can't see the deployed pool to); a Simple site moves to Full by changing the setting and deploying.

## [0.1.19-alpha.1] - 2026-11-19

The card's help link reads "Help", and Yokum magnetic v2 keeps the site's name above the card on every screen size, at one size on every sign-in screen, wrapping a long name to two lines (ADR 0024 and 0021, amended 2026-11-19). Pre-release. No breaking changes; a locked Yokum magnetic v1 draws exactly as before.

### Changed

- **"Help"** is the card's foot link (register E4e), where it said "Trouble signing in?". Screen readers hear "Help signing in" (`SIGN_IN.troubleLabel`; `SIGN_IN.trouble` is now `'Help'`). It opens the same triage list, still headed "Trouble signing in?", and the same help screens; the action is still `trouble`. Sites with their own tests that find the link by name: the button's accessible name is now "Help signing in".

### Added

- **Yokum magnetic v2** (`styleVersion: 2`, the newest; v1 is unchanged, and every site that locked it keeps it):
  - The site's name sits in the band above the card on phones too, where v1 put it below the card and it shrank, then went out, as later screens grew. On wide screens the band's top is fixed (v1's moved by a few pixels when a tall card grew the page on a short window). So the name keeps one size and place on every sign-in screen.
  - A name that would be small on one line (under 24px on a phone, 32px on a wide screen) wraps to two lines, broken at the most balanced space. A name over 80 letters, or one under 10px even on two lines, is left out whole (v1 cut it at 80 letters), and the card's heading names the site.
  - The same seed draws the same filings as v1. Moving to v2 is the site owner's choice: `npm run backdrop:set -- yokum-magnetic:<seed>:2 --owner-chose`.
- **`nameRoom`** on a style version (v2: 64): the room, in CSS px, the scene should leave above the card for the name. `<Backdrop>` and the preview's `renderBackdrop` set it on their root as `--ak-backdrop-name-room` when the style letters the name and there is a `siteName`.
- **Frozen layouts:** `frozen.json` also pins where each Yokum magnetic version letters the name over a battery of screens, cards, and names (`yokum-magnetic@1:names`, `yokum-magnetic@2:names`).
- The scene test (`test/screenshots/scene.spec.ts`) now checks that the name shows above the card on the first screen and keeps its size and place on every later one, at five desktop and five phone sizes (now including 1280×560, 320×568, and 360×640) and four site names (one long enough to wrap).

### Migration

1. `npx auth-kit upgrade 0.1.19-alpha.1`. `authKitStyles` is unchanged since 0.1.18: there's nothing to copy.
2. **Leave the name room above the card** (README, "Lay the scene out"). The template: `padding: max(calc(56px + var(--ak-backdrop-name-room, 0px)), calc((100dvh - 450px) / 2)) var(--gutter) 72px;`, and on phones `padding: calc(24px + var(--ak-backdrop-name-room, 0px)) var(--gutter) 40px;`. On any backdrop but Yokum magnetic v2 the variable is unset and nothing moves.
3. On Yokum magnetic, when the site's owner chooses v2: `npm run backdrop:set -- yokum-magnetic:<seed>:2 --owner-chose` (the seed stays the same).

## [0.1.18-alpha.1] - 2026-11-19

Every screen after the email step has Back; "How do you want to sign in?" says who is signing in and what a first sign-in chooses, then three equal rows with the emailed code first; the passkey retry is bold only where this browser remembers a passkey; and on Yokum magnetic a taller screen never covers the site's name (ADR 0024 and 0021, amended 2026-11-19). Pre-release. No breaking changes to the API; the screens change.

### Changed

- **Back, at the top of the card,** on every sign-in and help screen after the email step: it returns to the screen before, as it was (the address still typed, a sent code still good). It replaces "· Change" after the address and the bottom "Back to sign in" / "Back" on the triage list, the help screens, and "Need access?". Off while a request is out. A passkey screen comes back as "didn't work", never opening the browser's window by itself. Slot `back`.
- **"How do you want to sign in?"**: "You're signing in as {email}." and "First time signing in? Choose Email me a code. Then you'll set up a passkey or password for faster sign-in next time." (slot `intro`), before the rows. The rows are equal and one line each, in the order Email me a code, Use a passkey, Use a password: no "Recommended" pill, no filled passkey row, no description under it. The line under the rows is gone (it moved into the intro). A first visit draws the same rows. Copy: `SIGN_IN.chooseSigningInAs`, `chooseFirstTimeLead`, `chooseFirstTimeNext`; `chooseRecommended`, `choosePasskeySub`, and `chooseCodeFirstVisit` are deprecated (unused).
- **The passkey retry follows the browser.** When the prompt closes or finds nothing, and this browser remembers a passkey for the address, the primary button is "Try again with your passkey" with the glowing fingerprint (`SIGN_IN.tryAgainPasskey`; `data-auth-kit-recommended` on the button). Otherwise "Email me a code" is the primary button, Try again is secondary, and "Email me a code instead" leaves the links. While the browser's window is open, nothing changes.
- **Yokum magnetic lays its name out again when the card changes.** It placed the name (and the magnet) around the first card it saw, so a taller later screen covered the name. A style module may declare `followsCard: true`, and the renderer builds it again once the card's box settles at a new size; Yokum magnetic does. v1 draws exactly as before (its frozen hash is unchanged). Where no band around a tall card has room, the name leaves the art and the card's heading names the site.
- **Preview mode:** every screen with Back reports the action `back`, and `nextAfter` says where it goes (where that screen usually comes from; `back` elsewhere goes to the email step, typed). The `choose` screen's `first-visit` state now looks like its default.

### Added

- **`controller.layout()`** (`renderBackdrop`, and the preview's `renderBackdrop` handle): the card's box the art was laid out around and where the site's name sits, or null. A style instance may give `siteNameBox()`; Yokum magnetic v1 does.
- **`nextTrail`** (exported from the `SignIn` module for tests): how Back's trail grows, shortens, and clears.
- **A browser test that the card never covers the name** (`test/screenshots/scene.spec.ts`): one card walked through every sign-in and help screen on Yokum magnetic, in the template's scene, at four desktop and three phone sizes and three site names.

### Removed

- The CSS for the filled "recommended" choice row and its pill (`[data-auth-kit-slot="way"][data-auth-kit-recommended]…`, `[data-auth-kit-recommended-label]`); the bold retry has rules of its own.

### Migration

1. `npx auth-kit upgrade 0.1.18-alpha.1`.
2. Copy `authKitStyles` again: the recommended-row rules are gone, and the `back`, `intro`, and bold-retry rules are new (a stale copy draws Back as a bare button; the template's styles unit test fails until it's copied).
3. **Anchor the scene's card at the top**, so later screens grow down instead of up over the backdrop's name (README, "Lay the scene out so the card's top stays put"). The template: `.auth-scene-content { display: grid; justify-items: center; align-items: start; padding: max(56px, calc((100dvh - 450px) / 2)) var(--gutter) 72px; }`, and on phones `padding: 24px var(--gutter) 40px`.
4. Sites with their own tests of the sign-in screens: "Back" replaces "Change" and "Back to sign in"; the choice rows are in the order code, passkey, password, and their names have no "Recommended".

## [0.1.17-alpha.1] - 2026-11-19

On Yokum magnetic, where the art already letters the site's name, the card says just "Sign in". Pre-release. No breaking changes.

### Changed

- **The card leaves the site's name to a backdrop that letters it.** On the email step, "Sign in to {Site}" shows as "Sign in", and the account line's "New to {Site}?" as "New here?", while the art shows the name (Yokum magnetic with `siteName`). Screen readers still hear "Sign in to {Site}": the words stay in the heading, out of sight (`SIGN_IN.headingShort`; `ACCESS_LINE.newHere`, `inviteOnlyHere`). Where the art can't show the name (no room around the card, as on a 320-pixel phone; no `siteName`; the style's code didn't load), the card names the site as before. Needs auth-kit's styles (`authKitStyles`); without them the card always names the site.
- **A finger is there at once.** On a touch screen the art no longer eases the pointer in, so a quick tap reaches what's under it: on Yokum magnetic a tap on a letter knocks it down (before, a tap under about 150 ms usually didn't).
- **A swipe on the art plays with it.** On a touch screen, a one-finger swipe that starts on the art (not on the card or a control) no longer scrolls the page when the page has nothing to scroll, so a finger can sweep Yokum magnetic's letters as a mouse does. Swipes on the card, pinches, and pages taller than the screen scroll and zoom as before.

### Added

- **`SignIn`'s `siteNameOnCard`**: `auto` (default, as above), `always` (the card names the site whatever is behind it), or `never` (the page shows the name some other way).
- **Backdrops say whether they show the site's name**: a style module's `letters: 'site-name'` (Yokum magnetic), its instance's `siteNameShown()`, `renderBackdrop`'s `onSiteName` and the controller's `siteNameShown()`. `<Backdrop>` and the preview's `renderBackdrop` mark their root `data-backdrop-site-name="shown"`, from the server's HTML on. Yokum magnetic v1 draws exactly as before (its frozen hash is unchanged).

### Migration

`npx auth-kit upgrade 0.1.17-alpha.1`, then copy `authKitStyles` again (four new rules at the end, the `data-auth-kit-site-…` heading swap; a site whose copy is stale always names the site, and the template's styles unit test fails until it's copied). A site that wants the name on the card anyway passes `siteNameOnCard="always"`.

## [0.1.16-alpha.2] - 2026-11-14

`auth-kit upgrade` says why npm refused, and refuses a lockfile that was already broken. Pre-release. No breaking changes.

### Fixed

- **`npx auth-kit upgrade` checks the lockfile before it changes anything.** On the starter site, `npm ci` already failed (a published semver 7.8.6 no longer satisfied by the lockfile's 7.8.5), and the upgrade blamed its own change. Now that case changes nothing and says the lockfile needs fixing first.
- **It shows npm's reason** ("Invalid: lock file's semver@7.8.5 does not satisfy semver@7.8.6"), not the last lines of `npm ci`'s usage text, which is all npm prints after the reason on an EUSAGE error.

### Migration

None: `npx auth-kit upgrade 0.1.16-alpha.2`.

## [0.1.16-alpha.1] - 2026-11-14

The first sign-in is one code and one fingerprint, and the steps an agent used to leave to the site's owner are commands: `owner`, `deploy`, and `upgrade` ([ADR 0028](docs/decisions/0028-the-owner-decides-and-the-kit-deploys.md)). From a retrospective of five real sites. Pre-release. No breaking changes.

### Added

- **`npx auth-kit owner`**: makes the site's one owner (no password; the owner group) and emails them the invite, role Owner, so they arrive in first-visit mode with their address filled in. Replaces the README's two hand-typed AWS commands and "go to /sign-in, choose Email me a code instead". Refuses another account's pool, a site with a different owner, and an address that has signed in; run again, it re-sends the invite; `--dry-run` lists the steps.
- **`npx auth-kit deploy`**: the last mile, in order (account check, private GitHub repository, service role, Amplify app, branch with `APP_ORIGIN`, first build, compute role and a rebuild, the final address with its DNS records, then the owner). Without `--yes` it only prints the plan. Every step skips what exists, so it's run again after the DNS records go in. The final address comes before the owner, so passkeys work from the first sign-in. The GitHub token reaches Amplify in a 0600 file it deletes, never on a command line.
- **`npx auth-kit upgrade <version>`**: changes only the kit's lines in `package.json` and `package-lock.json`, with the tarball's real integrity; refuses when the release needs a dependency the lockfile can't give; checks with Amplify's npm (`npx npm@10.9.9 ci --dry-run`) and restores both files if it fails. `npm install <url>` re-resolved the tree, and twice its lockfile failed Amplify's build.
- **`check-prod-build --protected <file>`** (repeatable; `protected` on `checkProductionBuild`, `protectedPhrases`): fails when a protected phrase is in `.next/static`, which anyone with a file's address can download. Found on a live site, where a client component's import put attendee names in a public chunk. Findings name the file and the source, never the phrase.

### Changed

- **A first visit (`?first=1`): the email step's button is "Email me a code", and it sends the code**, for every address alike. Before, a first visit took Continue, then "How do you want to sign in?", then the code; and on a site whose passkeys weren't on yet, Continue went to "Enter your password", which a new account doesn't have. The passkey and the password stay as the other ways. A line under the field says what follows: a passkey, or a password before passkeys are on (`SIGN_IN.firstVisitLine`, `firstVisitLineNoPasskey`).
- **The invite's link carries the address** in its fragment (`?first=1#email=…`, never sent to a server); the card fills it in and removes it from the address bar (`firstVisitUrl(signInUrl, email)`; the driver's `takeLinkEmail`). The invite's steps say "Check that it shows {email}, then choose Email me a code."
- **"Add an authenticator app" says** "Once it’s added, your sign-in codes come from this app, not by email." (`FIRST_VISIT.totpReplacesEmail`).
- **A passkey that didn't finish names the password manager's empty window**, on "Create a passkey" and in the passkey help screen (`FIRST_VISIT.blankWindow`).

### Migration

`npx auth-kit upgrade 0.1.16-alpha.1`, then `npm ci`. Nothing else is required: the sign-in page already passes `firstVisit`. Sites may replace their owner and deploy steps with the new commands (the template does).

## [0.1.15-alpha.1] - 2026-11-09

"Add an authenticator app" works: a QR code built in, Copy that copies, and the setup link only where it opens something ([ADR 0027](docs/decisions/0027-authenticator-setup-that-works.md)). Pre-release. No breaking changes.

### Changed

- **auth-kit draws the QR code** on "Add an authenticator app" (David, 2026-11-09, setting up the first real site: no QR, a 52-character key, and two buttons that did nothing). Sites passed `renderQrCode` or got none, and the template passed none. Now every site gets one: an inline SVG from a vendored encoder (qrcode-generator 2.0.4, MIT), loaded on first use in its own chunk. `renderQrCode` still draws a site's own, and `renderQrCode={false}` turns it off.
- **The setup link ("On this device? Open the setup link.") shows on phones and tablets only.** On a computer an `otpauth://` link opens nothing. Preview mode holds screens as a phone shows them.

### Fixed

- **Copy copies where the browser refuses the async clipboard.** It falls back, inside the same click, to selecting the key in an off-screen field and running the copy command; "Couldn't copy here" shows only when both fail.

## [0.1.14-alpha.2] - 2026-11-08

The People page lists people who have no name again. Pre-release. No breaking changes. (The `v0.1.14-alpha.1` tag was never released: CI's `npm ci` refused its lockfile, whose semver 7.8.5 no longer satisfied a dependency; this release carries the same fix with the lockfile updated.)

### Fixed

- **The People page lists people again when some have no name** (found 2026-11-08 on the PMA Event Series sandbox and auth-kit-demo's live pool). The list asked Cognito's ListUsers for four attributes by name (`sub`, `email`, `email_verified`, `name`), and Cognito now refuses the whole page, with "Input fails to satisfy the constraints", when any person on it lacks one. Invites don't set `name`, so most pools couldn't be listed: the page showed "Couldn't load people". ListUsers now asks for no attributes by name and reads what comes back, so the sign-up mark (`custom:authkit_origin`) arrives the same way and the unverified-account sweep no longer trips on admin invites, which don't carry it. `CognitoAdminOptions.signUpOrigin` is deprecated and ignored. The test pool refuses a named attribute someone lacks, as Cognito does.

## [0.1.13-alpha.1] - 2026-10-26

A passkey from another device now leads to one on this device. Pre-release. No breaking changes.

### Changed

- **After signing in with a passkey from a phone or a security key, "Create a passkey on this device?" (M5) offers one here** (David, 2026-10-25). Signing in on a new computer with the passkey on a phone went straight in, so every later sign-in on that computer needed the phone and a QR code again. Now the kit notes where the signing-in passkey lives (the browser's `authenticatorAttachment`, read as Amplify's passkey prompt returns it) and offers a passkey for this device when it came from another one. A passkey already on this device goes straight in, as before. When the browser doesn't say where the passkey lives, the offer appears only where this browser hadn't signed in with that address before. A step-up never offers, and "Not now" is remembered on this device. The rule is `offersPasskeyHere` in `ladder.ts`; the screens before sign-in are unchanged for every address (ADR 0018).

### Release assets

Built by CI from the tag. All three are covered by one provenance attestation (`gh attestation verify <file> --repo davidyokum/auth-kit`, verified 2026-10-26: SLSA provenance v1, built by `.github/workflows/ci.yml` at `refs/tags/v0.1.13-alpha.1`, commit `44e77d1`). A local `npm run build:preview` of the tag reproduces both preview files byte for byte.

| File | Bytes | sha256 |
|---|---|---|
| `auth-kit-0.1.13-alpha.1.tgz` | 1,528,477 | `abe091cac89487cf273635368954a2d809d84bc70891c843be325e987f41b7d6` |
| `auth-kit-preview.js` | 394,533 (120,771 gzipped) | `e33c7b76d6f02bdae7539d570eb2a6dbc5c07408ece6233f772fb87fca714ab9` |
| `auth-kit-preview-backdrops.js` | 613,259 (373,371 gzipped) | `9c79e67cf2f663c43b131d34c8ecca15a630af4b55070444379956ece39c3cde` |

## [0.1.12-alpha.1] - 2026-10-22

A first sign-in that people can find. On the first live site, a newly invited account (nothing saved yet, so only an emailed code gets in) met "How do you want to sign in?" with the passkey row filled and recommended, tried it and the password, and found no way in. Pre-release. No breaking changes; one new optional prop.

### Added

- **`SignIn`'s `firstVisit`** (pass `first === '1'` from the page's search parameters, like `reauth`): "How do you want to sign in?" leads with **Email me a code**, as the prominent row, described "First time here? We’ll email you a code, then you’ll set up a passkey." The passkey and password rows follow, outlined. It only reorders the choices, so it never reveals whether an account has a passkey.
- **The invite email's link carries `?first=1`** (`firstVisitUrl`), so an invitee lands in first-visit mode. Its steps already say to choose "Email me a code".
- **Preview mode:** the `choose` screen's `first-visit` state (53 states).

### Changed

- **"How do you want to sign in?" says what a first sign-in is**, under the rows: "First time signing in? Choose Email me a code." (`SIGN_IN.chooseFirstTime`; only where emailed codes are on).
- **"Create a passkey on this device?" is offered when this browser has no passkey for the account**, not only when the account has none. After a sign-in by password or emailed code, an account whose passkey lives elsewhere (a phone, another computer) gets the offer once, so the next sign-in here is the device's own fingerprint or face, not a phone and a QR code. "Not now" is remembered on this device, as before.

### Migration

Bump the tarball URL, run `npm install` (keep the lockfile's other entries; change only auth-kit's lines), copy `authKitStyles` again (one new rule: the mail icon on a prominent row), and pass `firstVisit={first === '1'}` to `SignIn` on the sign-in page.

## [0.1.11-alpha.1] - 2026-10-22

Two things seen on the first site: the backdrop jittered and ignored the mouse, and the recommended way to sign in looked like the least important one. Pre-release. No breaking changes; locked backdrops draw exactly what they drew.

### Added

- **Contours v2** ([ADR 0026](docs/decisions/0026-smooth-backdrops.md)): v1's topographic map at the display's rate (up to 60 frames a second, about 3 ms a frame at 1440 × 900), with a soft hill that rises under the pointer, its contours ringing around it, and settles when the pointer leaves. Reduced motion still draws one still frame with no pointer response. A site moves to it by setting `styleVersion: 2` in `site.config.ts` (the picker offers the upgrade).

### Changed

- **Backdrops may run at up to 60 frames a second** (`MAX_FPS`; it was 30), when a style version asks. Every existing version keeps its own rate. The slow-device still frame, the hidden-tab and off-screen pauses, the no-allocation rule, and the canvas-call budgets are unchanged.
- **Contours' `interactivity` is `'pointer'`**, for v2. v1 ignores the pointer.
- **The recommended way in is the prominent one** on "How do you want to sign in?" (register A5a). The passkey row was a pale grey fill without a border, so it read as disabled. It's now filled like the primary button (`--ak-button-bg`, with the button's text colour, so it passes contrast in every family and card style), with the fingerprint in a white disc with a green glow (`--ak-recommended-icon`, `--ak-recommended-ring`, `--ak-recommended-glow`; it pulses gently only when motion is welcome) and a "Recommended" pill. The first-visit passkey choice gets a border in the button's colour and the same green fingerprint.
- **Copy:** `SIGN_IN.chooseRecommended` is "Recommended" (was "(recommended)"), drawn as the pill. The row's accessible name is "Use a passkey Recommended Your face, fingerprint, or device PIN."

### Migration

Bump the tarball URL, run `npm install`, and copy `authKitStyles` again (the new rules are at the end of the "way" rows). For the smooth backdrop, set `styleVersion: 2` on a Contours site.

## [0.1.10-alpha.1] - 2026-10-19

Five defects the Sign-in Studio found by measuring v0.1.10-alpha's real card, fixed, and a screenshot suite that now measures every card's contrast and button words, so they can't come back. Pre-release. Breaking only for a site that passed `SignUp`'s `nameButton` (none do): see Migration.

### Fixed

- **The sign-up name step says Continue** (register A6: choosing how you'll sign in follows it). It said "Create account", or "Finish" with `nameButton: 'finish'`. Every sign-up path and account-creation mode was checked; no other step says "Create account" or "Finish", and "Sign in" stays only on the steps that finish (the authenticator code and the emailed code).
- **The focus ring passes 3:1 on every surface**, with margin: the core ring deepens from `#3892e1` to `#2881cd` (the same hue). It was 2.997:1 on Plain's column (OSBM; 2.98:1 personal), and down to 2.71:1 on Plain's tinted boxes and 2.85:1 on Porcelain's well. Now at least 3.38:1 on any light surface, and 3.35:1 on Frosted over a dark page.
- **UNC's links pass 4.5:1 on every card style**: `#007fae` becomes `#006d9b` (the same Carolina hue, deeper). They were 4.48:1 on Monogram, 4.39:1 on Frosted, 4.14:1 on Plain's column, and 3.77:1 on its tinted boxes; now at least 4.74:1 everywhere, light page or dark. UNC's auth emails use the new colour for their links too. `#007fae` stays in UNC's backdrop palette, where it's art, not text.
- **Frosted works on a dark page.** Its fill was 66% white on any page, so on a dark one links fell to 2.22:1, the focus ring to 1.54:1, errors to 3.06:1, muted text to 3.92:1, and field borders to 2.24:1. Where the page is dark (`color-scheme: dark`), the fill is now 90% white (`--ak-card-bg-dark`, picked with `light-dark()` in browsers that have it), and every family passes: links at least 4.74:1, errors 5.37:1, muted text 6.63:1, the ring 3.35:1, fields 3.91:1. On a light page, Frosted is unchanged.

Not changed: **the card's edge line on a dark page** stays faint (OSBM 2.81:1, UNC 1.56:1, personal 3.14:1 against the page). The card's light fill is the boundary there, at 14.4:1 or more (12.0:1 for Frosted), so the boundary passes (WCAG 1.4.11), and a stronger line would only show against the card. It's reported for information.

### Changed

- **Preview mode's `sign-up-name` states** are `''` (As it first shows, "Continue") and `missing` (Name missing, the field error), still 52 states in all. The retired IDs `create-account` and `finish` still draw `''`, since hosts store state IDs.
- The localhost backdrop picker's focus ring uses the new core colour.

### Tests

- **Computed contrast on every card of the screenshot matrix** (52 states × 3 families × 5 card styles × light and dark page × desktop and phone): text 4.5:1 (body, headings, links, muted text, errors, control words, typed text, and field examples); the focus ring 3:1 against what it's drawn on (each control focused as the keyboard focuses it, and a control without a ring fails); the boundaries of fields, outline buttons, and the card 3:1 (the border or the fill against what's outside). Each is measured from the rendered card's computed colours, composited over what's really behind it: the page, the card's fill, a tint or well, Plain's column, and Frosted's see-through fill with its backdrop filter. Each family's lowest ratios are written to `test-results/`.
- **Register A6's words**: no step another step follows says "Create account", "Finish", or "Sign in" on its primary button, on every card and in every account-creation mode (invite, request, domains, open).
- On v0.1.10-alpha, both fail (the contrast in every family; the words on the name step in all four modes); with these fixes, both pass.

### Migration

A site that passed `nameButton` to `SignUp` removes it (none of the known sites do). A site that draws the card on a dark page declares `color-scheme: dark` there, so Frosted thickens.

### Release assets

Built by CI from the tag. All three are covered by one provenance attestation (`gh attestation verify <file> --repo davidyokum/auth-kit`, verified 2026-10-19: SLSA provenance v1, built by `.github/workflows/ci.yml` at `refs/tags/v0.1.10-alpha.1`, commit `3f54fa3`). A local `npm run build:preview` of the tag reproduces both preview files byte for byte.

| File | Bytes | sha256 |
|---|---|---|
| `auth-kit-0.1.10-alpha.1.tgz` | 1,521,504 | `2400bf9c856d0864784826a2ecc612dd4e037b1f65a6a6ceb92179093a51124f` |
| `auth-kit-preview.js` | 390,471 (119,927 gzipped) | `e62fdae010b2284af03250c1e3368867f2fb1d2a1be47ee425cde44e7b680e1c` |
| `auth-kit-preview-backdrops.js` | 609,204 (372,308 gzipped) | `782ee4c46fc768ab62f2b96908fce7d07b8a546f37b39aa85001e8d0a9cce3cc` |

## [0.1.10-alpha] - 2026-10-19

Preview mode (register E9, [ADR 0025](docs/decisions/0025-preview-mode.md)): the real sign-in card, held at any screen and state with sample data, inert, for the Sign-in Studio, the primer's walkthrough, and screenshot tests. Pre-release. No breaking changes; `auth-kit/client`'s API and behaviour are unchanged.

### Added

- **`auth-kit/preview`**: `<AuthKitPreview spec={{ screen, state, family, theme, cardStyle, cardEdge, accountCreation, inviteLine, remembered, site, help, sampleUser, device, … }} />`. It draws 27 screens and 52 states, using the Sign-in Studio's `{ screen, state }` IDs plus the card's other views, with the live `SignIn`, `SignUp`, `RequestAccess`, and `SignedOutEverywhere` and their words. Errors come from `ERRORS` and `describeAuthError`.
  - Every click or submit calls `onAction(name, info)` and nothing else happens. `info.next` says where the live card would go, and a test checks it against the live card.
  - There are no Amplify or Cognito calls, no network, no storage writes, no credentials, no clipboard, and no navigation.
  - `previewBackdrop(host, { style, seed, family, theme })` draws from the backdrops registry, without a subject tour, so it stores nothing.
  - The subpath also exports `PREVIEW_SCREENS`, `PREVIEW_ACTIONS`, `resolvePreviewSpec`, and `nextAfter`.
- **The standalone file, attached to each GitHub Release** beside the tarball and attested with it (ADR 0012), for pages with no build step:
  - `auth-kit-preview.js` (about 390 KB, 120 KB gzipped, with React and ReactDOM inside) sets `window.AuthKitPreview = { version, screens, actions, families, cardStyles, widths, backdrops, render(host, spec) → { el, card, spec, ground, heading, rect(), update(spec), actions(), focus(), destroy() }, renderBackdrop(host, options), backdropsUrl, stylesheet }` and adds the card's CSS to the page.
  - `auth-kit-preview-backdrops.js` (the backdrop styles' code) loads only when a backdrop is drawn.
  - Neither contains Amplify or Cognito code. The build also replaces `fetch`, storage, `navigator.credentials`, `navigator.clipboard`, and `location.assign` in the bundled code with refusing stand-ins.
  - `npm run build:preview` builds both into `release/`, which is never in the npm tarball. [`docs/preview/index.html`](docs/preview/index.html) is an example page (`npm run demo:preview`).
- **The screens' driver** (`src/client/driver.ts`, not exported from `auth-kit/client`): every effect the screens have goes through one React context whose default is the live behaviour. The driver can hold a component at a state and name its controls. Preview mode is built on it.
- **`PREVIEW_MARKER`** (`auth-kit/dev`, `auth-kit/preview`): `auth-kit check-prod-build` now fails a production build that bundled preview mode, as it does the dev sign-in route and the backdrop picker.
- **Screenshot tests** (`test/screenshots`, Playwright, a new CI job in the Playwright container; the release job waits for it). They run against the standalone file:
  - Every screen and state × family × card style × light/dark page × desktop/phone (3,120 cards) is checked for unstyled controls, small targets, overflow, the device's width, and a heading. Each family has a computed-style baseline.
  - Every control on every screen is clicked in a real browser and must only report.
  - Every screen has an accessibility snapshot and a baseline image, and there are images of the choice screen in every family and style, on a phone, and on a dark page.

### Fixed

- **The Plain card style's choice rows keep their 10px corners.** `--ak-card-radius` is `0px`, not a bare `0`, which `calc()` refused, so the rows fell back to square. Found by the new matrix.
- **The phone layout can be forced:** `authKitStyles` applies it (the card's phone padding, Plain's column) wherever an ancestor carries `data-auth-kit-device="phone"`, as well as under 480px. The same declarations cover both cases.

### Development

- The type-declaration build gets an explicit 8 GB heap (`npm run build`): main already peaked at 4.6 GB, and the new entry crossed Node's default.
- New dev dependencies: `@playwright/test` 1.63.0 (pinned exactly; the screenshot job's container tag must match, which a test checks) and `esbuild` (already present through tsup, now explicit).

### Migration

None for sites. A site that bundled `auth-kit/preview` into a production build (none should) now fails `auth-kit check-prod-build`.

### Release assets

Built by CI from the tag. All three are covered by one provenance attestation (`gh attestation verify <file> --repo davidyokum/auth-kit`, verified 2026-10-19). A local `npm run build:preview` of the tag reproduces both preview files byte for byte.

| File | Bytes | sha256 |
|---|---|---|
| `auth-kit-0.1.10-alpha.tgz` | 1,517,953 | `44aee6cbe4078acfaf3b1aed660d83dea7170ace8541eb448a7a7045640c2370` |
| `auth-kit-preview.js` | 390,146 (119,847 gzipped) | `7faa20c23c85b1d2beb555aa3f1539eda1a68d2aef7a38c338b812ed45d783dc` |
| `auth-kit-preview-backdrops.js` | 609,200 (372,305 gzipped) | `00000d95085d5304ebe2cce4ca6b0b1ca3a2efa2aa508e12d761a07597baa25d` |

## [0.1.9-alpha.3] - 2026-10-19

Three fixes the template and demo upgrade to v0.1.9 found, released right after v0.1.9-alpha.2 (which had already shipped). Pre-release. No breaking changes.

### Fixed

- **"How do you want to sign in?" is styled** (register A5a): each way in is a full-width row as Card Studio's `.c-ways` draws it: the icon, the label (and "(recommended)"), the description on a second line, and a chevron; the passkey row is tinted. It read "Use a passkey (recommended)Your face, fingerprint, or device PIN." on one centred line. New slots `ways`, `way`, `wayText`, `wayLabel`, `wayDescription` (`data-auth-kit-recommended` on the passkey row); `authKitStyles` carries the rules; `cardStyleVariables` adds `--ak-option-border` per card style. Screen readers now hear a space between the label and the description.
- **A site name outside ASCII works with SES:** SES takes such a display name only as RFC 2047 encoded-words, so `siteSender`, `createSesInviteMailer` (and the scheduled jobs that use it), and the preset's Cognito From header write it encoded, and every sender check compares names decoded and NFC-normalized, so "Café Reports" passes whether a site writes it plainly or encoded. New in `auth-kit/themes`: `encodeSenderName`, `decodeSenderName`, `sesSender`.

### Added

- **The passkey hint helpers** in `auth-kit/client`: `rememberPasskey`, `hasPasskeyHint`, `forgetPasskey`, `passkeyHintSkipped`, `PASSKEY_HINT_SKIPS`, for sites building their own screens.
- **`ChooseFirstCredential` sets the passkey hint itself** when given `accountName` (the account's email), before `onDone`, so a standalone chooser page (`/account/sign-in-method`) sets it with no extra code: pass `accountName={user.profile?.email}`.

### Migration

1. Sites with their own CSS for the choice screen's `list`, `secondaryButton`, or `small` slots: those rows now use `ways`, `way`, `wayText`, `wayLabel`, and `wayDescription`.
2. A standalone chooser page passes `accountName` to `ChooseFirstCredential`.

## [0.1.9-alpha.2] - 2026-10-19

The nine low findings and four info items from the security review of v0.1.9-alpha.1 (no critical, high, or medium findings). Pre-release. Breaking only for sites configured against the rules: see Migration.

### Security

- **`requireWafToken: false` throws on a production server** (L4): in `domains` and `open` modes, `createAccountCreationRoutes` refuses it when `NODE_ENV` is `production` (every `next build` output, Amplify's included). Outside production it still works and is reported once through `onError` when the routes are made.
- **The unverified-account sweep must be for this pool** (L6, register D3): `applyAuthStandard` counts a sweep only when its pool is this pool's L1, the L2 whose resource it is, or an imported pool whose ID is this pool's own. An imported pool with a fixed ID or one known only at deploy, or a construct that isn't a pool, fails synthesis with a message naming the sweep; a typo'd pool ID no longer passes and sweeps nothing.
- **The matrix server mode has two locks** (L7, defence in depth): its sign is a module-private `Symbol()` (it was `Symbol.for`, which a site could name in one line), handed out only by `matrixServerOverrides()`, and `createServerAuth` accepts it, and with it `requireFirstCredential: false` and `requireTotpForPasswordUsers: false`, only where `NODE_ENV` isn't `production` and `AUTH_KIT_MATRIX=1`. ADR 0016 amended.
- **The personal family's sender is enforced** (info I3, register F11): a personal site's sender must be `sign-in@yokum.app`; the preset, `createSesInviteMailer`, the invite-expiry owner warnings, the digest, and `siteSender` refuse any other address (`senderAddressProblems(address, family)`), instead of SES refusing it at send time.
- **A password notice needs a password on the account** (L2): the notice route reads the account's factors with the person's own token (a failed read still sends). That's the only check Cognito allows: it keeps no time for a password change, so a session holder can still request a notice without a change, only to the account's own inbox. The route's header, ADR 0024, and the README say so.

### Fixed

- **My account's first-password notice** (L3): the notice route lets a password user without an authenticator yet through (`allowMfaEnrollment: true`), so the notice My account sends before the authenticator step is no longer refused with 403 once the factor cache expires.
- **`SignUp` sets the passkey hint** after creating a passkey (L9, register A5a), as `SignIn` does: the next Continue opens the passkey prompt.
- **"Forgot your password?" promises a note only where the route is mounted** (L5): "We'll email you a note when your password changes." needs `notices: { mounted: true }`. Notices stay on by default, and "We've emailed you a note about this." still depends on the route's answer.
- **My account forgets the passkey hint when it deletes the account** (info I1).

### Changed

- **The help address's "personal" acknowledgement is on the record** (L1, register E4c): the Super admin's override set with "This is a person's own address, on purpose" carries `personal: true` in the audit row (`after`, and `before` when the previous override had it), in `SignInHelpChangedAlert`, and in the action's answer; the owner and Super admin alert says "set to a personal address" in its subject and body, and so does the Settings page.
- The passkey hint reads only the 32-hex-character salt it writes (info I2).
- The notice route refuses a declared `Content-Length` over 1 KB before reading the body (info I5).

### Licensing

- **The OpenStreetMap-derived map data is under the ODbL 1.0, not MIT** (L8): `THIRD_PARTY_NOTICES.md` opens with "Licences in this package" (the lakes, rivers, and creeks in the County Survey and River Basins data and the chunks built from them), each `data.ts` carries a legal comment the build keeps at the end of its chunk, and the tarball check fails without either. The sheets keep their own attribution. auth-kit's own licence is unchanged (MIT).

### Docs

- ADR 0024: the shared-computer note says plainly what the passkey hint discloses (info I1), what a notice does and doesn't prove (L2), and the `mounted` rule (L5). `allowedOrigins` says a site on both apex and `www` lists both (info I5). `auth-kit/admin/cdk` notes that tokenised sender settings are checked at runtime (info I4).

### Migration

1. **Notices.** A site that mounted `createAccountNoticeRoute` passes `notices={{ mounted: true }}` to `SignIn` to keep "We'll email you a note when your password changes." on "Forgot your password?".
2. **Personal-family senders** send from `sign-in@yokum.app` (verified in SES); anything else now fails synthesis or construction.
3. **`requireWafToken: false`** stays in local development; remove it from any production config.
4. **The sweep:** pass the pool itself, `new UnverifiedAccountSweep(stack, 'UnverifiedSweep', { userPool: backend.auth.resources.userPool, auditLog })`, not an imported one.
5. **The matrix:** nothing to change when `lib/auth.ts` spreads `matrixOverrides()?.serverAuth` into `createServerAuth` (both come from the same bundle) and `startMatrixServer` runs it. A test that builds server auth with `matrixServerMode` itself sets `AUTH_KIT_MATRIX=1`.
6. **Custom alert renderers** (`renderSignInHelpChanged`) can show `alert.personal`.

## [0.1.9-alpha.1] - 2026-10-19

The register's A5a, decided the same day after v0.1.9-alpha shipped. Pre-release. No breaking changes.

### Changed

- **Continue opens the passkey prompt only where this browser remembers one** (register A5a): a first-time user no longer meets the browser's "no passkey found". Otherwise `SignIn` shows **"How do you want to sign in?"** ("for {email} · Change"): **Use a passkey** (recommended; "Your face, fingerprint, or device PIN."), **Use a password**, and **Email me a code**, with "Trouble signing in?" and the footer. The same screens and the same server traffic for every address until the person chooses ([ADR 0018](docs/decisions/0018-same-screens-for-every-address.md)).
- **The passkey hint:** salted SHA-256 hashes of normalized addresses in this site's `localStorage` (a random per-browser salt beside them), never sent to the server; set after a passkey sign-in or creating a passkey, removed when My account removes the account's last passkey or after choosing another way in twice in a row from the prompt it opened; blocked storage means the choice screen. ADR 0024 amended (including what it means on a shared computer).
- The invite email says to choose **Email me a code**.

## [0.1.9-alpha] - 2026-10-19

auth-kit brought fully in line with the passwords-flow decisions register as answered on 2026-10-19 (A6, A7, A9, A10, B1, C1, C5, D1, D3, E3, E4a, E4c, E4d, E5, E6, E7, F7, F11): the sign-in, email, and account rules ([#22](https://github.com/davidyokum/auth-kit/pull/22)) and the backdrops (six new styles, subject rotation, a still frame on slow devices, each style loaded on first use). Pre-release. Breaking: see Migration.

### Security

- **Every sign-up gets the silent WAF check** (D3): the preset fails synthesis without `siteWebAclArn` in `domains` mode as well as `open`, and the sign-up route refuses requests without AWS WAF's token in both.
- **A sign-up site must deploy the unverified-account sweep** (D3): `applyAuthStandard` fails synthesis on a `domains` or `open` pool that no `UnverifiedAccountSweep` sweeps.
- **The standard's server rules can't be switched off on a site** (A1, A2): `createServerAuth`'s `requireFirstCredential: false` and `requireTotpForPasswordUsers: false` are accepted only in the auth matrix's server mode and throw anywhere else.
- **Account-change notices, on by default** (A10): "A passkey was added to your account" and "Your password was changed", emailed to the account's own address by `createAccountNoticeRoute` (`auth-kit/accounts`), which the screens call after the change. The route checks the session, checks a passkey notice against the account's passkeys, and is rate-limited. ("Your email address changed" already went to the old address.)
- **Every sender is a reply-able `sign-in@` mailbox, never `noreply@`, with the family's suffix** (A10, E4a): checked in the preset, `createSesInviteMailer`, the invite-expiry owner warnings, and the digest.
- **A person's own help address only with an explicit acknowledgement** (E4c): `{ address, personal: true }` in config, and the same rule (an "on purpose" box) for the Super admin's Settings override.
- **One shared web ACL per account** (F7): a deployed pool reuses it (`waf: { webAclArn }`); a pool's own ACL needs `waf: { ownWebAcl: true }` outside a sandbox.

### Added

- `auth-kit/themes`: `cardStyle` (`'quiet'` default, `'monogram'`, `'frosted'`, `'plain'`, `'porcelain'`; register E5, matching Card Studio's directions), `CARD_STYLES`, `cardStyleVariables`; `HelpAddressSetting`, `readHelpSetting`, `helpSettingProblems`; `senderAddressProblems`, `senderNameProblems`, `senderProblems`, `parseSender`, `formatSenderAddress`, `siteSender`, `SENDER_LOCAL_PART`; `theme.senderAddress` and `theme.help.personal`.
- `auth-kit/accounts`: `createAccountNoticeRoute`, `ACCOUNT_NOTICE_PATH` (`/api/auth-kit/account-notice`), `ACCOUNT_NOTICE_EVENTS`. `auth-kit/admin`: `passkeyAddedEmail`, `passwordChangedEmail`, `OWNER_CHOICE_LABEL`, `ACCOUNT_NOTICE_COGNITO_ACTIONS`.
- `auth-kit/client`: the `notices` prop on `SignIn`, `SignUp`, and `MyAccount` (on by default; `false` turns it off), `sendAccountNotice`, `monogramOf`; the envelope icon in every email field (A9; `Field`'s `icon`); the Monogram badge.
- `auth-kit/backdrops`: six styles (register E7): `yokum-magnetic` (Yokum Lab's sign-in: filings, a falling title, the magnet), `ai-survey-dots` and `pulse-dots` (the survey dot fields), and the blueprint family `county-survey` (NC's 100 counties), `river-basins` (the 17 basins), and `star-chart` (40 constellations, 88 optional), drawn with a frozen plotter core. Subject rotation (E3): `subject: { rotation: 'tour' | 'random' | 'day' | 'fixed', key, set }`, `pickSubject`, `stats().subject`; the tour lives in this browser's `localStorage` only. A still frame on slow devices (E6): Save-Data, `deviceMemory` of 2 GB or less, or frames over `frameBudgetMs`; `stillOnSlowDevices`, `stats().stillReason`. `siteName` reaches styles. `settlesAt`: a finished drawing rests until the pointer or a tap. `lazyVersion` and `loadBackdropStyle`: each style loads on first use, in its own chunk. `CARD_WIDTH` (380).
- `auth-kit/amplify`: `waf.ownWebAcl`; `email.family`; `UNVERIFIED_SWEEP_MARK` (on `UnverifiedAccountSweep`).
- `auth-kit/testing`: `itemRoute` (`recordRoute` stays as an alias).

### Changed

- **The button words are decided** (A6), not options: Continue on the email, password, and in-between steps, the sign-up code step included (it said "Verify"); Sign in on the steps that finish.
- **Emailed codes work for 10 minutes by default** (A7): `codeLifetimeMinutes` (and Cognito's `AuthSessionValidity`) default to 10, and every screen and email says so.
- **The card** (E5): 380px, "Trouble signing in?" inside, the defined 3:1 edge, no monogram, by default; the backdrop assumes the same 380px card (it assumed 440px).
- **The card's line names its mode** (D1): "New to {Site}? Request access", "… Create an account with your {domains} email address.", "… Create an account".
- **Open sign-up sites say "the {Site} team"** and leave out the Teams line, automatically (E4c).
- **Admin alerts carry the footer** (E4a): the Super admin grant, ownership transfer, Manager's invite, help-address change, and last-owner warning use the shared email layout.
- **"Owner (only one)"** where roles are chosen or compared; plain "Owner" where it names someone (C1; ADR 0020 amended).
- **The personal family lives on yokum.app** (F11): sender `sign-in@yokum.app`, default help mailbox `help@yokum.app`, family domain `yokum.app`; the backdrop family's label is "Personal".
- **Resource screens always use the type's noun** (C5): `noun` is required on `ResourceAccessTable`, `ResourceRolesSummary`, and `resourceRoleDescriptions`, and a failed access list carries it.
- **My account's passkey line** (E4d): "Sign in with your face, fingerprint, or device PIN. Passkeys saved in a password manager work too."
- `accountCreationAppPolicy` takes `accountCreation` (the preset's setting) instead of `selfSignUp`, and grants the notice route's read.
- **`drawBackdropStill` is async** (it loads the style's code first).
- ADR 0021 amended (E3, E6, E7): play optional and never part of signing in, a still frame on slow devices, no sound unless switched on, subject rotation, lazy loading, the new styles; `THIRD_PARTY_NOTICES.md` adds d3-celestial (BSD-3-Clause), the Yale Bright Star Catalogue, OpenStreetMap (ODbL 1.0), and the Census and USGS sources.
- Docs: B1 ("no role overrides in the browser") in ADR 0009 and the localhost guide; ADRs 0002, 0006, 0013, 0020, 0023, and 0024 amended; "record" → "item" in the matrix docs; "Editor" → "Admin – content only" in the View as examples; the stale "owner line" and "4px rule" comments.

### Removed

- The OSBM authorized-use line (`theme.authorizedUseLine`, `showAuthorizedUse`; A10 dropped it). Nothing hooks MyNCID colours or an NCID slot (backlog).
- `RESOURCE_ROLE_DESCRIPTIONS` (the generic "item" wording).
- `SignIn`'s and `SignUp`'s `securityNotices` (replaced by `notices`, on by default).

### Migration

1. **Senders.** Send from the site's `sign-in@` mailbox with the family's name: the preset's `email: { fromAddress: 'sign-in@…', fromName: senderDisplayName(siteName, family), family, replyTo }` (`family` is new and required). `createSesInviteMailer({ from: siteSender(siteName, family, 'sign-in@…'), site: { siteName, theme: family, help } })` (`site` is new and required). `InviteExpirySweep`'s `ownerWarnings` takes `family` and `helpEmail` (both required) and a `from` with the family's name. Verify the `sign-in@` address's domain in SES first.
2. **WAF.** Sign-up sites in `domains` mode now need `siteWebAclArn` (`createSiteWebAcl`), like `open`. Every deployed pool needs `waf: { webAclArn }` (the account's `createSharedAuthWebAcl`) or `waf: { ownWebAcl: true }`.
3. **Sweep.** Sign-up sites (`domains`, `open`) must add `new UnverifiedAccountSweep(stack, 'UnverifiedSweep', { userPool, auditLog })`.
4. **Notices.** Mount the notice route at `app/api/auth-kit/account-notice/route.ts`: `export const POST = createAccountNoticeRoute({ auth, siteName, signInUrl, theme, help, mailer, rateLimits }).POST` (a `RateLimitTable`). Replace `securityNotices` with nothing (on by default) or `notices={false}`. `accountCreationAppPolicy({ …, accountCreation })` replaces `selfSignUp`.
5. **Help address.** A first.last-shaped help address now needs `{ address, personal: true }`; role mailboxes are unchanged.
6. **Themes.** Remove `showAuthorizedUse` (it throws). Pick a card style with `authTheme(family, { cardStyle })` if the site wants one other than Quiet.
7. **Resources.** Pass `noun` to `ResourceAccessTable` and `ResourceRolesSummary`; use `resourceRoleDescriptions(noun)` instead of `RESOURCE_ROLE_DESCRIPTIONS`.
8. **Server.** Remove `requireFirstCredential: false` and `requireTotpForPasswordUsers: false` from `createServerAuth` (they throw outside the matrix server mode).
9. **Code lifetime.** Sites that passed `codeLifetimeMinutes: 3` keep 3 minutes; the rest get 10. Pass the same value to the preset, the screens, and the custom message trigger.
10. **Backdrops.** `await drawBackdropStill(…)` (it returns a promise now). A site on County Survey, River Basins, or Star Chart may set `subject` (a tour by default); one on Yokum magnetic passes `siteName`. Under a strict CSP nothing changes: the style chunks are same-origin scripts from the site's own bundle. Locked backdrops draw exactly as before.

## [0.1.8-alpha.1] - 2026-10-19

Fixes the scheduled jobs' deploy. Pre-release. No API changes; logical IDs are unchanged, so a deployed job is updated in place.

### Fixed

- **Every Scheduler schedule now deploys** (`InviteExpirySweep`, `UnverifiedAccountSweep`, `AccessRequestDigest`). The scheduler role's trust policy scoped `aws:SourceArn` to `arn:...:schedule/<group>/*`, but EventBridge Scheduler presents the schedule group's ARN, so the condition never matched and CloudFormation's CreateSchedule failed with "The execution role you provide must allow AWS EventBridge Scheduler to assume the role" (the v0.1.8-alpha demo deploy rolled back on it). The trust is now `scheduler.amazonaws.com` with `aws:SourceAccount` and `aws:SourceArn` equal to the job's own schedule group ARN, as AWS documents. Still only this account's scheduler, for this group.
- **Each schedule waits for its role and the role's policy** (an explicit `DependsOn`, not just the role ARN reference), so it's never created against a role that can't yet invoke its function.
- `test/admin/scheduler-roles.test.ts` checks every schedule the kit creates in the synthesized template: the trust principal and condition, `lambda:InvokeFunction` on its own target only, and the dependencies; and that schedules come only from the shared helper.

## [0.1.8-alpha] - 2026-10-18

Account creation ([ADR 0023](docs/decisions/0023-account-creation.md)), and the sign-in card in the approved words with the families as themes ([ADR 0024](docs/decisions/0024-sign-in-copy-and-family-themes.md)): auth-kit brought in line with the passwords-flow decisions register (A1, A3, A4–A7, D1–D4, E1, E2, E4, E4d, E5, P8, and David's 2026-10-18 decisions on emails, the help route, and the passkey icon). Pre-release. Breaking: see Migration.

### Security

- **Cognito's own `SignUp` is always off**, in every mode, and synthesis fails if anything turns it back on (the rendered pool is checked, overrides included). Sign-up is a server route that creates the account like an invite, so nobody can skip the domain list, the rate limits, or the bot check by calling Cognito directly, and Cognito can no longer be asked who's registered.
- **Sign-up and request access answer every address alike**, in at least 800 ms; an address with an account gets an email instead of a different screen. Per-address and per-IP rate limits fail closed; an optional CLOUDFRONT web ACL adds a silent challenge and a per-IP limit (`accountCreationWafRules`, `createSiteWebAcl`).
- **The preSignUp trigger re-checks the domain list** on every account the sign-up route makes (marked with the immutable `custom:authkit_origin`), and refuses Cognito's `SignUp`.
- **Never-verified sign-ups are deleted after 24 hours** (`UnverifiedAccountSweep`): only marked accounts, never one with a role, never the owner, never an admin's invite (those keep the 7-day disable).
- **The first credential is required**: no "Not now" after an invite's or a sign-up's first code, so no account is left on emailed codes alone (A1).
- **Self-service on sign-up sites** needs a recent sign-in: delete my account (never the owner) and change my email (verified before it takes effect; the old address told; the same answer whether or not another account uses the new address).
- **The help address is required and role-based**: synthesis fails while `email.replyTo` is missing, a placeholder, or a person's own address. A Super admin's override (Settings → "Sign-in help") needs `settings.security` and a recent sign-in, is audited, alerts the owner, and is undone if the alert can't be sent.
- **Access requests' typed names and reasons** stay out of the append-only audit log and are deleted 30 days after the request is settled.

### Security review fixes (PR #20, 2026-10-18)

- **Email changes through Cognito's public API are refused** (H1): the custom message trigger refuses `CustomMessage_UpdateUserAttribute` and `CustomMessage_VerifyUserAttribute` unless the admin API made the call, and every pool must have the trigger (synthesis fails without it).
- **The first credential is enforced on the server** (M2): `requireUser` refuses an account with neither a passkey nor a password (403 `first_credential_required`, `FirstCredentialRequiredError`); page guards send it to `firstCredentialPath` (default `/account/sign-in-method`), which passes `allowFirstCredentialEnrollment`. `SignIn` never goes in after a failed factors read.
- **The per-IP limit can't be dodged by a forged header** (M1): `clientIp` is required; `forwardedForClientIp()` takes the proxy-appended (last) `X-Forwarded-For` entry.
- **Refused accounts read like unknown addresses** (M3, L5): a disabled account, an expired invite, or one whose password must be reset gets the decoy passkey prompt and the simulated code on those paths, and the wrong-password message on the password path.
- **Open and domains sign-up can't be used as an amplifier** (M4): per-mailbox limits (`rateLimitAddress`), a site-wide breaker (300 an hour), open mode requires the site web ACL (`siteWebAclArn`) and AWS WAF's token, and the unverified sweep pages through any pool size and re-reads each account before deleting it (L1).
- **Filing a request is constant work** (M5): a per-address marker item instead of a queue read; at most 100 new requests a day; every answer takes the floor, errors and the exported handlers included (L11).
- **Request spam stays out of subjects** (M6): count-only digest subjects, at most 25 listed, `people.declineRequests` (up to 100, one audit entry, silent); approving uses the approver's name (L4).
- **The help-address override stays on allowed domains** (M8): the configured address's domain or the family's (`theme.help.domains`), `allowedDomains` as the escape hatch; every Super admin is alerted with the owner; the local part is a plain mailbox.
- Audit rows cap request IDs and user agents (L2); email changes are limited per new address (L3); the decoy passkey prompt takes the pool's relying-party ID and timeout (`SignIn`'s `passkey`, L6); link props must be paths or http(s) URLs (I6).
- Tests refuse any socket or `fetch` beyond this machine, covering the SDK's unsigned Cognito calls (L7). The PR job packs and checks the tarball (M7). No source maps (L8) or dated reviews (L10) in the package; the Lucide notice names the version (L9). `AccessRequestTable` keeps no point-in-time backups by default (I1).
- Copy: the passkey help's device line uses the theme's `devDesk` ("the device maker's support" on personal sites); "Try again, or use a password instead." when a passkey can't be created; request access's own network message.
- **From the verification review:** `createSiteWebAcl({ accountCreation })` fails synthesis if the challenge rule doesn't challenge or, in open mode, the per-IP rule doesn't block (N1), with an operator smoke test in the README and ADR 0023; `withAuthKitCustomMessage(handler)` keeps the refusal for sites with their own wording, and synthesis checks the trigger's function carries `CUSTOM_MESSAGE_GATE_ENV` (N2); the matrix requires `codeOnlyMember` wherever the first credential is enforced, and `routesFromNextBuild` fails without the chooser page (N3).

### Added

- `accountCreation: { mode: 'invite' | 'request' | 'domains' | 'open', domains?, requestsAlso? }` on the preset (and `normalizeAccountCreation`, `emailDomainAllowed`, `takesAccessRequests`, … from `auth-kit/amplify` and `auth-kit/accounts`); `codeLifetimeMinutes` (default 3; A7) on the preset, the screens, and the custom message trigger.
- `auth-kit/accounts`: `createAccountCreationRoutes` (the sign-up and request routes), `createSelfServiceActions`, `createSignInHelp` and `createSignInHelpActions`, the request, rate-limit, and settings stores (memory and DynamoDB), and the jobs' logic.
- `auth-kit/admin/cdk`: `AccessRequestTable`, `RateLimitTable`, `SiteSettingsTable`, `UnverifiedAccountSweep`, `AccessRequestDigest` (bundled Lambdas, least-privilege roles, alarms). `auth-kit/admin`: `people.listAccessRequests`, `approveRequest` (the ordinary invite), `declineRequest` (silent unless `notifyOnDecline`); `accountCreationAppPolicy`, `siteSettingsAppPolicy`; `renderSignInHelpChangedEmail`; the SES mailer's `sendEmail` and `signInHelpChanged`; every auth email's renderer (`inviteEmail`, `existingAccountEmail`, `requestDeclinedEmail`, `accessRequestDigestEmail`, `emailChangedEmail`, `accountDeletedEmail`, and the code emails).
- `auth-kit/admin/ui`: `PeoplePageTabs`, `PendingRequestsTable`, `PendingRequestsBadge`, `SignInHelpSettings`.
- `auth-kit/amplify/pre-sign-up`: `preSignUpForAccountCreation`. `auth-kit/amplify/custom-message`: `customMessageHandler`.
- `auth-kit/themes`: the families as themes (`FAMILY_THEMES`, `authTheme`, `senderDisplayName`, `themeCssVariables`), the computed card edge (`cardEdge: 'defined' | 'soft'`, `definedCardEdge`, `checkCardEdge`), and `helpAddressProblems`.
- `auth-kit/client`: `SignUp`, `RequestAccess`, `SignedOutEverywhere`; `MyAccount`'s `selfService`; the copy deck (`SIGN_IN`, `FIRST_VISIT`, `TROUBLE`, `ERRORS`, `helpScreen`, …); `saveName`; `wafAwareFetch`; `AuthCard`; `Icon`.
- `auth-kit/testing`: `NEW_MEMBER` and `FRESH_SIGN_UP_MEMBER`, and `assertAuthMatrix({ signUpSite: true })`, which runs a freshly signed-up Member against every route.
- ADR 0023 and ADR 0024; `THIRD_PARTY_NOTICES.md` (Lucide's icons, ISC).

### Changed

- **`SignIn` is the whole card, in the approved words** (Card Studio v4): email first; separate "Use your passkey" (no final button) and "Enter your password" ("for {email} · Change") screens; Continue on the email and password steps and Sign in on the authenticator and emailed-code steps (A6); an error summary that takes focus; "Trouble signing in?" and six help screens (`troubleLink`); the account-creation line (`inviteLine`); the family's footer line, nothing above the heading, no line on top (E4); the fingerprint passkey icon in the family accent and a password-field glyph (E4d). New required prop `help`; new props `theme`, `accountCreation`, `codeLifetimeMinutes`, `securityNotices`, `signUpHref`, `requestAccessHref`. ADR 0018's same screens hold throughout.
- **`ChooseFirstCredential`** is required: `onSkip` is gone; `onDone` receives `'passkey'` or `'password'`. `AuthenticatorSetup` reads "Add an authenticator app" with Continue.
- **Messages** use the approved words (`describeAuthError` takes `{ siteName, codeLifetimeMinutes, helpAddress }`).
- **Every screen word is in the copy deck**, My account's included (`MY_ACCOUNT`, `STATUS`, `SHARED`, `CONTACT` join the exported groups); a test fails when a component writes words of its own. Moved words keep their wording, with the deck's curly apostrophes.
- auth-kit's own tests refuse any `fetch` beyond this machine (Cognito's token-only user APIs need no AWS credentials, so `AWS_BLOCKED_ENV` alone didn't stop them).
- **Emails match the card** (David, 2026-10-18): no letterhead; the footer is the card's identity sentence and "Help: {address}." The invite names the inviter and the role and gives the expiry as an Eastern clock time; it replies to the inviter.
- **`email.replyTo` is required** in the preset (it's the help address).
- `InviteExpirySweep` shares the scheduled-job helper with the new jobs (its template is unchanged). ADRs 0019 and 0020 say "the owner" (one owner); 0001 and 0002 record that admins keep a password-plus-authenticator route (A3); 0021 drops the owner line.

### Migration

- **`selfSignUp` and `preSignUpAllowlist` throw.** Use `accountCreation` and `preSignUpForAccountCreation`; mount `createAccountCreationRoutes`' handlers at `/api/auth/sign-up` and `/api/auth/request-access`; deploy the tables and jobs your mode needs (README section 11).
- **Set `email.replyTo`** to the family's help mailbox (or the site's own): a plain, role-based mailbox (letters, digits, dots, plus, hyphen, or underscore before the @).
- **`SignIn` needs `help={{ address, owner }}`** (read the address in effect on the server with `createSignInHelp(…).effective()`), and renders its own card: drop the site's card wrapper, owner line, footer, and accent rule, and pass `theme`.
- **`ChooseFirstCredential`**: remove `onSkip`.
- Pass the same `codeLifetimeMinutes` to the preset and the screens if you change it from 3.
- **Every pool needs the custom message trigger** (`triggers: { customMessage }` with `customMessageHandler`, or your handler wrapped in `withAuthKitCustomMessage`), and its function needs `environment: { ...CUSTOM_MESSAGE_GATE_ENV }`: synthesis fails without either.
- **Add the chooser page** at `/account/sign-in-method` (or set `firstCredentialPath`): `pages.requireUser({ allowFirstCredentialEnrollment: true })` and `ChooseFirstCredential`.
- **`createAccountCreationRoutes` needs `clientIp`** (`forwardedForClientIp()` behind Amplify Hosting). **Open mode needs `siteWebAclArn`** in the preset and AWS WAF's script on the sign-up page. **`createSiteWebAcl` needs `accountCreation`**. After each deploy of an open site, run the WAF smoke test (README section 11).
- Pass the family to `createSignInHelp({ theme })` so a Super admin's override can use the family's domains.
- `PendingRequestsTable`'s `actions` gains `declineRequests` (`people.forms.declineRequests`).
- The screens' link props (`signUpHref`, `requestAccessHref`, `termsUrl`, `privacyNoticeUrl`, `stepUpHref`, `deletedPath`, `signedOutPath`, `signInHref`) must be a site path or an http(s) URL; anything else throws when the screen renders. Pass `SignIn`'s `passkey={{ relyingPartyId }}` once passkeys are on.
- `AccessRequestTable` keeps no point-in-time backups by default; pass `pointInTimeRecovery: true` only if the privacy notice says backups keep requests longer.
- **The auth matrix needs a `codeOnlyMember` persona** (`EMAILED_CODE_ONLY_MEMBER`) on every site (pass `requireFirstCredential: false` only if the server turns the rule off), and `routesFromNextBuild` needs the chooser page in the build (or `firstCredentialPath`). Sign-up sites' `FRESH_SIGN_UP_MEMBER` now has a passkey.

## [0.1.7-alpha.1] - 2026-10-18

Screens name items by the app's noun and the item's name, never by ID (register rule C5; [ADR 0022, amendment](docs/decisions/0022-resource-roles.md#amendment-2026-10-18-items-by-noun-and-name-never-by-id)). A revision of 0.1.7-alpha: 0.1.8 is the next feature release.

### Fixed

- **Activity lines** named items by key (`project:abc`) and said "item": they now say "the project “Roads 2027”" (or "a project"), from the app's current names (`describeActivity(entry, names, { items })`, `<ActivityLog items>`), else the noun and name recorded on the row, else the type. People without an email on file read "an account with no email on file", never a `sub`.
- **Results and messages** use the item's name where the app can say it (`resourceName`), else "this project": access changes, refusals, the conflict message ("Who has access to this project changed…"), creating ("Created the project “Roads 2027”."), and `requireResourceRole`'s and `listMyResources`'s 503 messages ("Access to this project couldn't be checked").
- **The admins' invite alert** no longer shows an item's ID when its name is unknown.
- **Audit call labels** say the noun ("TransactWriteItems project access", "App: create the project").

### Added

- Access rows record `item: { noun, name }` as of the change. `removeResourceMemberships` returns `message` (what was removed, and which items have no Manager now, by name), and the People page's disable result shows it; its partial-failure error names the items too (`describeAwsError` shows an error's `userMessage`). `itemPhrase`, `ActivityItem`, and `DescribeActivityOptions` from `auth-kit/admin`.
- `src/admin/invite-core.ts` (internal, shared by every invite flow): documented, with `INVITE_CALLS` (the audit labels) and `removeInvitedAccount` (the undo) beside `createInvitedAccount` and `sendInviteEmail`.

## [0.1.7-alpha] - 2026-10-18

Resource roles: Manager, Contributor, Reader on one item, combined with the site-wide roles (David's decision; [ADR 0022](docs/decisions/0022-resource-roles.md)). Pre-release. Two renames keep their old names, deprecated, for one release; see Migration.

### Security

- **One check for every item, combined with the site role.** `requireResourceRole(type, id, need)` allows an action when the site role grants it on every item (by capability: `content.read` sees, `content.edit` edits, `people.manage` manages access and invites) or the person's role on the item does. Someone who can't see the item gets 404, the same as an item that doesn't exist; someone who can see it but not do this gets 403; unreadable memberships are 503, never a pass. An ID that can't name an item gets nothing, not even the site floor.
- **Every item keeps a Manager, even with two Managers acting at once.** Each change to an item's access is one DynamoDB transaction conditioned on the version it read; the last Manager can't be removed, demoted, or leave, except by a site admin who manages people naming the new Manager in the same step.
- **Every access change is audited** (intent → transaction → result, with the person and the item named), and refusals by anyone who can see the item are logged. Access changes re-read the acting person live, so a demoted admin loses the site floor at once.
- **A Manager's invite is Member-level and reported.** It creates an account with no admin role and access to that one item; the admins who manage people (owner included) are alerted every time; if the alert or the invite email fails, the account and the membership are removed again; with no alert configured, invites are refused.
- **Least privilege for the membership table:** the app's role gets `GetItem`, `PutItem`, `DeleteItem`, and `Query` on it (transactions of Put and Delete need nothing more); deletion protection, point-in-time recovery, retained on stack delete, and `DeleteTable` denied to everyone outside sandboxes.

### Added

- `auth-kit/resources`: `defineResourceTypes` (nouns, per-type actions within startup-checked rules, `selfServiceCreate` and `sharedDirectory`, both off by default); `createDynamoResourceStore` and `createMemoryResourceStore` (the `ResourceAccessStore` contract); `createResourceActions` with `listAccess`, `add`, `grant`, `changeRole`, `remove` (and leaving), `invite`, `create` (an item's access and the app's record as one audited change), `deleteResourceAccess`, `removeResourceMemberships`, and `forms`; `checkAccessChange`, `decideResourceAccess`, `neededActions`, `createPermission`, `resourceAccessCopy`; `RESOURCE_AUDIT_ACTIONS` (`resources.create`, `.add`, `.changeRole`, `.remove`, `.invite`, `.delete`); `RESOURCE_TABLE_SCHEMA`.
- The vocabulary in `src/shared/policy.ts` (from `auth-kit/server` and `auth-kit/resources`): `RESOURCE_ROLES`, `RESOURCE_ROLE_LABEL` (Manager, Contributor, Reader), `RESOURCE_ROLE_RANK`, `resourceRoleDescriptions(noun)` and `RESOURCE_ROLE_DESCRIPTIONS`, `RESOURCE_ACTIONS` (`view`, `edit`, `manage-access`, `invite`), `RESOURCE_ACTION_LABEL`, `DEFAULT_RESOURCE_ROLE_ACTIONS`, `RESOURCE_SITE_FLOOR`, `RESOURCE_POLICY`, and `RESOURCE_ACCESS_MATRIX` (site roles and resource roles × actions, built from the constants the server uses).
- `auth-kit/server`: the `resources: { types, store }` option; `requireResourceRole`, `resourceAccess`, `listMyResources`; `pages.requireResourceRole` (403 and 404 render the not-found page).
- `auth-kit/resources/ui`: `WhoHasAccess` ("Who has access to this {noun}": role chips; add by email with a role picker giving each role's can and can't; an address with no account turns into the invite form; remove and leave; the last-Manager messages; "Site admins can also see and edit this {noun} (view-only admins can only see it)."), `ResourceRolePicker`, `ResourceRoleChip`, `ResourceRolesSummary` (for the site role picker's `resourceAccess` slot), `ResourceAccessTable`.
- `auth-kit/admin/cdk`: `ResourceAccessTable` with `grantApp`. `auth-kit/admin`: `resourceAccessAppPolicy`, `RESOURCE_ACCESS_APP_ACTIONS`, `renderResourceInviteAlertEmail`, `ResourceInviteNotifier`; the SES mailer's `resourceInviteSent` (and `renderResourceInvite`); `InviteEmail.item` (the invite email names the inviter and the item).
- `auth-kit/testing/matrix-server`: `resources`, an in-memory membership store shared by every bundle.
- The Activity page describes access changes ("gave access to m-2@example.org · project:p-1: no access → Contributor").

### Changed

- **Deprecated:** `requireRecordAccess` and `RecordAccessRule` (use `requireResourceRole`); `PeopleAdminConfig.removeRecordMemberships` (now `removeResourceMemberships`; both at once, if different, is refused). Both old names work unchanged for this release.
- The disable row records `after.resourceMemberships` (was `recordMemberships`).
- The People invite's account steps moved to `src/admin/invite-core.ts`, shared with a Manager's invite; behavior unchanged.
- The e2e fixture's records are on resource roles: created with their Manager and checked by `requireResourceRole` on real Next.js bundles.

### Migration

Deploy `ResourceAccessTable` and grant the server role (`grantApp`, or `resourceAccessAppPolicy`). Declare the app's types with `defineResourceTypes` and pass `resources: { types, store }` to `createServerAuth`. For records that kept an owner field: give each owner a Manager membership (a one-time script through `create`), then replace `requireRecordAccess(user, record, { owner, coveredBy })` with `requireResourceRole(type, id, 'view')` (the site floor replaces `coveredBy`). Rename `removeRecordMemberships` to `removeResourceMemberships` and pass `createResourceActions(…).removeResourceMemberships`. [ADR 0022](docs/decisions/0022-resource-roles.md#migration) has the details.

## [0.1.6-alpha] - 2026-10-18

Backdrops: a site's identity behind the fixed sign-in card. Pre-release.

### Added

- **`auth-kit/backdrops`** ([ADR 0021](docs/decisions/0021-backdrops.md)): seeded, generative art behind the sign-in card, in each family's palette. Eight styles (`magnetic-dots`, `contours`, `flow-lines`, `watercolor`, `aurora`, `stained-glass`, `constellation`, `ripples`) and `painted`, a slot for a finished image with a blur-up placeholder. Framework-free: `renderBackdrop(canvas | svg, { style, seed, styleVersion, family | palette, interactive, reducedMotion, card })` returns a controller (`pause`, `resume`, `update`, `stats`, `destroy`); `drawBackdropStill` draws one frame anywhere. No dependencies (a seeded generator and simplex noise are in the package).
- Enforced for every style: reduced motion draws one still frame; the loop stops while the tab is hidden or the canvas is off-screen; at most 30 frames per second and 2 backing pixels per CSS pixel; no allocation on the per-frame path; light palettes and slow motion; the canvas is `aria-hidden` and `pointer-events: none`, with passive window-level listeners, so clicks always reach the card and taps on it never reach a style. Nothing fades or veils the art around the card.
- `cardContrast(family)`: the card's text, links, button, and focus ring against WCAG 2.2 AA, and its edge (a 1px family-tinted border, `BACKDROP_FAMILIES[family].card.border`, or its surface) at 3:1 against every color the family's backdrops use.
- Choosing and locking: `backdropVariations({ style?, family, count, salt })` (nine seeds per salt; mixed styles by default), `randomSalt`, `defaultBackdrop(siteName)` (a proposal only), and `backdropLockProblems(stored)` for a site's build to refuse a backdrop that isn't stored as the literal `{ style, seed, styleVersion, locked: true }`.
- **Frozen style versions.** Each released style version is its own file and never changes, and the kernel it draws with (`kernel/v1`) is frozen too, so a locked backdrop draws the same picture on every later auth-kit; `test/backdrops/frozen.json` pins a hash of each version's drawing. A site moves to a newer version only by choosing it in the picker.
- **`auth-kit/backdrops/react`**: `<Backdrop style seed styleVersion family>`, the client component that sits behind the card (server-renders as a block in the page color; never breaks the page on a bad option). `backdropStyles`: an optional fade-in.
- **`auth-kit/backdrops/picker`** (dev only): `<BackdropPicker>`, nine variations behind the site's real card, a style filter, a family preview, a phone or desktop frame, Shuffle, a large view with "Use this one", and side-by-side upgrades when a locked style has a newer version. It carries `BACKDROP_PICKER_MARKER`, and `check-prod-build` now fails a production build that contains it.
- `SignIn` takes `emailHint`: an example address shown as the email field's placeholder, under the always-visible "Email address" label.
- `npm run demo:backdrops`: every style in every family (`docs/backdrops/`), served on 127.0.0.1.

### Changed

- `check-prod-build` (and `checkProductionBuild`'s default markers) also looks for the backdrop picker's marker.
## [0.1.5-alpha] - 2026-10-18

Site-wide roles: one owner, an explicit admin ladder, and Transfer ownership (David's decision; [ADR 0020](docs/decisions/0020-site-wide-roles.md)). Pre-release. **Breaking:** group names, capabilities, and the owner alerts changed; see Migration.

### Security

- **Exactly one owner, never granted.** The owner is the `owner` group. Nobody can grant it by invite or role change, not even the owner (`owner_transfer`); it moves only by `people.transferOwnership`, which only the owner can start, only to an enabled account that has signed in, with a reason, the new owner's address typed out, and a sign-in in the last five minutes. The new owner is added before the previous one is removed (who becomes Super admin), so a failure partway can leave two owners, never none; both are emailed, and if that email can't be sent the transfer is undone. Nobody disables, demotes, or deletes the owner (`last_owner`), and the invite-expiry sweep keeps them (its `OWNER_GROUP` is now `owner`).
- **Only the owner grants Super admin, and the owner is told.** You grant and act only below your own level, so Super admins manage every role below theirs but not each other. A Super admin grant needs a recent sign-in and an alert to the owner (`superadminGranted`), and is undone if the alert fails; before, owners made other owners and every owner was emailed.
- **The People table flags a site without exactly one owner.** Zero: the owner role can't be granted in the app, so the message names the break-glass path. More than one: an owner may change another owner's role while the live count is two or more (an unknown count is a "no").

### Added

- The ladder in `src/shared/policy.ts`: `STANDARD_GROUPS` = `owner`, `superadmin`, `admin-content-people`, `admin-content`, `admin-view` (precedence in that order); `ADMIN_ROLE_RANK`; `ADMIN_ROLE_LABEL` (Owner, Super admin, Admin – content & people, Admin – content only, Admin – view only); `MEMBER_ROLE`, `MEMBER_LABEL`, `SiteRole`; `ROLE_DESCRIPTIONS` (one line each of can and can't, Member included); `ROLE_MATRIX` (rows: each role then Member; columns: View everything, Edit any content, Manage people, Security, exports, deletion, Owner-only pages), built from the capability map; `ROLE_MATRIX_CAPABILITIES`; `OWNER_GROUP = 'owner'`; `RETIRED_GROUPS`.
- `STANDARD_CAPABILITIES` as a ladder: `admin-view` holds `content.read`, `people.read` (new), and `audit.read`; `admin-content` adds `content.edit`, `content.publish`; `admin-content-people` adds `people.manage`, `roles.manage`; `superadmin` adds `settings.security`, `data.export`, `data.delete`; `owner` adds `owner.private` and `owner.transfer` (new).
- `people.transferOwnership` (and `forms.transferOwnership`, `TransferOwnershipInput`, audit action `people.transferOwnership`); `roleOptions` (the picker's choices with can/can't and why each is unavailable), `roleLabel` and `isStandardGroup` from `auth-kit/admin`; `ownerCountWarning`, `SUPERADMIN_GRANT_NOTE`, `TRANSFER_OWNERSHIP_NOTE`, `OWNER_ROLE_NOTE`, `RESOURCE_ACCESS_NOTE`.
- `auth-kit/admin/ui`: `RolePicker` (each role's label and one-line can/can't; unavailable ones disabled with the reason; the owner shown apart, with "Transfer ownership…" for the owner; "Compare roles"; the note "These roles are for running the site. Access to individual projects, plans, and other items is managed on each one."), `RoleMatrixTable`, `CompareRoles`, `ResourceAccessNote`, `TransferOwnershipDialog`. `InviteForm`, `RoleChangeDialog`, and `PeopleTable` take `resourceAccessHref` and `resourceAccess` for the item-access section a site adds; `PeopleTable` takes `actions.transferOwnership`.
- `OwnerAlertNotifier.ownershipTransferred`, `OwnershipTransferAlert`, `renderOwnershipTransferEmail`; the SES mailer sends it to both owners in one message.

### Changed

- **Breaking:** the groups. `superadmin` is now Super admin, one rank below the owner; `admin`, `editor`, and `viewer` are retired (refused as app roles and persona groups, with the new name in the message). Deploying the preset deletes those three groups and their memberships; see Migration.
- **Breaking:** `OwnerAlertNotifier.ownerGranted` → `superadminGranted`; `OwnerGrantAlert` → `SuperadminGrantAlert`; `renderOwnerAlertEmail` → `renderSuperadminGrantEmail`; the SES mailer's `renderOwnerAlert` → `renderSuperadminGrant` (and new `renderOwnershipTransfer`); `OWNER_GRANT_NOTE` → `SUPERADMIN_GRANT_NOTE`; `ownerAlerts` may supply either method.
- `listPeople` needs `people.read` (every admin role) instead of `people.manage`, so view-only and content-only admins see the list; every action still checks its own capability. `data.delete` is held by the owner and Super admins.
- The role picker is radio buttons with descriptions instead of a `<select>`; the invite form defaults to Member. An invite as Admin – content & people or Super admin needs a reason.
- Dev personas: one per new role (`defaultPersonas`), and `parsePersonas` refuses more than one owner persona.
- No screen says "record": People-page copy says "item", and the last sign-in gap reads "— not tracked".

### Migration

Map `superadmin` → `superadmin` (and pick one person as the owner), `admin` → `admin-content-people`, `editor` → `admin-content`, `viewer` → `admin-view`. Write down each old group's members before deploying (the deploy deletes `admin`, `editor`, and `viewer`), deploy, add one person to `owner` in the Cognito console (the only break-glass step), then re-grant the rest from the People page. Update the site's capability file, `personas.json`, and the renamed exports above. [ADR 0020](docs/decisions/0020-site-wide-roles.md#migration-from-superadmin--admin--editor--viewer) has the steps.

## [0.1.4-alpha] - 2026-10-18

The invite-expiry sweep keeps the site's last owner. Pre-release.

### Security

- **The invite-expiry sweep never disables the site's last owner** (David's decision). `people.expireStaleInvites()` and `InviteExpirySweep` disabled every invite unused after 7 days, owners included, so a site whose only owner hadn't signed in yet lost its owner. Now an expired owner invite is disabled only while another enabled owner remains (read live with `ListUsersInGroup`, not counting anyone the run tried to disable): with two owners, the unused one is still disabled. The last owner keeps their account and role; the run writes a refused audit row ("skipped: last owner") and warns them ("Your owner invite to {Site} hasn't been used"), plus a separate copy to an optional fallback address, on the first run after the invite expired and then once a day. Non-owner invites expire as before. The owner role is read from `OWNER_GROUP` in the shared policy (today `superadmin`), not named in the sweep. [ADR 0019](docs/decisions/0019-invite-expiry-sweep.md#amendment-2026-10-18-never-the-owner), amended.
- **Fail closed toward keeping the owner.** An owner count the sweep can't read skips the owner (a refused row, `owner_count_unknown`) and fails the run. A due invite whose groups can't be read is skipped and reported too; before, it was disabled as if it had no groups, keeping its roles.

### Added

- `InviteExpirySweep` `ownerWarnings` (`siteName`, `from`, `sesIdentity`, `signInUrl`, `fallbackEmail`, `configurationSet`): the warning's settings, and `ses:SendEmail` from that identity only. Without it, a run that skips a last owner fails (and alarms) instead of emailing.
- `OwnerInviteWarningNotifier` and `renderOwnerInviteWarningEmail`; `createSesInviteMailer` implements `ownerInviteUnused` (one message per recipient), and `createPeopleActions` uses it for `expireStaleInvites`.
- `SweepResult.skipped` (`SweepSkip`: who was warned, and any problem), `OwnerWarningOptions`, `LAST_OWNER_SKIP_MESSAGE`; `createInviteExpirySweep` takes `ownerWarnings` and `runEveryMinutes`.
- `inviteExpirySweepPolicy` takes `sesResourceArns`.

### Changed

- The sweep's role may also call `ListUsersInGroup` (`INVITE_EXPIRY_COGNITO_ACTIONS`). Redeploy the construct for the new permission.
- The scheduled function fails a run whose last-owner skip couldn't warn anyone or be logged, and its log line redacts any address an AWS error message quotes.

## [0.1.3-alpha] - 2026-10-17

Fixes for what the first live deploy (a demo site made from [site-auth-kit-template](https://github.com/davidyokum/site-auth-kit-template)) revealed. Pre-release.

### Security

- **The sign-in screens are the same for every address until a factor is proven.** Under `PreventUserExistenceErrors` an unknown address was never offered emailed codes, while an unused invite can use only emailed codes, and `SignIn` showed Cognito's per-account answer ("Choose how to sign in" with the account's own methods; "Check your email" only when a code was sent). Now an account without the requested factor gets what an unknown address gets: a passkey prompt that finds nothing, "don't match" for a password, or "Check your email" with nothing sent, naming the typed address. **Changed:** `SignIn` has no method chooser and no longer shows Cognito's masked address. New for custom screens: `isFirstFactorUnavailable`, `decoyPasskeyPrompt`, `answerSimulatedCode`. Cognito's responses still differ on the wire; [ADR 0018](docs/decisions/0018-same-screens-for-every-address.md) says what's verified and what to check live.
- **Invite expiry is enforced.** `InviteExpirySweep` (`auth-kit/admin/cdk`): EventBridge Scheduler runs the sweep hourly in a Lambda, as `system:invite-expiry`, writing audit intent and result rows. The function's role may call only `ListUsers`, `AdminListGroupsForUser`, `AdminDisableUser`, and `AdminRemoveUserFromGroup` on its pool, `PutItem` on the audit table, and write its own log; the scheduler's role may only invoke it. Optional alarms on a failed run and a dropped invocation. Its code is a self-contained bundle in the tarball (`dist/lambda/invite-expiry/index.mjs`). [ADR 0019](docs/decisions/0019-invite-expiry-sweep.md).

### Added

- `waf.signInRule` and `waf.overallRule` (`'count'` or `'block'`) on the preset's web ACL and `createSharedAuthWebAcl`. Defaults: the sign-in rule counts, the overall rule blocks. [ADR 0017](docs/decisions/0017-per-rule-waf-modes.md).
- `AuditLogTable.grantAppend` (`PutItem` only), `inviteExpirySweepPolicy` and `INVITE_EXPIRY_COGNITO_ACTIONS`, `INVITE_EXPIRY_ACTOR`.

### Changed

- **Breaking:** `waf.action` is retired (it set both rules); it's refused with a message naming `signInRule` and `overallRule`. The preset's own web ACL now counts sign-in attempts by default instead of blocking them; set `signInRule: 'block'` after a week of counts.
- The sweep and `describeAwsError` moved to their own modules; `auth-kit/admin` exports them as before.

### Fixed

- The preset quotes the pool's sender name when it holds RFC 5322 specials (`formatSender`): unquoted, `Example Site (NC OSBM)` reads as the name "Example Site" plus a comment, which mail clients may drop. A backslash in `email.fromName` is refused.

### Documentation

- The WAF sign-in rule's header match was verified live: Cognito forwards the bare operation name (`x-amzn-cognito-operation-name: InitiateAuth`). README "Count first, then block the sign-in rule"; ADR 0004 and 0013 amended.
- `FactorConfiguration` is hidden by the AWS CLI's `describe-user-pool` but present in the raw API response, and allowed first factors live on the pool, not the app client (ADR 0001). The README's "Verify on the first sandbox deploy" is now "Verified on a live pool, and what's left".

## [0.1.2-alpha] - 2026-10-17

Fixes for the issues found while building [site-auth-kit-template](https://github.com/davidyokum/site-auth-kit-template) (#7–#11). Pre-release.

### Security

- **`TOTPEnrollmentGate` can't mask the server's answer (#7).** It rendered only a status on the server, so around a layout's children it turned a nested page's `notFound()` 404 into a 200. Its children now always render, server and browser, inside a wrapper that's `hidden` until the check passes. New `serverChecked` shows them from the first paint after the page's own guard. The README places the gate inside `/account`, not around a layout. **Changed:** the gate's root element is always present, with the children in a new `content` slot. [ADR 0015](docs/decisions/0015-gate-renders-its-children.md).
- **The proxy drops client-sent `Content-Security-Policy` request headers**, so the nonce Next stamps on scripts only ever comes from the app.

### Added

- **The auth matrix's server mode (#9).** `auth-kit/testing/matrix-server` (dev only, behind a `withDevKit` alias): `matrixServerOverrides()` gives `createServerAuth` the test issuer's keys (with a fetcher that never reaches the pool's JWKS) and a scripted Cognito, and `createPeopleActions` a read-only People client, a refusing mailer, and an in-memory audit log, built per bundle. `startMatrixServer` (in `auth-kit/testing`) runs `next dev` with the fixture and no AWS and returns cookie personas; `matrixFixture`, `matrixServerEnv`, `parseMatrixFixture`. `withDevKit` takes several aliases (`DEV_ALIAS`, `DEV_MATRIX_ALIAS`). `check-prod-build` also fails on the matrix module's marker. [ADR 0016](docs/decisions/0016-matrix-server-mode.md).
- **`withAuthProxy({ headers })` (#11):** request headers for every pass-through and response headers for every response (redirects and refusals too); reserved session, client-address, auth-kit, and Next headers throw. `nonceCspHeaders(policy)` builds a per-request nonce CSP with it. README section on CSP with the proxy.
- **"Couldn't check" in production error boundaries (#10).** `AuthUnavailableError` carries its own `digest` (`AUTH_KIT_AUTH_UNAVAILABLE;<reference>`), which Next keeps when it redacts server errors; `isAuthUnavailableError(error)` (from `auth-kit/client` and `auth-kit/server`) reads it. README `error.tsx` example.
- `AWS_BLOCKED_ENV` in `auth-kit/testing`; auth-kit's own tests run with it, with a canary.
- An end-to-end test on a real Next 16 fixture app (`npm run test:e2e`, in CI): build, the full matrix on `next dev`, `next start`.

### Fixed

- **The origin check under `next dev` (#8).** Next rewrites `request.url`'s host to `localhost`, so without `expectedOrigin` every POST from `app.localhost` or `127.0.0.1` failed with `origin_mismatch`. In development only, with `request.url` and `Host` both loopback, the browser's origin (`Host`) counts too. A configured `expectedOrigin` still wins, and the README now sets it in every environment.
- **README (#10):** the admin example's step-up link is `signInUrl('/admin/people', { reauth: true })` (it used `?step-up=1`, which the sign-in page doesn't read, with no return path); the template is linked instead of "coming later".

## [0.1.1-alpha] - 2026-10-17

Phase 2 of `auth-kit/client` and `auth-kit/dev`, and the fixes from the [2026-10-17 security review](docs/reviews/2026-10-17-fable-review.md). Pre-release; some APIs changed (marked **Breaking**).

### Security

- **Auth matrix checks each route's own guard (H1).** Every case also runs with the proxy stepped aside (honored only outside production builds, with `AUTH_KIT_MATRIX=1`, on a localhost URL), so a route relying on the proxy for its 401 fails. **Breaking:** `appRoutes` is required (`routesFromNextBuild()` reads Next's build manifests); uncovered and mistyped routes fail; each row must expect some persona to succeed. New: `expectWithoutProxy`, `exists: false`, `handlerRequest`. ADR 0014.
- **Server-side refresh only for genuine expired sessions (M1).** The proxy refreshes only an Amplify cookie session whose access token is signed by this pool for this client and merely expired, with a refresh-token cookie; never anonymous, forged, or bearer requests. Refreshes are limited per person and per instance, back off after failures, and are shared by concurrent requests (`refreshLimits`, `onRefresh`). Tokens that merely expired are now 401 `token_expired`.
- **Secure server-written token cookies (M2).** `amplifyCookieRuntimeOptions` sets `secure: true` explicitly (`localDevOrigin` drops it for http://localhost only). Browser-written cookies get the same lifetime from `configureAuthClient`.
- **Default-deny can't be configured away (M3).** `publicRoutes` that match everything (`'/*'`, catch-all RegExps) or unanchored RegExps throw at startup; malformed paths and unknown options throw.
- **Release tarballs (M4).** **Breaking:** install from the attested release tarball, not `github:`; the `prepare` script is gone. Dependabot added. ADR 0012.
- **Low items.** Token claim shape and time policy checked, `NaN` cache lifetimes refused, authenticator cache keyed by person and token (L1); cookie parsing matches Next's (L2); public routes overwrite `x-auth-kit-path` (L5); **Breaking:** `getUser()` applies the authenticator rule (L6); `expectedOrigin` for the origin check (L7); stricter preSignUp address parsing (L8).

### Added

- `auth-kit/client` (phase 2): `SignIn` (passkey first, password + TOTP, emailed code; every challenge the standard's pools return; step-up), `ChooseFirstCredential` (first sign-in after an invite), `AuthenticatorSetup`, `TOTPEnrollmentGate`, `MyAccount` (passkeys with a last-way-in guard, authenticator, password, sign out everywhere), `PasswordForm` with a Have I Been Pwned range check, `configureAuthClient` (token cookies expire with the refresh token), and the Amplify calls behind them as functions. Unstyled, accessible markup with `data-auth-kit` slots and `classNames`. [ADR 0008](docs/decisions/0008-client-in-the-browser.md) records where Amplify v6 differs from the standard.
- `auth-kit/dev` (phase 2): `personas.json` in the primer's shape and `parsePersonas`; `seedPersonas` and `npx auth-kit init-personas` / `seed-personas` (refuses anything but a sandbox pool, asserts the account from the pool's ARN, converges users, passwords, groups, and authenticators, idempotent, secrets only in git-ignored `.env.local`); `createDevKit` with the "Sign in as…" route (request gates including `127.0.0.1`/`[::1]` and a proxy-header gate, same-site writes, a check of the dev server's listening sockets, a cached sandbox check, 404 on every refusal, Amplify's own cookies); `withDevKit` for `next.config.ts`; `checkProductionBuild`, `checkDevRouteAbsent`, and `npx auth-kit check-prod-build` / `check-dev-route`. Personas are enrolled in TOTP so the authenticator rule holds ([ADR 0009](docs/decisions/0009-localhost-kit.md)).
- `auth-kit/dev/menu`: `PersonaMenu`, the dev-only "Sign in as…" menu.
- `auth-kit/ribbon`: `EnvironmentRibbon`, `ViewAsBanner`, `environmentMetadata`, `viewAsMetadata`, `resolveEnvironment` (safe in production builds).
- The `auth-kit` command (`bin`).
- `auth-kit/admin`: `createPeopleActions` (list, invite, resend, change role, disable, re-enable, sign out everywhere, delete, invite expiry, Activity, FormData adapters), each checked live and guarded, with step-up for grants and deletes; `createDynamoAuditLog` and `createMemoryAuditLog` (append-only: conditional `PutItem` and `Query` only); `runAudited` and `recordChange` (intent → calls → result); `createInviteExpirySweep`; `createSesInviteMailer`; a Cognito quota limiter with backoff; IAM policy builders.
- `auth-kit/admin`: owners may make owners, but each owner grant needs a recent sign-in and alerts every owner (`ownerAlerts`, default the SES mailer's `ownerGranted`); with no notifier it's refused, and if the alert fails the grant is undone.
- `auth-kit/admin/ui`: `PeopleTable`, `InviteForm`, `RoleChangeDialog`, `ActivityLog`, `LostPasskeyGuide`.
- `auth-kit/admin/cdk`: `AuditLogTable` (deletion protection, point-in-time recovery, stream, a resource policy denying item edits, optional tamper alerts).
- Shared web ACL: `waf: { webAclArn }`, `createSharedAuthWebAcl`, `associateAuthWebAcl`. **Breaking:** `waf: false` requires `acknowledgeNoRateLimit: true`; `waf.enabled` is retired; `AppliedAuthStandard.webAcl` became `waf`. ADR 0013.
- `createServerAuth` validates its options at startup; `requireUser` reports `invalid_token` / `token_expired`.

### Changed

- `auth-kit/client`: the phase-1 stubs are replaced. `SignInScreen` is now `SignIn`, `AuthenticatorEnrollmentGate` is `TOTPEnrollmentGate`, sign-in functions return a `SignInStep`, and `NotImplementedError` is no longer exported from this subpath.
- `DEV_POLICY.route` is `/api/dev/sign-in`. `personas.json` entries use `key`/`email`/`groups` instead of `role`/`appRoles`. `checkProductionBuild` returns a result instead of rejecting. `auth-kit/dev` gains a `default` export condition so `next.config.ts` can load it.
- `auth-kit/admin`: `checkPeopleAction` matches role names exactly against the known set, treats any owner count that isn't a whole number ≥ 0 as a refusal, and checks the target's state; `inviteStatus` understands the admin pool's temporary-password invites and treats an unreadable creation date as expired.

### Fixed

- `auth-kit/amplify`: the app client no longer ships Amplify's hosted-UI OAuth code flow with CDK's placeholder callback (`https://example.com`). OAuth stays on only when the site configured real callback URLs; `applyAuthStandard` reports `hostedUiOAuth`.

## [0.1.0-alpha] - 2026-10-17

First pre-release. Not yet used in production.

### Added

- `auth-kit/amplify`: `standardAuthProps` and `applyAuthStandard`, a Gen 2 preset for one pool per app. Invite-only; passkey (user verification required, counts as MFA), password (15+ characters, no composition rules), and emailed code as first factors; MFA optional with TOTP (required, with no emailed codes, for `adminPool`); access and ID tokens 60 minutes, refresh 30 days (Tier 2) or 1 day (Tier 3 and admin pools), sign-in session 3 minutes; token revocation; deletion protection; SES from a verified domain identity; standard groups plus app roles; no guest credentials; Plus threat protection on Tier 3; a WAF web ACL with per-IP sign-in and overall rate rules; sandbox detection (`Environment=sandbox` tag, `ALLOW_ADMIN_USER_PASSWORD_AUTH` on sandbox clients only, no deletion protection or web ACL by default).
- `auth-kit/amplify/pre-sign-up`: `preSignUpAllowlist`, a dependency-free preSignUp handler for domain-allowlisted self-registration.
- `auth-kit/server`: `createServerAuth` with `getUser`, `requireUser` (refuses password users without TOTP), `requireGroup`, `requireCan` (with `live` re-reads and `recentSignIn` step-up), `requireRecordAccess` (404), `verifyAccessToken`; `defineCapabilities`; `safeRedirect`; cookie, origin-check, and no-store helpers; error classes and `withAuthErrors` for the 401/403/404/503 conventions; page guards.
- `auth-kit/proxy`: `withAuthProxy` (default-deny, verifies tokens, public-route allowlist) and `amplifyAdapterRefresh`.
- `auth-kit/testing`: `assertAuthMatrix` and friends, `createTestIssuer`, `amplifyCookiePersona`, `createFakeCognito`, token forgery helpers.
- `auth-kit/admin`: People-page guardrails (`checkPeopleAction`, `grantableRoles`, `inviteStatus`) and typed stubs for the actions and the append-only audit log.
- `auth-kit/dev`: dev sign-in gates, `assertSandboxPool`, persona validation, the ribbon model, and typed stubs for seeding, the sign-in exchange, the ribbon component, and the production-build check.
- `auth-kit/client`: autocomplete tokens, `afterSignInStep`, and typed stubs for the sign-in screens and My account.
- Decision records, CI (typecheck, lint, test, build on Node 22 and 24).

[0.1.3-alpha]: https://github.com/davidyokum/auth-kit/releases/tag/v0.1.3-alpha
[0.1.2-alpha]: https://github.com/davidyokum/auth-kit/releases/tag/v0.1.2-alpha
[0.1.1-alpha]: https://github.com/davidyokum/auth-kit/releases/tag/v0.1.1-alpha
[0.1.0-alpha]: https://github.com/davidyokum/auth-kit/releases/tag/v0.1.0-alpha
