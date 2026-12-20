"use client";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog, Fld } from "@/components/ui/form";
import { Input, NativeSelect } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { createBranchAction, updateBranchAction } from "./actions";

export type BranchRow = { id: string; name: string; kind: "production" | "trade" | "warehouse"; address: string | null; isArchived: boolean };

export function BranchDialog({ branch }: { branch?: BranchRow }) {
  const { t } = useT();
  const edit = !!branch;
  return (
    <FormDialog
      trigger={edit ? <Button variant="ghost" size="icon" className="size-8" aria-label={t.common.edit}><Pencil /></Button> : <Button><Plus />{t.branches.new}</Button>}
      title={edit ? branch.name : t.branches.new}
      action={edit ? updateBranchAction : createBranchAction}
    >
      {edit && <input type="hidden" name="id" value={branch.id} />}
      <Fld name="name" label={t.common.name}><Input name="name" defaultValue={branch?.name} required autoFocus /></Fld>
      <Fld name="kind" label={t.branches.kind}>
        <NativeSelect name="kind" defaultValue={branch?.kind ?? "trade"}>
          {(["production", "trade", "warehouse"] as const).map((k) => <option key={k} value={k}>{t.branches.kinds[k]}</option>)}
        </NativeSelect>
      </Fld>
      <Fld name="address" label={t.common.address}><Input name="address" defaultValue={branch?.address ?? ""} /></Fld>
      {edit && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" defaultChecked={branch.isArchived} className="size-4 accent-[var(--primary)]" />{t.common.archive}</label>
      )}
    </FormDialog>
  );
}
