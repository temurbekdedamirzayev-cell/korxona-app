import { and, eq, isNotNull } from "drizzle-orm";
import { Send, Lock } from "lucide-react";
import Link from "next/link";
import { schema, withTenant } from "@/db";
import { getCompanyContext } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { TelegramConnectForm, TelegramLinkCode } from "../forms";
import { disconnectTelegramAction, toggleDailyReportAction } from "../actions";

export default async function TelegramPage() {
  const ctx = await getCompanyContext();
  const t = await getT();
  const manage = ctx.permissions.has("telegram.manage");
  const data = await withTenant(ctx.companyId, async (tx) => {
    const [bot] = await tx.select().from(schema.telegramBots).where(eq(schema.telegramBots.companyId, ctx.companyId));
    const links = await tx
      .select({ l: schema.telegramLinks, name: schema.users.name, role: schema.memberships.role })
      .from(schema.telegramLinks)
      .innerJoin(schema.users, eq(schema.users.id, schema.telegramLinks.userId))
      .innerJoin(schema.memberships, and(eq(schema.memberships.userId, schema.users.id), eq(schema.memberships.companyId, ctx.companyId)))
      .where(and(eq(schema.telegramLinks.companyId, ctx.companyId), isNotNull(schema.telegramLinks.chatId)));
    return { bot, links };
  });
  if (!ctx.plan?.limits.telegram) {
    return (
      <Card className="grid place-items-center gap-3 p-12 text-center">
        <Lock className="size-8 text-muted-foreground" /><p className="text-muted-foreground">{t.billing.featureLocked}</p>
        <Button asChild><Link href="/settings/billing">{t.billing.choose}</Link></Button>
      </Card>
    );
  }
  const me = data.links.find((l) => l.l.userId === ctx.userId);
  return (
    <>
      <PageHeader title={t.telegram.title} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Send className="size-4 text-primary" />Bot</CardTitle>
            {data.bot && <CardDescription>@{data.bot.botUsername} · <Badge variant="success">{t.telegram.connected}</Badge></CardDescription>}
          </CardHeader>
          <CardContent className="space-y-4">
            {!data.bot ? (
              manage && !ctx.readOnly ? <TelegramConnectForm /> : <p className="text-sm text-muted-foreground">{t.telegram.notLinked}</p>
            ) : (
              manage && (
                <div className="flex flex-wrap gap-2">
                  <ActionButton action={toggleDailyReportAction} fields={{ enabled: String(!data.bot.dailyReport) }} variant="outline" size="default">
                    {t.telegram.dailyReport}: {data.bot.dailyReport ? t.common.yes : t.common.no}
                  </ActionButton>
                  <ActionButton action={disconnectTelegramAction} fields={{}} variant="destructive" size="default" confirm={t.common.confirmDelete}>{t.telegram.disconnect}</ActionButton>
                </div>
              )
            )}
            <div className="rounded-lg bg-muted/50 p-4 text-sm">
              <div className="mb-2 font-medium">{t.telegram.commands}</div>
              <ul className="grid gap-1 font-mono text-xs text-muted-foreground">
                <li>chiqim 150000 taksi · расход 150000 такси</li>
                <li>kirim 2.5mln xizmat · приход 2.5млн услуги</li>
                <li>chiqim 100$ reklama</li>
                <li>/hisobot · /hisobot hafta · /hisobot yil</li>
                <li>/balans · /qoldiq [nomi]</li>
              </ul>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t.telegram.linkTitle}</CardTitle>
            <CardDescription>{me ? <Badge variant="success">{t.telegram.linked}</Badge> : t.telegram.notLinked}</CardDescription>
          </CardHeader>
          <CardContent>{data.bot ? <TelegramLinkCode botUsername={data.bot.botUsername} /> : <p className="text-sm text-muted-foreground">—</p>}</CardContent>
        </Card>
      </div>
      {manage && (
        <Card className="mt-4">
          <CardHeader><CardTitle>{t.telegram.linkedUsers}</CardTitle></CardHeader>
          <CardContent className="px-0">
            <Table>
              <THead><TR><TH>{t.auth.fullName}</TH><TH>{t.common.role}</TH><TH>{t.common.date}</TH></TR></THead>
              <TBody>
                {data.links.map(({ l, name, role }) => (
                  <TR key={l.id}><TD className="font-medium">{name}</TD><TD><Badge variant="secondary">{t.roles[role]}</Badge></TD><TD className="text-muted-foreground">{l.linkedAt?.toLocaleString()}</TD></TR>
                ))}
                {data.links.length === 0 && <TR><TD colSpan={3} className="py-8 text-center text-muted-foreground">{t.common.noData}</TD></TR>}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
