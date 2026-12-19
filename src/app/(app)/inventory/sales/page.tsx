import { withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { todayISO } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { financeOptions } from "../../finance/options";
import { productOptions } from "../options";
import { DocumentDialog } from "../forms";
import { DocsTable, loadDocs } from "../docs-list";

export default async function Page() {
  const ctx = await requirePagePermission("sales.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const data = await withTenant(ctx.companyId, async (tx) => ({
    rows: await loadDocs(tx, ctx.companyId, "sale"),
    products: await productOptions(tx, ctx.companyId),
    opts: await financeOptions(tx, ctx.companyId),
  }));
  return (
    <>
      <PageHeader title={t.nav.sales}>
        {!ctx.readOnly && (
          <DocumentDialog kind="sale" products={data.products} counterparties={data.opts.counterparties} accounts={data.opts.accounts} baseCurrency={ctx.baseCurrency} today={todayISO(ctx.company.timezone)} />
        )}
      </PageHeader>
      <DocsTable rows={data.rows} kind="sale" t={t} locale={locale} base={ctx.baseCurrency} />
    </>
  );
}
