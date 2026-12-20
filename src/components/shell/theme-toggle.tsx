"use client";
import { useTheme } from "next-themes";
import { Moon, Sun, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { useT } from "@/lib/i18n/client";

export function ThemeToggle() {
  const { setTheme } = useTheme();
  const { t } = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t.common.theme}>
          <Sun className="scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
          <Moon className="absolute scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setTheme("light")}><Sun />{t.common.light}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("dark")}><Moon />{t.common.dark}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("system")}><Monitor />{t.common.system}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
