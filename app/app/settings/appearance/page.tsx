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
    description: "Warm parchment canvas with deep canopy ink.",
  },
  {
    value: "dark",
    label: "Dark",
    description: "Deep canopy night surfaces for low light.",
  },
  {
    value: "system",
    label: "System",
    description: "Follow your device appearance setting.",
  },
];

function ThemePreview({ theme }: { theme: "light" | "dark" }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border bg-background p-2",
        theme === "dark" ? "dark" : "light",
      )}
    >
      <div className="flex items-center justify-between gap-2 rounded-md bg-canopy px-2 py-1.5">
        <div className="h-2 w-10 rounded-full bg-canopy-accent" />
        <div className="h-2 w-4 rounded-full bg-canopy-muted/70" />
      </div>
      <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-2">
        <div className="h-2 w-20 rounded-full bg-foreground" />
        <div className="h-2 w-28 rounded-full bg-muted-foreground/50" />
      </div>
      <div className="flex gap-2">
        <div className="flex h-8 flex-1 items-center justify-center rounded-md bg-primary">
          <span className="h-2 w-8 rounded-full bg-primary-foreground/80" />
        </div>
        <div className="flex h-8 flex-1 items-center justify-center rounded-md border border-border bg-card">
          <span className="size-2.5 rounded-full bg-pi" />
        </div>
      </div>
    </div>
  );
}

function LightPreview() {
  return <ThemePreview theme="light" />;
}

function DarkPreview() {
  return <ThemePreview theme="dark" />;
}

function SystemPreview() {
  return (
    <div aria-hidden="true" className="relative overflow-hidden rounded-lg">
      <LightPreview />
      <div
        className="pointer-events-none absolute inset-0"
        style={{ clipPath: "polygon(50% 0, 100% 0, 100% 100%, 50% 100%)" }}
      >
        <DarkPreview />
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

  const activeTheme = isHydrated ? (theme ?? "system") : undefined;

  return (
    <div className="flex flex-col gap-6">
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
                "flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/60 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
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
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="block font-sans text-base font-semibold leading-none tracking-tight text-foreground">
                    {option.label}
                  </span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">
                    {option.description}
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-transparent",
                  )}
                >
                  <Check className="size-3.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
        <p className="text-sm font-medium text-foreground">
          {activeTheme
            ? `Active theme: ${THEME_OPTIONS.find((option) => option.value === activeTheme)?.label ?? "System"}`
            : "Active theme: loading…"}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Your theme preference applies across public pages, the live map, and
          the workspace, and is saved in this browser.
        </p>
      </div>
    </div>
  );
}
