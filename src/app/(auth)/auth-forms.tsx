"use client";
import Link from "next/link";
import { ActionForm, Fld, SubmitButton } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { loginAction, registerAction } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const { t } = useT();
  return (
    <ActionForm action={loginAction} reset={false} silent>
      <input type="hidden" name="next" value={next ?? ""} />
      <Fld name="email" label={t.common.email}>
        <Input name="email" type="email" autoComplete="email" required autoFocus />
      </Fld>
      <Fld name="password" label={t.common.password}>
        <Input name="password" type="password" autoComplete="current-password" required />
      </Fld>
      <SubmitButton className="w-full" size="lg">{t.auth.login}</SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        {t.auth.noAccount} <Link className="font-medium text-primary hover:underline" href="/register">{t.auth.register}</Link>
      </p>
    </ActionForm>
  );
}

export function RegisterForm() {
  const { t } = useT();
  return (
    <ActionForm action={registerAction} reset={false} silent>
      <Fld name="name" label={t.auth.fullName}>
        <Input name="name" autoComplete="name" required autoFocus />
      </Fld>
      <Fld name="companyName" label={t.auth.companyName}>
        <Input name="companyName" autoComplete="organization" required />
      </Fld>
      <Fld name="email" label={t.common.email}>
        <Input name="email" type="email" autoComplete="email" required />
      </Fld>
      <Fld name="password" label={t.common.password} hint={t.auth.passwordHint}>
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Fld>
      <SubmitButton className="w-full" size="lg">{t.auth.register}</SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        {t.auth.haveAccount} <Link className="font-medium text-primary hover:underline" href="/login">{t.auth.login}</Link>
      </p>
    </ActionForm>
  );
}
