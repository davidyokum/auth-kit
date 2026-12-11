/** The audit `action` each People action writes (the invite-expiry sweep writes `expireInvite`). */
export const PEOPLE_AUDIT_ACTIONS = {
  invite: 'people.invite',
  resend: 'people.resend',
  changeRole: 'people.changeRole',
  transferOwnership: 'people.transferOwnership',
  disable: 'people.disable',
  enable: 'people.enable',
  signOutEverywhere: 'people.signOutEverywhere',
  delete: 'people.delete',
  expireInvite: 'people.expireInvite',
} as const;

/**
 * Account creation and self-service (ADR 0023) and site settings (ADR 0024). Sign-ups are logged as
 * the `system:sign-up` actor (there's no signed-in person yet), the unverified-account sweep as
 * `system:unverified-sweep`; a member's own delete and email change as themselves.
 */
export const ACCOUNT_AUDIT_ACTIONS = {
  signUp: 'accounts.signUp',
  deleteUnverified: 'accounts.deleteUnverified',
  approveRequest: 'people.approveRequest',
  declineRequest: 'people.declineRequest',
  /** Many requests declined in one go: one entry listing their IDs and addresses (never their typed words). */
  declineRequests: 'people.declineRequests',
  deleteOwnAccount: 'account.delete',
  requestOwnEmailChange: 'account.requestEmailChange',
  changeOwnEmail: 'account.changeEmail',
  signInHelp: 'settings.signInHelp',
  rolePolicy: 'settings.rolePolicy',
  rolePolicyReset: 'settings.rolePolicy.reset',
  personProfile: 'people.updateProfile',
  ownProfile: 'account.profile.selfUpdate',
  customRoleAssign: 'people.customRole.assign',
  roleUpgradeRequest: 'account.roleUpgrade.request',
  roleUpgradeWithdraw: 'account.roleUpgrade.withdraw',
  roleUpgradeApprove: 'people.roleUpgrade.approve',
  roleUpgradeDecline: 'people.roleUpgrade.decline',
  inviteWelcomeNote: 'settings.inviteWelcomeNote',
  inviteWelcomeSet: 'settings.inviteWelcome.set',
  inviteWelcomeReset: 'settings.inviteWelcome.reset',
  testEmailSend: 'settings.email.sendTest',
  releaseNotes: 'settings.releaseNotes',
  eligibleAdd: 'people.eligible.add',
  eligibleRemove: 'people.eligible.remove',
  eligibleClaim: 'people.eligible.claim',
} as const;

/** The system actors account creation writes as. */
export const SIGN_UP_ACTOR = Object.freeze({ sub: 'system:sign-up', kind: 'system' as const });
export const UNVERIFIED_SWEEP_ACTOR = Object.freeze({ sub: 'system:unverified-sweep', kind: 'system' as const });
export const PRE_APPROVED_ACTOR = Object.freeze({ sub: 'system:pre-approved', kind: 'system' as const });
