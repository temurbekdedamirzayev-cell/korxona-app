"use client";
import * as React from "react";
import { useActionState, useEffect, useRef, useState, createContext, useContext } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "./button";
import { Dialog, DialogContent, DialogTrigger } from "./dialog";
import { Field } from "./input";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

export type ActionResult<T = unknown> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };
export type ServerAction<T = unknown> = (prev: ActionResult<T> | null, fd: FormData) => Promise<ActionResult<T>>;

const ErrorsCtx = createContext<Record<string, string[]>>({});

export function Fld({ name, label, hint, className, children }: { name: string; label: string; hint?: string; className?: string; children: React.ReactNode }) {
  const errors = useContext(ErrorsCtx);
  return (
    <Field label={label} hint={hint} error={errors[name]} className={className}>
      {children}
    </Field>
  );
}

export function SubmitButton({ children, className, variant, size }: { children?: React.ReactNode } & Pick<React.ComponentProps<typeof Button>, "className" | "variant" | "size">) {
  const { pending } = useFormStatus();
  const { t } = useT();
  return (
    <Button type="submit" disabled={pending} className={className} variant={variant} size={size}>
      {pending && <Loader2 className="animate-spin" />}
      {children ?? t.common.save}
    </Button>
  );
}

export function ActionForm<T>({
  action,
  children,
  className,
  onSuccess,
  reset = true,
  silent = false,
}: {
  action: ServerAction<T>;
  children: React.ReactNode;
  className?: string;
  onSuccess?: (r: Extract<ActionResult<T>, { ok: true }>) => void;
  reset?: boolean;
  silent?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const cb = useRef(onSuccess);
  useEffect(() => {
    cb.current = onSuccess;
  });
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      if (!silent && state.message) toast.success(state.message);
      if (reset) ref.current?.reset();
      cb.current?.(state);
    } else toast.error(state.error);
  }, [state, reset, silent]);
  return (
    <ErrorsCtx.Provider value={state && !state.ok ? (state.fieldErrors ?? {}) : {}}>
      <form ref={ref} action={formAction} className={cn("grid gap-4", className)}>
        {children}
      </form>
    </ErrorsCtx.Provider>
  );
}

export function FormDialog<T>({
  trigger,
  title,
  description,
  action,
  children,
  submitLabel,
  className,
  onSuccess,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: string;
  action: ServerAction<T>;
  children: React.ReactNode;
  submitLabel?: string;
  className?: string;
  onSuccess?: (r: Extract<ActionResult<T>, { ok: true }>) => void;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description} className={className}>
        <ActionForm
          action={action}
          onSuccess={(r) => {
            setOpen(false);
            onSuccess?.(r);
          }}
        >
          {children}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {t.common.cancel}
            </Button>
            <SubmitButton>{submitLabel}</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

/** A one-click action (delete, approve…) with optional confirmation. */
export function ActionButton({
  action,
  fields,
  children,
  confirm,
  variant = "ghost",
  size = "sm",
  className,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  action: ServerAction<any>;
  fields: Record<string, string>;
  children: React.ReactNode;
  confirm?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      if (state.message) toast.success(state.message);
    } else toast.error(state.error);
  }, [state]);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="inline"
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton variant={variant} size={size} className={className}>
        {children}
      </SubmitButton>
    </form>
  );
}
