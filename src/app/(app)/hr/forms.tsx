"use client";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionButton, ActionForm, FormDialog, Fld, SubmitButton } from "@/components/ui/form";
import { Input, NativeSelect } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import type { AccountOpt, Opt } from "../finance/forms";
import { cancelChargeAction, createChargeAction, setChargeConsentAction, createAdvanceAction, createEmployeeAction, createPayrollAction, payPayrollAction, updateEmployeeAction, updatePayrollItemAction } from "./actions";

type Emp = { id: string; fullName: string; position: string | null; phone: string | null; salaryType: "monthly" | "daily"; salaryAmount: string; hiredAt: string | null; isActive: boolean; branchId: string | null; fullLiability: boolean };

export function EmployeeDialog({ employee, branches = [] }: { employee?: Emp; branches?: Opt[] }) {
  const { t } = useT();
  const e = employee;
  return (
    <FormDialog
      trigger={e ? <Button variant="ghost" size="icon" className="size-8"><Pencil /></Button> : <Button><Plus />{t.hr.newEmployee}</Button>}
      title={e ? e.fullName : t.hr.newEmployee}
      action={e ? updateEmployeeAction : createEmployeeAction}
    >
      {e && <input type="hidden" name="id" value={e.id} />}
      <Fld name="fullName" label={t.hr.fullName}><Input name="fullName" defaultValue={e?.fullName} required autoFocus /></Fld>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="position" label={t.hr.position}><Input name="position" defaultValue={e?.position ?? ""} /></Fld>
        <Fld name="phone" label={t.common.phone}><Input name="phone" type="tel" defaultValue={e?.phone ?? ""} /></Fld>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Fld name="salaryType" label={t.hr.salaryType}>
          <NativeSelect name="salaryType" defaultValue={e?.salaryType ?? "monthly"}>
            <option value="monthly">{t.hr.salaryTypes.monthly}</option>
            <option value="daily">{t.hr.salaryTypes.daily}</option>
          </NativeSelect>
        </Fld>
        <Fld name="salaryAmount" label={t.hr.salaryAmount}><Input name="salaryAmount" inputMode="decimal" defaultValue={e ? Number(e.salaryAmount) : ""} required /></Fld>
        <Fld name="hiredAt" label={t.hr.hiredAt}><Input name="hiredAt" type="date" defaultValue={e?.hiredAt ?? ""} /></Fld>
      </div>
      {branches.length > 1 && (
        <Fld name="branchId" label={t.inventory.branch}>
          <NativeSelect name="branchId" defaultValue={e?.branchId ?? ""}><option value="">{t.common.none}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect>
        </Fld>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="fullLiability" defaultChecked={e?.fullLiability} className="mt-0.5 size-4" />
        <span>{t.hr.fullLiability}<span className="block text-xs text-muted-foreground">{t.hr.fullLiabilityHint}</span></span>
      </label>
      {e && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked={e.isActive} className="size-4" />{t.hr.active}</label>}
    </FormDialog>
  );
}

export function AdvanceDialog({ employees, accounts, today }: { employees: Opt[]; accounts: AccountOpt[]; today: string }) {
  const { t } = useT();
  return (
    <FormDialog trigger={<Button><Plus />{t.hr.newAdvance}</Button>} title={t.hr.newAdvance} action={createAdvanceAction}>
      <Fld name="employeeId" label={t.nav.employees}>
        <NativeSelect name="employeeId">{employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</NativeSelect>
      </Fld>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="amount" label={t.common.amount}><Input name="amount" inputMode="decimal" required /></Fld>
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} /></Fld>
      </div>
      <Fld name="accountId" label={t.hr.payFromAccount}>
        <NativeSelect name="accountId">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</NativeSelect>
      </Fld>
      <Fld name="note" label={t.common.note}><Input name="note" /></Fld>
    </FormDialog>
  );
}

export function PayrollDialog({ defaults }: { defaults: { title: string; periodStart: string; periodEnd: string; workingDays: number } }) {
  const { t } = useT();
  const router = useRouter();
  return (
    <FormDialog
      trigger={<Button><Plus />{t.hr.newPayroll}</Button>}
      title={t.hr.newPayroll}
      action={createPayrollAction}
      onSuccess={(r) => r.data && router.push(`/hr/payroll/${r.data}`)}
    >
      <Fld name="title" label={t.hr.title}><Input name="title" defaultValue={defaults.title} required /></Fld>
      <div className="grid grid-cols-3 gap-3">
        <Fld name="periodStart" label={t.common.from}><Input name="periodStart" type="date" defaultValue={defaults.periodStart} /></Fld>
        <Fld name="periodEnd" label={t.common.to}><Input name="periodEnd" type="date" defaultValue={defaults.periodEnd} /></Fld>
        <Fld name="workingDays" label={t.hr.workingDays}><Input name="workingDays" inputMode="numeric" defaultValue={defaults.workingDays} /></Fld>
      </div>
    </FormDialog>
  );
}

export function PayrollItemRow({ item, editable }: { item: { id: string; daysWorked: string; bonus: string; deduction: string }; editable: boolean }) {
  if (!editable) return null;
  return (
    <ActionForm action={updatePayrollItemAction} reset={false} className="flex items-center gap-1.5" silent>
      <input type="hidden" name="itemId" value={item.id} />
      <Input name="daysWorked" defaultValue={Number(item.daysWorked)} className="h-8 w-16 text-right" inputMode="decimal" aria-label="days" />
      <Input name="bonus" defaultValue={Number(item.bonus)} className="h-8 w-28 text-right" inputMode="decimal" aria-label="bonus" />
      <Input name="deduction" defaultValue={Number(item.deduction)} className="h-8 w-28 text-right" inputMode="decimal" aria-label="deduction" />
      <SubmitButton size="icon" variant="ghost" className="size-8"><Save /></SubmitButton>
    </ActionForm>
  );
}

export function PayDialog({ runId, accounts, today, total }: { runId: string; accounts: AccountOpt[]; today: string; total: string }) {
  const { t } = useT();
  return (
    <FormDialog trigger={<Button>{t.hr.pay}</Button>} title={t.hr.pay} description={total} action={payPayrollAction}>
      <input type="hidden" name="id" value={runId} />
      <div className="grid grid-cols-2 gap-3">
        <Fld name="accountId" label={t.hr.payFromAccount}>
          <NativeSelect name="accountId">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</NativeSelect>
        </Fld>
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} /></Fld>
      </div>
    </FormDialog>
  );
}

export function ChargeDialog({ employees, today }: { employees: Opt[]; today: string }) {
  const { t } = useT();
  return (
    <FormDialog trigger={<Button><Plus />{t.charges.new}</Button>} title={t.charges.new} description={t.charges.subtitle} action={createChargeAction}>
      <Fld name="employeeId" label={t.nav.employees}>
        <NativeSelect name="employeeId">{employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</NativeSelect>
      </Fld>
      <div className="grid grid-cols-3 gap-3">
        <Fld name="reason" label={t.charges.reason}>
          <NativeSelect name="reason" defaultValue="other">
            {(["shortage", "defect", "other"] as const).map((r) => <option key={r} value={r}>{t.charges.reasons[r]}</option>)}
          </NativeSelect>
        </Fld>
        <Fld name="amount" label={t.charges.amount}><Input name="amount" inputMode="decimal" required /></Fld>
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} /></Fld>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consent" className="size-4" />{t.charges.consentYes}</label>
      <Fld name="note" label={t.common.note}><Input name="note" /></Fld>
    </FormDialog>
  );
}

export function ChargeActions({ id, consent }: { id: string; consent: boolean }) {
  const { t } = useT();
  return (
    <div className="flex justify-end gap-1">
      {!consent && <ActionButton action={setChargeConsentAction} fields={{ id }} variant="outline">{t.charges.giveConsent}</ActionButton>}
      <ActionButton action={cancelChargeAction} fields={{ id }} confirm={t.charges.cancelConfirm}>{t.charges.cancel}</ActionButton>
    </div>
  );
}
