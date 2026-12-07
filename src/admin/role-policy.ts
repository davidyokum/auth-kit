/**
 * Guarded Staged Role Builder & Policy Store (`SiteSettingsTable`, ADR 0031).
 *
 * Pure schema, catalog definitions, validation, and effective-access resolution live in
 * `../shared/role-catalog.ts` so both server modules and client components can share them cleanly.
 */
import { SITE_SETTING } from '../accounts/schema.js';
import type { SiteSettingsStore } from '../accounts/stores.js';
import {
  CORE_GOVERNANCE_ROLES,
  EMPTY_STORED_ROLE_POLICY,
  LEGACY_ADMIN_ROLES,
  MAX_CUSTOM_ROLES,
  ROLE_SLUG_PATTERN,
  STARTER_ROLE_CATALOG,
  displayRoleLabel,
  hasLegacyAdminRole,
  isOwnerRole,
  parseStoredRolePolicy,
  resolveEffectiveRoleCapabilities,
  resolveUserEffectiveAccess,
  roleKindTrackLabel,
  roleSortWeight,
  slugifyRoleLabel,
  validateRolePolicyDraft,
  type CustomRoleDefinition,
  type ResolvedUserAccess,
  type RoleCapabilityDef,
  type RoleCapabilityGroup,
  type RolePolicyCatalog,
  type RolePolicyDefinition,
  type RolePolicyKind,
  type RolePolicySnapshot,
  type RolePolicyValidationResult,
  type StoredRolePolicy,
} from '../shared/role-catalog.js';
import { ACCOUNT_AUDIT_ACTIONS } from './audit-actions.js';
import { recordChange, type AuditLogStore } from './audit.js';

export {
  CORE_GOVERNANCE_ROLES,
  EMPTY_STORED_ROLE_POLICY,
  LEGACY_ADMIN_ROLES,
  MAX_CUSTOM_ROLES,
  ROLE_SLUG_PATTERN,
  STARTER_ROLE_CATALOG,
  displayRoleLabel,
  hasLegacyAdminRole,
  isOwnerRole,
  parseStoredRolePolicy,
  resolveEffectiveRoleCapabilities,
  resolveUserEffectiveAccess,
  roleKindTrackLabel,
  roleSortWeight,
  slugifyRoleLabel,
  validateRolePolicyDraft,
  type CustomRoleDefinition,
  type ResolvedUserAccess,
  type RoleCapabilityDef,
  type RoleCapabilityGroup,
  type RolePolicyCatalog,
  type RolePolicyDefinition,
  type RolePolicyKind,
  type RolePolicySnapshot,
  type RolePolicyValidationResult,
  type StoredRolePolicy,
};

export interface SiteSettingsRolePolicyStore {
  get(): Promise<RolePolicySnapshot>;
  save(input: {
    draft: StoredRolePolicy;
    expectedVersion: number;
    reason: string;
    actor: { sub: string; email?: string };
    assignedCustomRoleIds?: ReadonlySet<string>;
    now?: Date;
  }): Promise<RolePolicySnapshot>;
  assignCustomRole(input: {
    sub: string;
    targetEmail?: string;
    customRoleId: string | null;
    reason?: string;
    actor: { sub: string; email?: string };
    now?: Date;
  }): Promise<RolePolicySnapshot>;
}

/**
 * `SiteSettingsTable`-backed Role Builder policy store with optimistic locking and `recordChange`
 * audit logging (intent → put → result). Requires no additional DynamoDB tables.
 */
