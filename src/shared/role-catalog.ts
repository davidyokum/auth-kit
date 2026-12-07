/**
 * Pure role-catalog, validation, and effective-capability resolution rules shared by server guards,
 * `SiteSettingsTable` policy stores (`auth-kit/admin`), and browser Admin UI (`auth-kit/admin/ui`).
 *
 * Zero AWS, DynamoDB, or Node runtime imports — safe inside `'use client'` bundles and Edge code.
 */
import { MEMBER_ROLE, OWNER_GROUP, RETIRED_GROUPS, STANDARD_GROUPS } from './policy.js';

/** Universal governance roles that stay permanently code-locked (never editable in the UI). */
export const CORE_GOVERNANCE_ROLES = ['owner', 'superadmin'] as const;

/** Optional legacy project-portal admin tiers kept for backward compatibility (ADR 0020). */
export const LEGACY_ADMIN_ROLES = ['admin-content-people', 'admin-content', 'admin-view'] as const;

/** Valid custom role ID format: lowercase slug starting with a letter, 2–32 characters. */
export const ROLE_SLUG_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;

/** Maximum custom roles stored in a single site policy document. */
export const MAX_CUSTOM_ROLES = 20;

export type RoleCapabilityGroup = 'tabs' | 'actions' | 'admin';

export interface RoleCapabilityDef {
  readonly id: string;
  readonly label: string;
  readonly group: RoleCapabilityGroup;
  /** True for administration capabilities or governance controls that can never be toggled in UI. */
  readonly locked: boolean;
  /** Plain-language explanation of what this permission allows. */
  readonly plainDescription: string;
  /** Technical enforcement summary (routes, guards, or Cognito groups). */
  readonly technicalNote: string;
}

export type RolePolicyKind = 'governance' | 'legacy' | 'baseline' | 'app' | 'custom';

export interface RolePolicyDefinition {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly kind: RolePolicyKind;
  /** Governance and legacy admin roles remain code-locked; operational and custom roles are editable. */
  readonly locked: boolean;
  readonly defaultCapabilities: readonly string[];
}

export interface CustomRoleDefinition {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly capabilities: readonly string[];
  readonly createdAt: string;
  readonly createdBy?: string;
}

export interface StoredRolePolicy {
  readonly overrides: Readonly<Record<string, readonly string[]>>;
  readonly customRoles: readonly CustomRoleDefinition[];
  /** Custom role assignment keyed by Cognito user `sub` (operational custom roles never override governance). */
  readonly assignmentsBySub?: Readonly<Record<string, string>>;
  readonly showLegacyAdminTiers?: boolean;
}

export interface RolePolicyCatalog {
  readonly capabilities: readonly RoleCapabilityDef[];
  readonly builtInRoles: readonly RolePolicyDefinition[];
  /** When true (default when the catalog defines `tabs`), every editable role must keep at least one visible tab. */
  readonly requireAtLeastOneTab?: boolean;
}

export interface RolePolicySnapshot {
  readonly policy: StoredRolePolicy;
  readonly version: number;
  readonly updatedAt: string | null;
  readonly updatedBy: { sub: string; email?: string } | null;
}

export interface RolePolicyValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export const EMPTY_STORED_ROLE_POLICY: StoredRolePolicy = Object.freeze({
  overrides: Object.freeze({}),
  customRoles: Object.freeze([]),
  assignmentsBySub: Object.freeze({}),
  showLegacyAdminTiers: false,
});

const RESERVED_SLUGS = new Set<string>([
  ...STANDARD_GROUPS,
  MEMBER_ROLE,
  ...Object.keys(RETIRED_GROUPS),
]);

function normalizeCapabilities(caps: readonly string[], knownEditable: ReadonlySet<string>): string[] {
  const unique = new Set<string>();
  for (const cap of caps) {
    if (knownEditable.has(cap)) unique.add(cap);
  }
  return [...unique].sort();
}

/**
 * Validates a staged Role Builder policy draft against every security and operational guardrail:
 * - Locked governance roles (`owner`, `superadmin`, or any `locked: true` built-in role) cannot be overridden.
 * - Locked capabilities (`locked: true` or `group === 'admin'`) can never be granted through overrides or custom roles.
 * - Every editable/custom role keeps at least one visible tab (`group === 'tabs'`) when tab capabilities exist.
 * - Custom role IDs must match `ROLE_SLUG_PATTERN`, must not collide with standard/retired/built-in roles, and cannot exceed `MAX_CUSTOM_ROLES`.
 * - Any custom role currently assigned to one or more accounts (`assignedCustomRoleIds`) cannot be deleted.
 */
