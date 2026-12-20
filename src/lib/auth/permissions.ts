export const ROLES = ["owner", "admin", "accountant", "manager", "employee"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "dashboard.view",
  "finance.view",
  "finance.manage",
  "transactions.create",
  "inventory.view",
  "inventory.manage",
  "sales.manage",
  "hr.view",
  "hr.manage",
  "payroll.manage",
  "reports.view",
  "ai.use",
  "telegram.manage",
  "members.manage",
  "settings.manage",
  "billing.manage",
  "audit.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = new Set<Permission>(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<Role, Set<Permission>> = {
  owner: ALL,
  admin: new Set(PERMISSIONS.filter((p) => p !== "billing.manage")),
  accountant: new Set<Permission>([
    "dashboard.view",
    "finance.view",
    "finance.manage",
    "transactions.create",
    "inventory.view",
    "hr.view",
    "payroll.manage",
    "reports.view",
    "ai.use",
    "audit.view",
  ]),
  manager: new Set<Permission>([
    "dashboard.view",
    "finance.view",
    "transactions.create",
    "inventory.view",
    "inventory.manage",
    "sales.manage",
    "hr.view",
    "reports.view",
    "ai.use",
  ]),
  employee: new Set<Permission>(["inventory.view", "transactions.create"]),
};

export function can(role: Role, permission: Permission) {
  return ROLE_PERMISSIONS[role].has(permission);
}
