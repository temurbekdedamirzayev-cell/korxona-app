"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Sparkles, Send, LineChart, ShieldAlert, FileText, Tags, Loader2, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Markdown } from "@/components/markdown";
import { useT } from "@/lib/i18n/client";
import { aiCommandAction, aiToolAction } from "./actions";

type Msg = { role: "user" | "assistant"; text: string };

export function AiChat({ aiKey, canCategorize }: { aiKey: boolean; canCategorize: boolean }) {
  const { t } = useT();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, pending]);

  const run = (label: string, fn: () => Promise<{ ok: boolean; error?: string; data?: { markdown: string } }>) => {
    setMsgs((m) => [...m, { role: "user", text: label }]);
    start(async () => {
      const r = await fn();
      if (r.ok && r.data) setMsgs((m) => [...m, { role: "assistant", text: r.data!.markdown }]);
      else toast.error(r.error ?? t.errors.generic);
    });
  };
  const fd = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };
  const send = () => {
    const text = input.trim();
    if (!text) return;
    setInput("");
    run(text, () => aiCommandAction(null, fd({ text })) as never);
  };
  const tools = [
    { k: "analyze", label: t.ai.analyze, icon: LineChart },
    { k: "anomalies", label: t.ai.anomalies, icon: ShieldAlert },
    { k: "report", label: t.ai.report, icon: FileText },
    ...(canCategorize ? [{ k: "categorize", label: t.ai.categorize, icon: Tags }] : []),
  ];

  return (
    <div className="grid gap-4">
      {!aiKey && <div className="rounded-lg border border-dashed bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground">ℹ️ {t.ai.noKey}</div>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tools.map(({ k, label, icon: Icon }) => (
          <button key={k} disabled={pending} onClick={() => run(label, () => aiToolAction(null, fd({ tool: k })) as never)} className="group flex items-center gap-3 rounded-xl border bg-card p-4 text-left text-sm font-medium shadow-xs transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md disabled:opacity-60">
            <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground"><Icon className="size-4.5" /></span>
            {label}
          </button>
        ))}
      </div>
      <Card className="flex min-h-[420px] flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {msgs.length === 0 && (
            <div className="grid h-full place-items-center py-16 text-center">
              <div className="space-y-3">
                <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-primary to-[oklch(0.55_0.2_300)] text-white shadow-lg"><Sparkles className="size-7" /></div>
                <p className="max-w-md text-sm text-muted-foreground">{t.ai.placeholder}</p>
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
              {m.role === "assistant" && <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Sparkles className="size-4" /></span>}
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted/60"}`}>
                {m.role === "user" ? <p className="text-sm">{m.text}</p> : <Markdown text={m.text} />}
              </div>
              {m.role === "user" && <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary"><User className="size-4" /></span>}
            </div>
          ))}
          {pending && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{t.common.loading}</div>}
          <div ref={end} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2 border-t p-3">
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder={t.ai.placeholder} disabled={pending} className="h-10" />
          <Button type="submit" disabled={pending || !input.trim()} size="lg" className="h-10"><Send />{t.ai.send}</Button>
        </form>
      </Card>
    </div>
  );
}
