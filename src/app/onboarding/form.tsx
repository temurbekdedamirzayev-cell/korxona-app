"use client";
import { ActionForm, Fld, SubmitButton } from "@/components/ui/form";
import { Input, NativeSelect } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { CURRENCIES } from "@/lib/money";
import { createCompanyAction } from "@/app/(auth)/actions";

export function CompanyCreateForm() {
  const { t } = useT();
  return (
    <ActionForm action={createCompanyAction} reset={false} silent>
      <Fld name="name" label={t.auth.companyName}><Input name="name" required autoFocus /></Fld>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="baseCurrency" label={t.finance.baseCurrency}>
          <NativeSelect name="baseCurrency" defaultValue="UZS">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        </Fld>
        <Fld name="tin" label={`${t.common.tin} (${t.common.optional})`}><Input name="tin" inputMode="numeric" /></Fld>
      </div>
      <SubmitButton className="w-full">{t.common.create}</SubmitButton>
    </ActionForm>
  );
}
