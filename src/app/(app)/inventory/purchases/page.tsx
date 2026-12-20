import { withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { todayISO } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { financeOptions } from "../../finance/options";
import { inventoryOptions } from "../options";
import { DocumentDialog } from "../forms";
import { DocsTable, loadDocs } from "../docs-list";

export default async function Page() {
  const ctx = await requirePagePermission("inventory.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const data = await withTenant(ctx.companyId, async (tx) => ({
    rows: await loadDocs(tx, ctx.companyId, "purchase"),
    inv: await inventoryOptions(tx, ctx.companyId),
    opts: await financeOptions(tx, ctx.companyId),
  }));
  return (
    <>
      <PageHeader title={t.nav.purchases}>
        {!ctx.readOnly && (
          <DocumentDialog kind="purchase" products={data.inv.products} branches={data.inv.branches} stock={data.inv.stock} counterparties={data.opts.counterparties} accounts={data.opts.accounts} baseCurrency={ctx.baseCurrency} today={todayISO(ctx.company.timezone)} />
        )}
      </PageHeader>
      <DocsTable rows={data.rows} kind="purchase" t={t} locale={locale} base={ctx.baseCurrency} />
    </>
  );
}
