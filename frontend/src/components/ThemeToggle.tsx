"use client";

import { t } from "@/lib/strings";
import { useTelegram } from "@/lib/telegram";
import { useTheme } from "@/lib/theme";
import type { ThemePreference } from "@/lib/theme-utils";

import { MonitorIcon, MoonIcon, SunIcon } from "./icons";

const OPTIONS: { id: ThemePreference; label: string; Icon: typeof SunIcon }[] = [
  { id: "light", label: t.theme.light, Icon: SunIcon },
  { id: "dark", label: t.theme.dark, Icon: MoonIcon },
  { id: "system", label: t.theme.system, Icon: MonitorIcon },
];

export function ThemeToggle() {
  const { inTelegram } = useTelegram();
  const { theme, setTheme, mounted } = useTheme();

  if (inTelegram) return null;

  return (
    <div
      role="group"
      aria-label={t.theme.label}
      className="inline-flex items-center rounded-control border border-line bg-raised p-0.5"
    >
      {OPTIONS.map(({ id, label, Icon }) => {
        const active = mounted && theme === id;
        return (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            onClick={() => setTheme(id)}
            className={`flex size-7 items-center justify-center rounded-[4px] transition-colors ${
              active ? "bg-paper text-ink shadow-xs" : "text-muted hover:text-ink"
            }`}
          >
            <Icon size={15} />
          </button>
        );
      })}
    </div>
  );
}
