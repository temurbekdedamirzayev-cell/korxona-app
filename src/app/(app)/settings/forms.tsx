"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Copy, Check, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ActionForm, FormDialog, Fld, SubmitButton } from "@/components/ui/form";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import {
  addMemberAction, changePasswordAction, checkoutAction, connectTelegramAction, telegramLinkCodeAction, updateCompanyAction, updateMemberRoleAction,
} from "./actions";

export function CompanyForm({ company }: { company: { name: string; tin: string | null; phone: string | null; address: string | null; timezone: string; baseCurrency: string } }) {
  const { t } = useT();
  return (
    <ActionForm action={updateCompanyAction} reset={false}>
      <Fld name="name" label={t.auth.companyName}><Input name="name" defaultValue={company.name} required /></Fld>
      <div className="grid gap-3 sm:grid-cols-3">
        <Fld name="tin" label={t.common.tin}><Input name="tin" defaultValue={company.tin ?? ""} /></Fld>
        <Fld name="phone" label={t.common.phone}><Input name="phone" defaultValue={company.phone ?? ""} /></Fld>
        <Fld name="timezone" label={t.settings.timezone}>
          <NativeSelect name="timezone" defaultValue={company.timezone}>
            {["Asia/Tashkent", "Asia/Samarkand", "Asia/Almaty", "Europe/Moscow", "Asia/Dubai", "Europe/Istanbul", "UTC"].map((z) => <option key={z}>{z}</option>)}
          </NativeSelect>
        </Fld>
      </div>
      <Fld name="address" label={t.common.address}><Textarea name="address" rows={2} defaultValue={company.address ?? ""} /></Fld>
      <Fld name="baseCurrency" label={t.finance.baseCurrency}><Input value={company.baseCurrency} disabled /></Fld>
      <div><SubmitButton /></div>
    </ActionForm>
  );
}

const ROLES = ["admin", "accountant", "manager", "employee"] as const;

export function AddMemberDialog() {
  const { t } = useT();
  const [temp, setTemp] = useState<string | null>(null);
  return (
    <>
      <FormDialog trigger={<Button><Plus />{t.settings.addMember}</Button>} title={t.settings.addMember} action={addMemberAction} onSuccess={(r) => setTemp((r.data as { tempPassword: string | null })?.tempPassword ?? null)}>
        <div className="grid grid-cols-2 gap-3">
          <Fld name="name" label={t.auth.fullName}><Input name="name" required /></Fld>
          <Fld name="email" label={t.common.email}><Input name="email" type="email" required /></Fld>
        </div>
        <Fld name="role" label={t.common.role}>
          <NativeSelect name="role" defaultValue="accountant">{ROLES.map((r) => <option key={r} value={r}>{t.roles[r]}</option>)}</NativeSelect>
        </Fld>
      </FormDialog>
      {temp && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm rounded-xl border bg-popover p-4 shadow-xl">
          <p className="text-sm font-medium">{t.settings.tempPassword}</p>
          <code className="mt-2 block rounded bg-muted px-3 py-2 font-mono text-lg">{temp}</code>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setTemp(null)}>{t.common.close}</Button>
        </div>
      )}
    </>
  );
}

export function RoleSelect({ id, role }: { id: string; role: string }) {
  const { t } = useT();
  const [pending, start] = useTransition();
  return (
    <NativeSelect
      defaultValue={role}
      disabled={pending}
      className="h-8 w-40"
      onChange={(e) => {
        const fd = new FormData();
        fd.set("id", id);
        fd.set("role", e.target.value);
        start(async () => {
          const r = await updateMemberRoleAction(null, fd);
          if (r.ok) toast.success(t.common.saved);
          else toast.error(r.error);
        });
      }}
    >
      {ROLES.map((r) => <option key={r} value={r}>{t.roles[r]}</option>)}
    </NativeSelect>
  );
}

export function PlanButton({ planId, cycle, label, variant }: { planId: string; cycle: "monthly" | "yearly"; label: string; variant?: "default" | "outline" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      className="w-full"
      variant={variant}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const fd = new FormData();
          fd.set("planId", planId);
          fd.set("cycle", cycle);
          const r = await checkoutAction(null, fd);
          if (!r.ok) return void toast.error(r.error);
          const url = (r.data as { redirectUrl: string | null } | undefined)?.redirectUrl;
          if (url) window.location.href = url;
          else {
            toast.success(r.message);
            router.refresh();
          }
        })
      }
    >
      {label}
    </Button>
  );
}

export function TelegramConnectForm() {
  const { t } = useT();
  return (
    <ActionForm action={connectTelegramAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Fld name="token" label={t.telegram.botToken} hint={t.telegram.botTokenHint} className="flex-1">
        <Input name="token" placeholder="123456789:AA..." required autoComplete="off" />
      </Fld>
      <SubmitButton><Send />{t.telegram.connect}</SubmitButton>
    </ActionForm>
  );
}

export function TelegramLinkCode({ botUsername }: { botUsername: string }) {
  const { t } = useT();
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const cmd = code ? `/start ${code}` : "";
  return (
    <div className="space-y-3">
      {!code ? (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await telegramLinkCodeAction(null, new FormData());
              if (r.ok) setCode((r.data as { code: string }).code);
              else toast.error(r.error);
            })
          }
        >
          {t.telegram.generateCode}
        </Button>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t.telegram.linkHelp}</p>
          <div className="flex items-center gap-2">
            <code className="rounded-lg bg-muted px-4 py-2 font-mono text-lg">{cmd}</code>
            <Button size="icon" variant="ghost" onClick={() => { navigator.clipboard.writeText(cmd); setCopied(true); }}>{copied ? <Check /> : <Copy />}</Button>
          </div>
          <Button asChild><a href={`https://t.me/${botUsername}?start=${code}`} target="_blank" rel="noreferrer"><Send />@{botUsername}</a></Button>
        </>
      )}
    </div>
  );
}

export function PasswordForm() {
  const { t } = useT();
  return (
    <ActionForm action={changePasswordAction} className="max-w-sm">
      <Fld name="current" label={t.settings.currentPassword}><Input name="current" type="password" autoComplete="current-password" required /></Fld>
      <Fld name="next" label={t.settings.newPassword} hint={t.auth.passwordHint}><Input name="next" type="password" autoComplete="new-password" minLength={8} required /></Fld>
      <div><SubmitButton>{t.settings.changePassword}</SubmitButton></div>
    </ActionForm>
  );
}