export function createSiteSettingsRolePolicyStore(options: {
  catalog: RolePolicyCatalog;
  settings: SiteSettingsStore;
  auditLog: AuditLogStore;
  settingName?: string;
}): SiteSettingsRolePolicyStore {
  const settingName = options.settingName ?? SITE_SETTING.rolePolicy;

  return {
    async get() {
      const row = await options.settings.get(settingName);
      if (!row) {
        return { policy: EMPTY_STORED_ROLE_POLICY, version: 0, updatedAt: null, updatedBy: null };
      }
      return {
        policy: parseStoredRolePolicy(options.catalog, row.value),
        version: row.version,
        updatedAt: row.updatedAt || null,
        updatedBy: row.updatedBy,
      };
    },

    async save(input) {
      const reason = input.reason.trim();
      if (reason.length < 3) {
        throw new Error('auth-kit: updating the role policy requires a short reason for the audit log.');
      }
      const before = await this.get();
      const preservedAssignments = { ...(before.policy.assignmentsBySub ?? {}) };
      const assignedIds =
        input.assignedCustomRoleIds ?? new Set(Object.values(preservedAssignments).filter(Boolean));
      const draftWithAssignments: StoredRolePolicy = {
        ...input.draft,
        assignmentsBySub: preservedAssignments,
      };

      const validation = validateRolePolicyDraft(options.catalog, draftWithAssignments, {
        assignedCustomRoleIds: assignedIds,
      });
      if (!validation.ok) {
        throw new Error(`auth-kit: invalid role policy: ${validation.errors[0]}`);
      }

      const sanitized = parseStoredRolePolicy(options.catalog, draftWithAssignments);
      const now = input.now ?? new Date();

      const saved = await recordChange(options.auditLog, {
        intent: {
          actor: input.actor,
          action: ACCOUNT_AUDIT_ACTIONS.rolePolicy,
          target: { recordId: `setting:${settingName}` },
          before: { version: before.version, customRoleCount: before.policy.customRoles.length },
          after: {
            version: input.expectedVersion + 1,
            customRoleCount: sanitized.customRoles.length,
            overrideCount: Object.keys(sanitized.overrides).length,
          },
          reason,
        },
        run: async (steps) => {
          const row = await steps.call('SiteSettings.put', () =>
            options.settings.put(settingName, {
              value: sanitized,
              expectedVersion: input.expectedVersion,
              by: input.actor,
              now,
            }),
          );
          return { value: row };
        },
      });

      return {
        policy: parseStoredRolePolicy(options.catalog, saved.value),
        version: saved.version,
        updatedAt: saved.updatedAt || null,
        updatedBy: saved.updatedBy,
      };
    },

    async assignCustomRole(input) {
      const sub = input.sub.trim();
      if (!sub) throw new Error('auth-kit: custom role assignment requires a target sub.');
      const before = await this.get();
      if (input.customRoleId && !before.policy.customRoles.some((r) => r.id === input.customRoleId)) {
        throw new Error(`auth-kit: custom role "${input.customRoleId}" does not exist.`);
      }
      const nextAssignments: Record<string, string> = { ...(before.policy.assignmentsBySub ?? {}) };
      const prevRole = nextAssignments[sub] ?? null;
      if (input.customRoleId) nextAssignments[sub] = input.customRoleId;
      else delete nextAssignments[sub];

      const nextPolicy = parseStoredRolePolicy(options.catalog, {
        ...before.policy,
        assignmentsBySub: nextAssignments,
      });
      const now = input.now ?? new Date();
      const reason = input.reason?.trim() || (input.customRoleId ? 'Assign custom role' : 'Clear custom role');

      const saved = await recordChange(options.auditLog, {
        intent: {
          actor: input.actor,
          action: ACCOUNT_AUDIT_ACTIONS.customRoleAssign,
          target: { sub, ...(input.targetEmail !== undefined && { email: input.targetEmail }) },
          before: { customRole: prevRole },
          after: { customRole: input.customRoleId ?? null },
          reason,
        },
        run: async (steps) => {
          const row = await steps.call('SiteSettings.put', () =>
            options.settings.put(settingName, {
              value: nextPolicy,
              expectedVersion: before.version,
              by: input.actor,
              now,
            }),
          );
          return { value: row };
        },
      });

      return {
        policy: parseStoredRolePolicy(options.catalog, saved.value),
        version: saved.version,
        updatedAt: saved.updatedAt || null,
        updatedBy: saved.updatedBy,
      };
    },
  };
}
