"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";

import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationPreview,
} from "@/hooks/queries/use-notifications";
import { cn } from "@/lib/utils";
import { formatNotificationRelativeTime } from "./notification-display";

const MAX_BADGE_COUNT = 99;

function formatBadgeCount(count: number): string {
  return count > MAX_BADGE_COUNT ? "99+" : String(count);
}

export function NotificationBell() {
  const { session, isPending } = useCurrentSession();
  const [open, setOpen] = useState(false);
  const { items, unreadCount, isLoading, error } = useNotificationPreview();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  if (isPending || !session.isLoggedIn) {
    return null;
  }

  const badgeLabel = unreadCount > 0 ? formatBadgeCount(unreadCount) : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={
            unreadCount > 0
              ? `Notifications, ${unreadCount} unread`
              : "Notifications"
          }
          className="relative size-10 shrink-0 rounded-full border-border bg-transparent text-foreground hover:border-pi/40 hover:bg-muted"
        >
          <Bell className="size-4" aria-hidden="true" />
          {badgeLabel ? (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-pi px-1 text-xs font-semibold leading-none text-pi-foreground tabular-nums"
            >
              {badgeLabel}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[22rem] p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <p className="text-sm font-semibold text-foreground">Notifications</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs font-medium text-primary hover:bg-muted hover:text-foreground"
            disabled={unreadCount === 0 || markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            Mark all read
          </Button>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-3 px-4 py-4">
            <div className="h-4 w-32 rounded-md bg-muted" />
            <div className="h-4 w-full rounded-md bg-muted" />
            <div className="h-4 w-2/3 rounded-md bg-muted" />
          </div>
        ) : error ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            Unable to load notifications.
          </p>
        ) : items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            You have no notifications yet.
          </p>
        ) : (
          <ul className="flex flex-col">
            {items.map((item, index) => {
              const unread = item.readAt === null;
              return (
                <li
                  key={item.id}
                  className={cn(
                    index > 0 ? "border-t border-border" : undefined,
                  )}
                >
                  <Link
                    href={item.subroute}
                    onClick={() => {
                      if (unread) {
                        markRead.mutate(item.id);
                      }
                      setOpen(false);
                    }}
                    className="flex gap-3 px-4 py-3 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        unread ? "bg-pi" : "bg-transparent",
                      )}
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-start justify-between gap-2">
                        <span
                          className={cn(
                            "text-sm leading-snug text-foreground",
                            unread ? "font-semibold" : "font-medium",
                          )}
                        >
                          {item.title}
                        </span>
                        <span className="shrink-0 text-xs leading-snug text-muted-foreground tabular-nums">
                          {formatNotificationRelativeTime(item.createdAt)}
                        </span>
                      </span>
                      <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {item.body}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <div className="border-t border-border px-4 py-3">
          <Link
            href="/app/notifications"
            onClick={() => setOpen(false)}
            className="block text-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover"
          >
            View all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default NotificationBell;
