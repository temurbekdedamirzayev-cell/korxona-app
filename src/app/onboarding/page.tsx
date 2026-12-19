import Link from "next/link";
import { Logo } from "@/components/logo";
import { requireUser, getMemberships } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CompanyCreateForm } from "./form";

export default async function OnboardingPage() {
  const user = await requireUser();
  const t = await getT();
  const has = (await getMemberships(user.id)).length > 0;
  return (
    <div className="grid min-h-screen place-items-center bg-muted/30 p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center"><Logo /></div>
        <Card>
          <CardHeader>
            <CardTitle>{t.nav.newCompany}</CardTitle>
            <CardDescription>{t.auth.registerSubtitle}</CardDescription>
          </CardHeader>
          <CardContent><CompanyCreateForm /></CardContent>
        </Card>
        {has && <p className="text-center text-sm"><Link href="/dashboard" className="text-primary hover:underline">← {t.common.back}</Link></p>}
      </div>
    </div>
  );
}
