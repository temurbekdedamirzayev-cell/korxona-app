import { Lock } from "lucide-react";
import Link from "next/link";
import { requirePagePermission } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { aiEnabled } from "@/lib/services/ai";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AiChat } from "./chat";

export default async function AiPage() {
  const ctx = await requirePagePermission("ai.use");
  const t = await getT();
  return (
    <>
      <PageHeader title={t.ai.title} description={t.ai.subtitle} />
      {ctx.plan?.limits.ai ? (
        <AiChat aiKey={aiEnabled()} canCategorize={ctx.permissions.has("finance.manage")} />
      ) : (
        <Card className="grid place-items-center gap-3 p-12 text-center">
          <Lock className="size-8 text-muted-foreground" />
          <p className="text-muted-foreground">{t.billing.featureLocked}</p>
          <Button asChild><Link href="/settings/billing">{t.billing.choose}</Link></Button>
        </Card>
      )}
    </>
  );
}
