"use client";
import { useState } from "react";
import { Plus, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog, Fld } from "@/components/ui/form";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { CURRENCIES } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  createAccountAction, createCategoryAction, createCounterpartyAction, createTransactionAction, setRateAction, settleCounterpartyAction, updateCounterpartyAction,
} from "./actions";

export type Opt = { id: string; name: string };
export type AccountOpt = Opt & { currency: string; type: string; branchId?: string | null };
export type CategoryOpt = Opt & { type: string };

export function TransactionDialog({
  accounts, categories, counterparties, today, canTransfer = true, defaultType = "expense", branches = [],
}: { accounts: AccountOpt[]; categories: CategoryOpt[]; counterparties: Opt[]; today: string; canTransfer?: boolean; defaultType?: "income" | "expense" | "transfer"; branches?: Opt[] }) {
  const { t } = useT();
  const [type, setType] = useState<"income" | "expense" | "transfer">(defaultType);
  const [from, setFrom] = useState(accounts[0]?.id ?? "");
  const [to, setTo] = useState(accounts[1]?.id ?? "");
  const fromAcc = accounts.find((a) => a.id === from);
  const toAcc = accounts.find((a) => a.id === to);
  const types = [
    { k: "income" as const, label: t.finance.income, icon: ArrowDownLeft, cls: "data-[on=true]:bg-success data-[on=true]:text-white" },
    { k: "expense" as const, label: t.finance.expense, icon: ArrowUpRight, cls: "data-[on=true]:bg-destructive data-[on=true]:text-white" },
    ...(canTransfer ? [{ k: "transfer" as const, label: t.finance.transfer, icon: ArrowLeftRight, cls: "data-[on=true]:bg-primary data-[on=true]:text-primary-foreground" }] : []),
  ];
  return (
    <FormDialog trigger={<Button><Plus />{t.finance.newTransaction}</Button>} title={t.finance.newTransaction} action={createTransactionAction}>
      <input type="hidden" name="type" value={type} />
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {types.map(({ k, label, icon: Icon, cls }) => (
          <button key={k} type="button" data-on={type === k} onClick={() => setType(k)} className={cn("flex items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-medium text-muted-foreground transition", cls)}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="amount" label={`${t.common.amount}${fromAcc ? ` (${fromAcc.currency})` : ""}`}>
          <Input name="amount" inputMode="decimal" required autoFocus placeholder="0" />
        </Fld>
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} required /></Fld>
      </div>
      <Fld name="accountId" label={type === "transfer" ? t.common.from : t.finance.account}>
        <NativeSelect name="accountId" value={from} onChange={(e) => setFrom(e.target.value)}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}
        </NativeSelect>
      </Fld>
      {type === "transfer" ? (
        <div className="grid grid-cols-2 gap-3">
          <Fld name="toAccountId" label={t.finance.toAccount}>
            <NativeSelect name="toAccountId" value={to} onChange={(e) => setTo(e.target.value)}>
              {accounts.filter((a) => a.id !== from).map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}
            </NativeSelect>
          </Fld>
          {toAcc && fromAcc && toAcc.currency !== fromAcc.currency && (
            <Fld name="toAmount" label={`${t.finance.toAmount} (${toAcc.currency})`} hint={t.finance.rateHint}>
              <Input name="toAmount" inputMode="decimal" placeholder={t.finance.autoCategory} />
            </Fld>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Fld name="categoryId" label={t.finance.category}>
            <NativeSelect name="categoryId" defaultValue="">
              <option value="">{t.finance.autoCategory}</option>
              {categories.filter((c) => c.type === type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </NativeSelect>
          </Fld>
          <Fld name="counterpartyId" label={`${t.finance.counterparty} (${t.common.optional})`}>
            <NativeSelect name="counterpartyId" defaultValue="">
              <option value="">—</option>
              {counterparties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </NativeSelect>
          </Fld>
        </div>
      )}
      {type !== "transfer" && branches.length > 1 && (
        <Fld name="branchId" label={`${t.inventory.branch} (${t.common.optional})`}>
          <NativeSelect name="branchId" key={from} defaultValue={fromAcc?.branchId ?? ""}>
            <option value="">{t.reports.companyWide}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </NativeSelect>
        </Fld>
      )}
      <Fld name="description" label={t.common.description}><Textarea name="description" rows={2} maxLength={500} /></Fld>
    </FormDialog>
  );
}

export function AccountDialog({ baseCurrency, branches = [] }: { baseCurrency: string; branches?: Opt[] }) {
  const { t } = useT();
  return (
    <FormDialog trigger={<Button><Plus />{t.finance.newAccount}</Button>} title={t.finance.newAccount} action={createAccountAction}>
      <Fld name="name" label={t.common.name}><Input name="name" required autoFocus /></Fld>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="type" label={t.common.type}>
          <NativeSelect name="type" defaultValue="cash">
            {(["cash", "bank", "card"] as const).map((k) => <option key={k} value={k}>{t.finance.accountTypes[k]}</option>)}
          </NativeSelect>
        </Fld>
        <Fld name="currency" label={t.common.currency}>
          <NativeSelect name="currency" defaultValue={baseCurrency}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        </Fld>
      </div>
      <Fld name="openingBalance" label={t.finance.openingBalance}><Input name="openingBalance" inputMode="decimal" defaultValue="0" /></Fld>
      {branches.length > 1 && (
        <Fld name="branchId" label={`${t.inventory.branch} (${t.common.optional})`}>
          <NativeSelect name="branchId" defaultValue=""><option value="">{t.reports.companyWide}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect>
        </Fld>
      )}
    </FormDialog>
  );
}

export function CategoryDialog({ type }: { type: "income" | "expense" }) {
  const { t } = useT();
  return (
    <FormDialog trigger={<Button size="sm" variant="outline"><Plus />{t.common.add}</Button>} title={`${t.finance.newCategory}: ${type === "income" ? t.finance.income : t.finance.expense}`} action={createCategoryAction}>
      <input type="hidden" name="type" value={type} />
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Fld name="name" label={t.common.name}><Input name="name" required autoFocus /></Fld>
        <Fld name="color" label={t.finance.color}><Input name="color" type="color" defaultValue={type === "income" ? "#16a34a" : "#f97316"} className="w-16 p-1" /></Fld>
      </div>
      <Fld name="keywords" label={t.finance.keywords} hint={t.finance.keywordsHint}><Input name="keywords" /></Fld>
    </FormDialog>
  );
}

export function RateDialog({ baseCurrency, today }: { baseCurrency: string; today: string }) {
  const { t } = useT();
  return (
    <FormDialog trigger={<Button><Plus />{t.finance.newRate}</Button>} title={t.finance.newRate} description={`${t.finance.rateHint} (${baseCurrency})`} action={setRateAction}>
      <div className="grid grid-cols-3 gap-3">
        <Fld name="currency" label={t.common.currency}>
          <NativeSelect name="currency" defaultValue="USD">{CURRENCIES.filter((c) => c !== baseCurrency).map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        </Fld>
        <Fld name="rate" label={t.common.rate}><Input name="rate" inputMode="decimal" required /></Fld>
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} required /></Fld>
      </div>
    </FormDialog>
  );
}

export function CounterpartyDialog() {
  const { t } = useT();
  return (
    <FormDialog trigger={<Button><Plus />{t.finance.newCounterparty}</Button>} title={t.finance.newCounterparty} action={createCounterpartyAction}>
      <Fld name="name" label={t.common.name}><Input name="name" required autoFocus /></Fld>
      <div className="grid grid-cols-3 gap-3">
        <Fld name="type" label={t.common.type}>
          <NativeSelect name="type" defaultValue="customer">
            {(["customer", "supplier", "both"] as const).map((k) => <option key={k} value={k}>{t.finance.counterpartyTypes[k]}</option>)}
          </NativeSelect>
        </Fld>
        <Fld name="phone" label={t.common.phone}><Input name="phone" type="tel" /></Fld>
        <Fld name="tin" label={t.common.tin}><Input name="tin" inputMode="numeric" /></Fld>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="creditLimit" label={t.finance.creditLimit} hint={t.finance.creditLimitHint}><Input name="creditLimit" inputMode="decimal" /></Fld>
        <Fld name="paymentTermDays" label={t.finance.paymentTermDays}><Input name="paymentTermDays" inputMode="numeric" /></Fld>
      </div>
      <Fld name="note" label={t.common.note}><Textarea name="note" rows={2} /></Fld>
    </FormDialog>
  );
}

export type CounterpartyRow = Opt & { phone: string | null; tin: string | null; creditLimit: string | null; paymentTermDays: number | null };

export function CounterpartyEditDialog({ cp }: { cp: CounterpartyRow }) {
  const { t } = useT();
  return (
    <FormDialog trigger={<Button variant="ghost" size="icon" className="size-8" aria-label={t.common.edit}><Pencil /></Button>} title={cp.name} action={updateCounterpartyAction}>
      <input type="hidden" name="id" value={cp.id} />
      <Fld name="name" label={t.common.name}><Input name="name" defaultValue={cp.name} required /></Fld>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="phone" label={t.common.phone}><Input name="phone" type="tel" defaultValue={cp.phone ?? ""} /></Fld>
        <Fld name="tin" label={t.common.tin}><Input name="tin" inputMode="numeric" defaultValue={cp.tin ?? ""} /></Fld>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="creditLimit" label={t.finance.creditLimit} hint={t.finance.creditLimitHint}><Input name="creditLimit" inputMode="decimal" defaultValue={cp.creditLimit == null ? "" : Number(cp.creditLimit)} /></Fld>
        <Fld name="paymentTermDays" label={t.finance.paymentTermDays}><Input name="paymentTermDays" inputMode="numeric" defaultValue={cp.paymentTermDays ?? ""} /></Fld>
      </div>
    </FormDialog>
  );
}

export function SettleDialog({ counterparty, type, accounts, today, suggested }: { counterparty: Opt; type: "income" | "expense"; accounts: AccountOpt[]; today: string; suggested: number }) {
  const { t } = useT();
  return (
    <FormDialog
      trigger={<Button size="sm" variant="outline">{type === "income" ? t.finance.income : t.finance.expense}</Button>}
      title={`${counterparty.name} — ${type === "income" ? t.finance.receivable : t.finance.payable}`}
      action={settleCounterpartyAction}
    >
      <input type="hidden" name="counterpartyId" value={counterparty.id} />
      <input type="hidden" name="type" value={type} />
      <div className="grid grid-cols-2 gap-3">
        <Fld name="amount" label={t.common.amount}><Input name="amount" inputMode="decimal" defaultValue={suggested > 0 ? String(suggested) : ""} required /></Fld>
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} /></Fld>
      </div>
      <Fld name="accountId" label={t.finance.account}>
        <NativeSelect name="accountId">{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</NativeSelect>
      </Fld>
      <Fld name="description" label={t.common.description}><Input name="description" /></Fld>
    </FormDialog>
  );
}
