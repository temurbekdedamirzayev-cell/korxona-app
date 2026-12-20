import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { getCurrentUser } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { BarChart3, Bot, Boxes, ShieldCheck } from "lucide-react";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  if (await getCurrentUser()) redirect("/dashboard");
  const t = await getT();
  const points = [
    { icon: BarChart3, text: t.landing.f1 },
    { icon: Boxes, text: t.landing.f2 },
    { icon: Bot, text: t.landing.f4 },
    { icon: ShieldCheck, text: t.landing.f6 },
  ];
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative flex flex-col p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <Link href="/"><Logo /></Link>
          <div className="flex items-center gap-1"><LocaleSwitcher /><ThemeToggle /></div>
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
      </div>
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-[oklch(0.35_0.15_268)] via-[oklch(0.3_0.12_280)] to-[oklch(0.22_0.08_265)] p-12 text-white lg:flex lg:flex-col lg:justify-end">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-40 -left-20 size-72 rounded-full bg-[oklch(0.7_0.15_200)]/20 blur-3xl" />
        <div className="relative space-y-8">
          <h2 className="max-w-md text-4xl font-semibold leading-tight tracking-tight">{t.landing.heroTitle}</h2>
          <p className="max-w-md text-white/75">{t.landing.heroText}</p>
          <ul className="grid gap-3">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-white/90">
                <span className="grid size-8 place-items-center rounded-lg bg-white/10"><Icon className="size-4" /></span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
