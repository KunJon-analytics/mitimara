"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner } from "sonner"
import {
  CheckCircle2,
  CircleAlert,
  Info,
  Loader2,
  TriangleAlert,
} from "lucide-react"

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="bottom-right"
      offset={{ bottom: 24, right: 92 }}
      mobileOffset={{
        bottom: "calc(8.75rem + env(safe-area-inset-bottom, 0px))",
        left: 16,
        right: 16,
      }}
      className="toaster group font-sans"
      style={
        {
          "--normal-bg": "hsl(var(--card))",
          "--normal-text": "hsl(var(--card-foreground))",
          "--normal-border": "hsl(var(--border))",
          "--border-radius": "0.75rem",
        } as React.CSSProperties
      }
      icons={{
        success: <CheckCircle2 className="size-4" aria-hidden="true" />,
        error: <CircleAlert className="size-4" aria-hidden="true" />,
        warning: <TriangleAlert className="size-4" aria-hidden="true" />,
        info: <Info className="size-4" aria-hidden="true" />,
        loading: (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ),
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:font-sans group-[.toaster]:shadow-none group-[.toaster]:rounded-lg group-[.toaster]:border group-[.toaster]:border-border group-[.toaster]:bg-card group-[.toaster]:text-card-foreground",
          success:
            "group-[.toaster]:border-success/40 [&_[data-icon]]:text-success",
          error:
            "group-[.toaster]:border-destructive/40 [&_[data-icon]]:text-destructive",
          warning:
            "group-[.toaster]:border-warning/40 [&_[data-icon]]:text-warning",
          info: "group-[.toaster]:border-info/40 [&_[data-icon]]:text-info",
          loading: "[&_[data-icon]]:text-muted-foreground",
          title: "font-medium text-sm text-card-foreground",
          description:
            "group-[.toast]:text-xs group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:rounded-md group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:rounded-md group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
          closeButton:
            "group-[.toast]:border-border group-[.toast]:bg-card group-[.toast]:text-muted-foreground hover:group-[.toast]:bg-accent hover:group-[.toast]:text-foreground",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
