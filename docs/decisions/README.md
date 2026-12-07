# Decisions

Short records of the choices behind auth-kit: what was decided, why, and what it costs. New decisions get the next number; a reversed decision is marked superseded, not deleted.

| # | Decision |
|---|---|
| [0001](0001-passkey-first.md) | Passkey first, then password + authenticator, then emailed code (amended: admins keep a password-plus-authenticator route) |
| [0002](0002-mfa-optional-app-enforced-totp.md) | MFA optional in the pool; the app requires TOTP of password users (amended: admins) |
| [0003](0003-capabilities-not-roles.md) | Code checks capabilities, mapped from groups in one file (role list superseded by 0020) |
| [0004](0004-waf-rate-rule.md) | A WAF rate rule on every user pool |
| [0005](0005-sandbox-only-admin-password-flow.md) | `ADMIN_USER_PASSWORD_AUTH` on sandbox clients only |
| [0006](0006-preset-props-plus-l1-overrides.md) | The preset returns `defineAuth` props, then applies L1 overrides |
| [0007](0007-verify-tokens-in-auth-kit.md) | auth-kit verifies tokens itself; the Amplify adapter only refreshes |
| [0008](0008-client-in-the-browser.md) | The client runs in the browser and fills Amplify v6's gaps with two direct Cognito calls |
| [0009](0009-localhost-kit.md) | The localhost kit: TOTP personas, a checked loopback binding, a ribbon that ships and a menu that doesn't |
| [0010](0010-audit-log-intent-then-result.md) | The audit log is append-only, written as an intent before the change and a result after |
| [0011](0011-people-actions.md) | People actions: live checks, exact roles, owner grants (superseded by 0020), two invite modes, and where the primer was unclear |
| [0012](0012-release-tarballs.md) | Releases are attested tarballs built once in CI |
| [0013](0013-shared-web-acl.md) | One shared web ACL per account and Region |
| [0014](0014-matrix-without-proxy.md) | The auth matrix checks each route's own guard |
| [0015](0015-gate-renders-its-children.md) | The authenticator gate always renders its children, so it can't mask the server's answer |
| [0016](0016-matrix-server-mode.md) | The auth matrix's server mode ships in auth-kit |
| [0017](0017-per-rule-waf-modes.md) | Each WAF rule has its own mode; the sign-in rule counts first |
| [0018](0018-same-screens-for-every-address.md) | The sign-in screens are the same for every address until a factor is proven |
| [0019](0019-invite-expiry-sweep.md) | Invite expiry runs hourly, from a Lambda bundled in the package; never the owner |
| [0020](0020-site-wide-roles.md) | Site-wide roles: one owner, an explicit admin ladder, members per-item |
| [0021](0021-backdrops.md) | Backdrops: site identity behind a fixed card, locked and frozen per style version |
| [0022](0022-resource-roles.md) | Resource roles: Manager, Contributor, Reader, combined with site roles |
| [0023](0023-account-creation.md) | Account creation: four modes, sign-up as a self-invite, requests in DynamoDB |
| [0024](0024-sign-in-copy-and-family-themes.md) | Sign-in copy, families as themes, the card edge, the help route, and emails that match the card |
| [0025](0025-preview-mode.md) | Preview mode: the real card held at any screen and state, inert, through a driver; a standalone release file; screenshot tests |
| [0026](0026-smooth-backdrops.md) | Smooth backdrops: up to 60 frames a second; Contours v2 drifts smoothly and follows the pointer |
| [0027](0027-authenticator-setup-that-works.md) | Authenticator setup that works: a QR code built in, Copy that copies, the setup link on phones only |
| [0028](0028-the-owner-decides-and-the-kit-deploys.md) | The owner decides, the kit deploys: a first visit that's one code, and owner, deploy, and upgrade commands |
| [0029](0029-simple-sign-in-code-only.md) | Simple sign-in: an emailed code every time, and nothing else; "Add several at once" on the People page |
| [0030](0030-upgrades-by-pull-request.md) | Upgrades by pull request: Renovate opens one per release on every site; patches with no site steps merge on their own; each release opens with "Upgrade: … Site steps: … Security: …" |
| [0031](0031-guarded-role-builder-and-admin-mode.md) | Guarded Staged Role Builder and Universal Admin Mode: code-locked governance core, live-enforced operational tabs/actions, and SiteSettingsTable directory/usage stores |
| [0032](0032-packaged-admin-ui-and-self-service-profiles.md) | Packaged Admin Mode UI, stylesheet exports (`auth-kit/admin/styles.css`, `auth-kit/client/styles.css`), split avatar storage, self-service profile cards, and operational role upgrade queue |
