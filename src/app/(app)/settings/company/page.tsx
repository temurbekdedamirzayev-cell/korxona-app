import { requirePagePermission } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { CompanyForm } from "../forms";

export default async function CompanySettingsPage() {
  const ctx = await requirePagePermission("settings.manage");
  const t = await getT();
  return (
    <>
      <PageHeader title={t.settings.company} />
      <Card className="max-w-3xl"><CardContent className="pt-5"><CompanyForm company={ctx.company} /></CardContent></Card>
    </>
  );
}
