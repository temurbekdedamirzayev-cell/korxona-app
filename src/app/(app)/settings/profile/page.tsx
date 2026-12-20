import { getCompanyContext } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PasswordForm } from "../forms";

export default async function ProfilePage() {
  const ctx = await getCompanyContext();
  const t = await getT();
  return (
    <>
      <PageHeader title={t.settings.profile} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{ctx.user.name}</CardTitle></CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">{t.common.email}</span>{ctx.user.email}</div>
            {ctx.memberships.map((m) => (
              <div key={m.companyId} className="flex justify-between"><span className="text-muted-foreground">{m.name}</span><Badge variant="secondary">{t.roles[m.role]}</Badge></div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t.settings.changePassword}</CardTitle></CardHeader>
          <CardContent><PasswordForm /></CardContent>
        </Card>
      </div>
    </>
  );
}