export function validateRolePolicyDraft(
  catalog: RolePolicyCatalog,
  draft: StoredRolePolicy,
  options: { assignedCustomRoleIds?: ReadonlySet<string> } = {},
): RolePolicyValidationResult {
  const errors: string[] = [];
  const capById = new Map(catalog.capabilities.map((c) => [c.id, c]));
  const builtInById = new Map(catalog.builtInRoles.map((r) => [r.id, r]));
  const tabCapIds = new Set(catalog.capabilities.filter((c) => c.group === 'tabs').map((c) => c.id));
  const requireTab = catalog.requireAtLeastOneTab ?? tabCapIds.size > 0;

  for (const [roleId, caps] of Object.entries(draft.overrides ?? {})) {
    const builtIn = builtInById.get(roleId);
    if (!builtIn) {
      errors.push(`Unknown role override "${roleId}".`);
      continue;
    }
    if (builtIn.locked || (CORE_GOVERNANCE_ROLES as readonly string[]).includes(roleId)) {
      errors.push(`Role "${builtIn.label}" is code-locked and cannot be modified.`);
      continue;
    }
    const capList: readonly string[] = Array.isArray(caps) ? caps : [];
    for (const capId of capList) {
      const cap = capById.get(capId);
      if (!cap) {
        errors.push(`Unknown capability "${capId}" on role "${builtIn.label}".`);
      } else if (cap.locked || cap.group === 'admin') {
        errors.push(`Administration capability "${cap.label}" is code-locked and cannot be toggled on "${builtIn.label}".`);
      }
    }
    if (requireTab && !capList.some((c) => tabCapIds.has(c))) {
      errors.push(`Role "${builtIn.label}" must keep at least one visible tab.`);
    }
  }

  const customRoles: readonly CustomRoleDefinition[] = Array.isArray(draft.customRoles) ? draft.customRoles : [];
  if (customRoles.length > MAX_CUSTOM_ROLES) {
    errors.push(`At most ${MAX_CUSTOM_ROLES} custom roles may be defined.`);
  }

  const seenCustom = new Set<string>();
  for (const role of customRoles) {
    if (!ROLE_SLUG_PATTERN.test(role.id)) {
      errors.push(`Custom role ID "${role.id}" must be 2–32 lowercase letters, digits, or hyphens starting with a letter.`);
      continue;
    }
    if (RESERVED_SLUGS.has(role.id) || builtInById.has(role.id)) {
      errors.push(`Custom role ID "${role.id}" is reserved.`);
    }
    if (seenCustom.has(role.id)) {
      errors.push(`Duplicate custom role ID "${role.id}".`);
    }
    seenCustom.add(role.id);

    const label = typeof role.label === 'string' ? role.label.trim() : '';
    if (label.length < 2 || label.length > 48) {
      errors.push(`Custom role "${role.id}" needs a label between 2 and 48 characters.`);
    }

    const caps: readonly string[] = Array.isArray(role.capabilities) ? role.capabilities : [];
    for (const capId of caps) {
      const cap = capById.get(capId);
      if (!cap) {
        errors.push(`Unknown capability "${capId}" on custom role "${label || role.id}".`);
      } else if (cap.locked || cap.group === 'admin') {
        errors.push(`Administration capability "${cap.label}" is code-locked and cannot be assigned to custom role "${label || role.id}".`);
      }
    }
    if (requireTab && !caps.some((c) => tabCapIds.has(c))) {
      errors.push(`Custom role "${label || role.id}" must keep at least one visible tab.`);
    }
  }

  if (options.assignedCustomRoleIds) {
    for (const assignedId of options.assignedCustomRoleIds) {
      if (!seenCustom.has(assignedId)) {
        errors.push(`Cannot delete custom role "${assignedId}" while people are still assigned to it.`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Sanitizes a persisted JSON blob from `SiteSettingsTable` into a safe `StoredRolePolicy`,
 * dropping unknown or locked capabilities so a corrupted record can never escalate privileges.
 */
export function parseStoredRolePolicy(catalog: RolePolicyCatalog, raw: unknown): StoredRolePolicy {
  if (!raw || typeof raw !== 'object') return EMPTY_STORED_ROLE_POLICY;
  const obj = raw as Record<string, unknown>;
  const editableCaps = new Set(catalog.capabilities.filter((c) => !c.locked && c.group !== 'admin').map((c) => c.id));
  const builtInById = new Map(catalog.builtInRoles.map((r) => [r.id, r]));

  const overrides: Record<string, readonly string[]> = {};
  if (obj.overrides && typeof obj.overrides === 'object') {
    for (const [roleId, list] of Object.entries(obj.overrides as Record<string, unknown>)) {
      const builtIn = builtInById.get(roleId);
      if (!builtIn || builtIn.locked || !Array.isArray(list)) continue;
      overrides[roleId] = normalizeCapabilities(
        list.filter((c): c is string => typeof c === 'string'),
        editableCaps,
      );
    }
  }

  const customRoles: CustomRoleDefinition[] = [];
  if (Array.isArray(obj.customRoles)) {
    const seen = new Set<string>();
    for (const entry of obj.customRoles) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Record<string, unknown>;
      const id = typeof item.id === 'string' ? item.id : '';
      const label = typeof item.label === 'string' ? item.label.trim() : '';
      const summary = typeof item.summary === 'string' ? item.summary.trim() : '';
      const createdAt = typeof item.createdAt === 'string' ? item.createdAt : '';
      const createdBy = typeof item.createdBy === 'string' ? item.createdBy : undefined;
      if (!ROLE_SLUG_PATTERN.test(id) || RESERVED_SLUGS.has(id) || builtInById.has(id) || seen.has(id) || !label) {
        continue;
      }
      seen.add(id);
      const rawCaps = Array.isArray(item.capabilities) ? item.capabilities.filter((c): c is string => typeof c === 'string') : [];
      customRoles.push({
        id,
        label,
        summary,
        capabilities: normalizeCapabilities(rawCaps, editableCaps),
        createdAt,
        ...(createdBy !== undefined && { createdBy }),
      });
    }
  }

  const validCustomIds = new Set(customRoles.map((r) => r.id));
  const assignmentsBySub: Record<string, string> = {};
  if (obj.assignmentsBySub && typeof obj.assignmentsBySub === 'object') {
    for (const [sub, roleId] of Object.entries(obj.assignmentsBySub as Record<string, unknown>)) {
      if (sub && typeof roleId === 'string' && validCustomIds.has(roleId)) {
        assignmentsBySub[sub] = roleId;
      }
    }
  }

  return {
    overrides,
    customRoles,
    assignmentsBySub,
    showLegacyAdminTiers: obj.showLegacyAdminTiers === true,
  };
}

/** Resolves effective capabilities for a user's live Cognito groups (and optional assigned custom role). */
export function resolveEffectiveRoleCapabilities(
  catalog: RolePolicyCatalog,
  policy: StoredRolePolicy,
  groups: readonly string[],
  sub?: string,
): ReadonlySet<string> {
  const result = new Set<string>();
  const builtInById = new Map(catalog.builtInRoles.map((r) => [r.id, r]));
  const customById = new Map(policy.customRoles.map((r) => [r.id, r]));
  const editableCaps = new Set(catalog.capabilities.filter((c) => !c.locked && c.group !== 'admin').map((c) => c.id));

  const matchedGroups = groups.filter((g) => builtInById.has(g) || customById.has(g));
  const assignedCustomId = sub ? policy.assignmentsBySub?.[sub] : undefined;
  const activeRoleIds = [...matchedGroups];
  if (assignedCustomId && customById.has(assignedCustomId) && !activeRoleIds.includes(assignedCustomId)) {
    activeRoleIds.push(assignedCustomId);
  }
  if (activeRoleIds.length === 0) activeRoleIds.push(MEMBER_ROLE);

  for (const roleId of activeRoleIds) {
    const builtIn = builtInById.get(roleId);
    if (builtIn) {
      if (builtIn.locked || (CORE_GOVERNANCE_ROLES as readonly string[]).includes(roleId)) {
        for (const cap of builtIn.defaultCapabilities) result.add(cap);
      } else {
        const override = policy.overrides[roleId];
        const effective = override ?? builtIn.defaultCapabilities;
        for (const cap of effective) {
          if (editableCaps.has(cap) || builtIn.defaultCapabilities.includes(cap)) result.add(cap);
        }
      }
      continue;
    }

    const custom = customById.get(roleId);
    if (custom) {
      for (const cap of custom.capabilities) {
        if (editableCaps.has(cap)) result.add(cap);
      }
    }
  }

  for (const govRole of CORE_GOVERNANCE_ROLES) {
    if (groups.includes(govRole)) {
      const def = builtInById.get(govRole);
      if (def) {
        for (const cap of def.defaultCapabilities) result.add(cap);
      }
    }
  }

  return result;
}

export interface ResolvedUserAccess {
  readonly primaryRoleId: string;
  readonly roleLabel: string;
  readonly isCustomRole: boolean;
  readonly customRole: CustomRoleDefinition | null;
  readonly capabilities: ReadonlySet<string>;
}

/** Canonical human label for built-in site roles (`owner` → "Owner", `superadmin` → "Admin", etc.) or custom roles. */
export function displayRoleLabel(
  roleId: string | null | undefined,
  catalog?: RolePolicyCatalog,
  customRoles?: readonly CustomRoleDefinition[],
): string {
  switch (roleId) {
    case 'owner':
      return 'Owner';
    case 'superadmin':
      return 'Admin';
    case 'admin-content-people':
      return 'Admin – content & people';
    case 'admin-content':
      return 'Admin – content only';
    case 'admin-view':
      return 'Admin – view only';
    case 'member':
    case null:
    case undefined:
      return 'Member';
    default: {
      const custom = customRoles?.find((r) => r.id === roleId);
      if (custom) return custom.label;
      const builtIn = catalog?.builtInRoles.find((r) => r.id === roleId);
      return builtIn?.label ?? roleId;
    }
  }
}

/** Resolves a user's primary displayed role alongside their effective merged capabilities. */
export function resolveUserEffectiveAccess(
  catalog: RolePolicyCatalog,
  policy: StoredRolePolicy,
  groups: readonly string[],
  sub?: string,
): ResolvedUserAccess {
  const capabilities = resolveEffectiveRoleCapabilities(catalog, policy, groups, sub);
  const builtInById = new Map(catalog.builtInRoles.map((r) => [r.id, r]));
  const customById = new Map(policy.customRoles.map((r) => [r.id, r]));

  for (const gov of CORE_GOVERNANCE_ROLES) {
    if (groups.includes(gov)) {
      return {
        primaryRoleId: gov,
        roleLabel: displayRoleLabel(gov, catalog, policy.customRoles),
        isCustomRole: false,
        customRole: null,
        capabilities,
      };
    }
  }
  for (const legacy of LEGACY_ADMIN_ROLES) {
    if (groups.includes(legacy)) {
      return {
        primaryRoleId: legacy,
        roleLabel: displayRoleLabel(legacy, catalog, policy.customRoles),
        isCustomRole: false,
        customRole: null,
        capabilities,
      };
    }
  }

  const assignedId = sub ? policy.assignmentsBySub?.[sub] : undefined;
  const assignedCustom = assignedId ? customById.get(assignedId) ?? null : null;
  if (assignedCustom) {
    return {
      primaryRoleId: assignedCustom.id,
      roleLabel: assignedCustom.label,
      isCustomRole: true,
      customRole: assignedCustom,
      capabilities,
    };
  }

  const matchedGroup = groups.find((g) => builtInById.has(g) || customById.has(g));
  const primaryRoleId = matchedGroup ?? MEMBER_ROLE;
  const customGroup = customById.get(primaryRoleId) ?? null;
  return {
    primaryRoleId,
    roleLabel: displayRoleLabel(primaryRoleId, catalog, policy.customRoles),
    isCustomRole: customGroup !== null,
    customRole: customGroup,
    capabilities,
  };
}

/** Standard starter `RolePolicyCatalog` for `site-auth-kit-template` and standard sites. */
const starterCapabilities: readonly RoleCapabilityDef[] = Object.freeze([
  {
    id: 'tab.overview',
    label: 'Site workspace',
    group: 'tabs',
    locked: false,
    plainDescription: 'Can open the main signed-in application.',
    technicalNote: 'Enforced on `/app` via `pages.requireUser()`.',
  },
  {
    id: 'resources.read',
    label: 'Read projects',
    group: 'actions',
    locked: false,
    plainDescription: 'Can view projects shared with their team or account.',
    technicalNote: 'Evaluated by `auth.requireResourceRole(…, "read")`.',
  },
  {
    id: 'resources.edit',
    label: 'Contribute & edit',
    group: 'actions',
    locked: false,
    plainDescription: 'Can create or edit items where granted Contributor or Manager access.',
    technicalNote: 'Evaluated by `auth.requireResourceRole(…, "edit")`.',
  },
  {
    id: 'people.read',
    label: 'View people directory',
    group: 'admin',
    locked: true,
    plainDescription: 'Can open Admin Mode and view the account directory and roles.',
    technicalNote: 'Locked governance capability (`people.read`) in `lib/capabilities.ts`.',
  },
  {
    id: 'people.manage',
    label: 'Manage people & roles',
    group: 'admin',
    locked: true,
    plainDescription: 'Can invite, resend invites, disable/re-enable, and change operational roles.',
    technicalNote: 'Locked governance capability (`people.manage`).',
  },
  {
    id: 'audit.read',
    label: 'Audit & usage log',
    group: 'admin',
    locked: true,
    plainDescription: 'Can inspect immutable audit trails and signed-in usage activity.',
    technicalNote: 'Locked governance capability (`audit.read`).',
  },
  {
    id: 'settings.security',
    label: 'Settings, role policy & emails',
    group: 'admin',
    locked: true,
    plainDescription: 'Can update sign-in help, email welcome copy, and Role Builder policy.',
    technicalNote: 'Locked governance capability (`settings.security`).',
  },
]);

const starterBuiltInRoles: readonly RolePolicyDefinition[] = Object.freeze([
    {
      id: 'owner',
      label: 'Owner',
      summary: 'Full site governance, ownership transfer, Super admin grants, and all workspace features.',
      kind: 'governance',
      locked: true,
      defaultCapabilities: Object.freeze([
        'tab.overview',
        'resources.read',
        'resources.edit',
        'people.read',
        'people.manage',
        'audit.read',
        'settings.security',
      ]),
    },
    {
      id: 'superadmin',
      label: 'Admin',
      summary: 'Manages people, security settings, email previews, Role Builder policies, and operational roles.',
      kind: 'governance',
      locked: true,
      defaultCapabilities: Object.freeze([
        'tab.overview',
        'resources.read',
        'resources.edit',
        'people.read',
        'people.manage',
        'audit.read',
        'settings.security',
      ]),
    },
    {
      id: 'admin-content-people',
      label: 'Admin – content & people',
      summary: 'Legacy project-portal tier with content administration and limited people management.',
      kind: 'legacy',
      locked: true,
      defaultCapabilities: Object.freeze([
        'tab.overview',
        'resources.read',
        'resources.edit',
        'people.read',
        'people.manage',
        'audit.read',
      ]),
    },
    {
      id: 'admin-content',
      label: 'Admin – content only',
      summary: 'Legacy project-portal tier with site-wide content editing and read-only Admin visibility.',
      kind: 'legacy',
      locked: true,
      defaultCapabilities: Object.freeze(['tab.overview', 'resources.read', 'resources.edit', 'people.read', 'audit.read']),
    },
    {
      id: 'admin-view',
      label: 'Admin – view only',
      summary: 'Legacy project-portal tier with read-only access to the Admin workspace and content.',
      kind: 'legacy',
      locked: true,
      defaultCapabilities: Object.freeze(['tab.overview', 'resources.read', 'people.read', 'audit.read']),
    },
    {
      id: 'member',
      label: 'Member',
      summary: 'Standard signed-in member account using the workspace and shared items.',
      kind: 'baseline',
      locked: false,
      defaultCapabilities: Object.freeze(['tab.overview', 'resources.read', 'resources.edit']),
    },
]);

export const STARTER_ROLE_CATALOG: RolePolicyCatalog = Object.freeze({
  requireAtLeastOneTab: true,
  capabilities: starterCapabilities,
  builtInRoles: starterBuiltInRoles,
});

/** True when a user holds any of the legacy project-portal admin tiers. */
export function hasLegacyAdminRole(groups: readonly string[]): boolean {
  return groups.some((g) => (LEGACY_ADMIN_ROLES as readonly string[]).includes(g));
}

/** True when a role ID is the site's Owner group. */
export function isOwnerRole(roleId: string): boolean {
  return roleId === OWNER_GROUP;
}

export function roleKindTrackLabel(kind: RolePolicyKind): string {
  switch (kind) {
    case 'governance':
      return 'Governance (Locked)';
    case 'legacy':
      return 'Legacy Admin Tier (Locked)';
    case 'custom':
      return 'Custom Role (Editable)';
    case 'app':
      return 'App Role (Editable)';
    case 'baseline':
      return 'Member Baseline (Editable)';
  }
}

export function roleSortWeight(kind: RolePolicyKind, id: string): number {
  if (id === 'owner') return 100;
  if (id === 'superadmin') return 90;
  if (id === 'admin-content-people') return 80;
  if (id === 'admin-content') return 70;
  if (id === 'admin-view') return 60;
  if (kind === 'app') return 40;
  if (kind === 'custom') return 30;
  return 10;
}

export function slugifyRoleLabel(label: string): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return /^[a-z]/.test(base) ? (base.length >= 2 ? base : `${base}x`) : base ? `r-${base}`.slice(0, 32) : 'custom-role';
}
