import type { Permission } from "@/lib/auth/permissions";
import type { Dict } from "@/lib/i18n";

export type NavIcon =
  | "dashboard" | "transactions" | "accounts" | "categories" | "currencies" | "counterparties"
  | "products" | "movements" | "sales" | "purchases" | "production" | "employees" | "payroll"
  | "advances" | "reports" | "ai" | "company" | "members" | "billing" | "telegram" | "audit" | "admin" | "branches" | "transfers" | "checks" | "charges";

export type NavItem = { href: string; label: string; icon: NavIcon };
export type NavGroup = { label: string | null; items: NavItem[] };

export function buildNav(t: Dict, perms: Set<Permission>, isSuperAdmin: boolean): NavGroup[] {
  const groups: { label: string | null; items: (NavItem & { perm: Permission })[] }[] = [
    {
      label: null,
      items: [
        { href: "/dashboard", label: t.nav.dashboard, icon: "dashboard", perm: "dashboard.view" },
        { href: "/ai", label: t.nav.ai, icon: "ai", perm: "ai.use" },
      ],
    },
    {
      label: t.nav.finance,
      items: [
        { href: "/finance/transactions", label: t.nav.transactions, icon: "transactions", perm: "transactions.create" },
        { href: "/finance/accounts", label: t.nav.accounts, icon: "accounts", perm: "finance.view" },
        { href: "/finance/counterparties", label: t.nav.counterparties, icon: "counterparties", perm: "finance.view" },
        { href: "/finance/categories", label: t.nav.categories, icon: "categories", perm: "finance.manage" },
        { href: "/finance/currencies", label: t.nav.currencies, icon: "currencies", perm: "finance.view" },
      ],
    },
    {
      label: t.nav.inventory,
      items: [
        { href: "/inventory/products", label: t.nav.products, icon: "products", perm: "inventory.view" },
        { href: "/inventory/sales", label: t.nav.sales, icon: "sales", perm: "sales.manage" },
        { href: "/inventory/purchases", label: t.nav.purchases, icon: "purchases", perm: "inventory.manage" },
        { href: "/inventory/production", label: t.nav.production, icon: "production", perm: "inventory.manage" },
        { href: "/inventory/checks", label: t.nav.productionChecks, icon: "checks", perm: "inventory.manage" },
        { href: "/inventory/transfers", label: t.nav.transfers, icon: "transfers", perm: "inventory.view" },
        { href: "/inventory/movements", label: t.nav.movements, icon: "movements", perm: "inventory.view" },
      ],
    },
    {
      label: t.nav.hr,
      items: [
        { href: "/hr/employees", label: t.nav.employees, icon: "employees", perm: "hr.view" },
        { href: "/hr/payroll", label: t.nav.payroll, icon: "payroll", perm: "payroll.manage" },
        { href: "/hr/advances", label: t.nav.advances, icon: "advances", perm: "payroll.manage" },
        { href: "/hr/charges", label: t.nav.charges, icon: "charges", perm: "payroll.manage" },
      ],
    },
    {
      label: t.nav.reports,
      items: [{ href: "/reports", label: t.nav.reports, icon: "reports", perm: "reports.view" }],
    },
    {
      label: t.nav.settings,
      items: [
        { href: "/settings/company", label: t.nav.company, icon: "company", perm: "settings.manage" },
        { href: "/settings/branches", label: t.nav.branches, icon: "branches", perm: "settings.manage" },
        { href: "/settings/members", label: t.nav.members, icon: "members", perm: "members.manage" },
        { href: "/settings/billing", label: t.nav.billing, icon: "billing", perm: "billing.manage" },
        { href: "/settings/telegram", label: t.nav.telegram, icon: "telegram", perm: "telegram.manage" },
        { href: "/settings/audit", label: t.nav.audit, icon: "audit", perm: "audit.view" },
      ],
    },
  ];
  const out: NavGroup[] = groups
    .map((g) => ({ label: g.label, items: g.items.filter((i) => perms.has(i.perm)).map(({ href, label, icon }) => ({ href, label, icon })) }))
    .filter((g) => g.items.length > 0);
  if (isSuperAdmin) out.push({ label: null, items: [{ href: "/admin", label: t.nav.admin, icon: "admin" }] });
  return out;
}
