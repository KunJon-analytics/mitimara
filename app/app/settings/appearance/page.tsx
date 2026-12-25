"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Check } from "lucide-react";

import { PageHeader } from "@/components/app/operate-primitives";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

type ThemeOption = {
  value: "light" | "dark" | "system";
  label: string;
  description: string;
};

const THEME_OPTIONS: ThemeOption[] = [
  {
    value: "light",
    label: "Light",
    description: "Calico canvas with bottle-green ink.",
  },
  {
    value: "dark",
    label: "Dark",
    description: "Deep bottle-green surfaces for low light.",
  },
  {
    value: "system",
    label: "System",
    description: "Follow your device appearance setting.",
  },
];

function LightPreview() {
  return (
    <div
      aria-hidden="true"
      className="space-y-2 rounded-sm border border-[#d8d3c4] bg-[#f2efe6] p-2"
    >
      <div className="flex items-center justify-between rounded-sm bg-[#0e3a2e] px-2 py-1.5">
        <div className="h-2 w-10 rounded-sm bg-[#ffd200]" />
        <div className="h-2 w-4 rounded-sm bg-[#f2efe6]/70" />
      </div>
      <div className="space-y-2 rounded-sm border border-[#d8d3c4] bg-[#faf8f3] p-2">
        <div className="h-2 w-20 rounded-sm bg-[#0e2b22]" />
        <div className="h-2 w-28 rounded-sm bg-[#3a564c]/60" />
      </div>
      <div className="flex gap-2">
        <div className="h-8 flex-1 rounded-sm border border-[#d8d3c4] bg-[#faf8f3]" />
        <div className="h-8 flex-1 rounded-sm border border-[#d8d3c4] bg-[#faf8f3]" />
      </div>
    </div>
  );
}

function DarkPreview() {
  return (
    <div
      aria-hidden="true"
      className="space-y-2 rounded-sm border border-[#1f4a3c] bg-[#09221b] p-2"
    >
      <div className="flex items-center justify-between rounded-sm bg-[#09271f] px-2 py-1.5">
        <div className="h-2 w-10 rounded-sm bg-[#ffd200]" />
        <div className="h-2 w-4 rounded-sm bg-[#f2efe6]/70" />
      </div>
      <div className="space-y-2 rounded-sm border border-[#1f4a3c] bg-[#0e3a2e] p-2">
        <div className="h-2 w-20 rounded-sm bg-[#f2efe6]" />
        <div className="h-2 w-28 rounded-sm bg-[#c2d4cb]/60" />
      </div>
      <div className="flex gap-2">
        <div className="h-8 flex-1 rounded-sm border border-[#1f4a3c] bg-[#144a3b]" />
        <div className="h-8 flex-1 rounded-sm border border-[#1f4a3c] bg-[#144a3b]" />
      </div>
    </div>
  );
}

function SystemPreview() {
  return (
    <div
      aria-hidden="true"
      className="relative overflow-hidden rounded-sm border border-border bg-[#f2efe6]"
    >
      <div className="p-0.5">
        <LightPreview />
      </div>
      <div
        className="absolute inset-0"
        style={{
          clipPath: "polygon(100% 0, 0 0, 100% 100%)",
        }}
      >
        <div className="p-0.5">
          <DarkPreview />
        </div>
      </div>
    </div>
  );
}

export default function AppearancePage() {
  const { setTheme, theme } = useTheme();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const activeTheme = isHydrated ? theme : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Appearance"
        description="Choose how MitiMara looks in Pi Browser and on desktop."
      />

      <div
        role="radiogroup"
        aria-label="Theme preference"
        className="grid grid-cols-1 gap-4 sm:grid-cols-3"
      >
        {THEME_OPTIONS.map((option) => {
          const active = activeTheme === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setTheme(option.value)}
              className={cn(
                "flex h-full flex-col gap-3 rounded-sm border border-border bg-card p-3 text-left transition-colors hover:border-primary/60 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                active && "border-primary bg-muted/60",
              )}
            >
              <div className="w-full">
                {option.value === "light" ? (
                  <LightPreview />
                ) : option.value === "dark" ? (
                  <DarkPreview />
                ) : (
                  <SystemPreview />
                )}
              </div>

              <div className="flex flex-1 items-start justify-between gap-2 px-1">
                <div className="min-w-0 space-y-0.5">
                  <span className="block font-display text-base font-bold uppercase leading-none tracking-[-0.01em] text-foreground">
                    {option.label}
                  </span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">
                    {option.description}
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-transparent",
                  )}
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
