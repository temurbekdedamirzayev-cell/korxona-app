"use client";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { I18nProvider } from "@/lib/i18n/client";
import type { Dict, Locale } from "@/lib/i18n";

export function Providers({ t, locale, children }: { t: Dict; locale: Locale; children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <I18nProvider t={t} locale={locale}>
        {children}
        <Toaster richColors position="top-right" closeButton />
      </I18nProvider>
    </ThemeProvider>
  );
}
