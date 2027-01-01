"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, BellRing, CheckCheck } from "lucide-react";
import { toast } from "sonner";

import { AuthGate } from "@/components/app/auth-gate";
import {
  DEFAULT_NOTIFICATION_ICON,
  NOTIFICATION_ICONS,
  formatNotificationRelativeTime,
} from "@/components/app/notification-display";
import { EmptyState, ErrorStateCard } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import useProfile from "@/hooks/queries/use-profile";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useSetPiNotificationsEnabled,
} from "@/hooks/queries/use-notifications";
import type { NotificationFilter } from "@/lib/validations/notifications";
import { cn } from "@/lib/utils";

const PI_NOTIFICATIONS_ENABLED =
  process.env.NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED === "true";

function InboxSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading notifications"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Skeleton className="h-11 w-44 rounded-md" />
        <Skeleton className="h-10 w-32 rounded-md" />
      </div>
      {Array.from({ length: 4 }, (_, index) => (
        <div
          key={index}
          className="flex items-start gap-3 rounded-xl border border-border bg-card p-4"
        >
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2 rounded-md" />
            <Skeleton className="h-3 w-full rounded-md" />
            <Skeleton className="h-3 w-2/3 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PiNotificationToggleCard() {
  const { data: profile } = useProfile();
  const mutation = useSetPiNotificationsEnabled();
  const serverEnabled = profile?.piNotificationsEnabled ?? false;
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const enabled = optimistic ?? serverEnabled;

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary"
        >
          <BellRing className="size-4" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-sm font-semibold leading-snug text-foreground">
            Pi Notification Center
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Send important tree and reward alerts to your Pi Notification
            Center. In-app notifications always stay available here.
          </p>
        </div>
      </div>
      <Button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Pi Notification Center alerts"
        variant={enabled ? "pi" : "outline"}
        size="sm"
        className="min-h-10 shrink-0 self-start sm:self-auto"
        disabled={mutation.isPending}
        onClick={() => {
          const next = !enabled;
          setOptimistic(next);
          mutation.mutate(next, {
            onError: () => {
              toast.error("Could not update Pi notifications");
            },
            onSettled: () => {
              setOptimistic(null);
            },
          });
        }}
      >
        {enabled ? "On" : "Off"}
      </Button>
    </section>
  );
}

function NotificationsInboxContent() {
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const {
    items,
    unreadCount,
    isLoading,
    error,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useNotifications(filter);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          value={filter}
          onValueChange={(value) => {
            if (value === "all" || value === "unread") {
              setFilter(value);
            }
          }}
          aria-label="Filter notifications"
          className="w-full sm:w-auto"
        >
          <SegmentedControlItem value="all">All</SegmentedControlItem>
          <SegmentedControlItem value="unread">Unread</SegmentedControlItem>
        </SegmentedControl>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-10"
          disabled={unreadCount === 0 || markAllRead.isPending}
          onClick={() => markAllRead.mutate()}
        >
          <CheckCheck className="size-4" aria-hidden="true" />
          Mark all read
        </Button>
      </div>

      {PI_NOTIFICATIONS_ENABLED ? <PiNotificationToggleCard /> : null}

      {isLoading ? (
        <InboxSkeleton />
      ) : error ? (
        <ErrorStateCard
          title="Unable to load notifications"
          description="We could not load your notifications. Check your connection and try again."
          onRetry={() => {
            void refetch();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell aria-hidden="true" />}
          title={
            filter === "unread"
              ? "No unread notifications"
              : "No notifications yet"
          }
          description={
            filter === "unread"
              ? "You have caught up. New unread alerts will appear here."
              : "Tree checks, verdicts, rewards, and Local Bounty updates will appear here as they happen."
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const unread = item.readAt === null;
            const Icon = NOTIFICATION_ICONS[item.type] ?? DEFAULT_NOTIFICATION_ICON;
            return (
              <li key={item.id}>
                <Link
                  href={item.subroute}
                  onClick={() => {
                    if (unread) {
                      markRead.mutate(item.id);
                    }
                  }}
                  className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-2 size-2 shrink-0 rounded-full",
                      unread ? "bg-pi" : "bg-transparent",
                    )}
                  />
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary"
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span
                        className={cn(
                          "min-w-0 break-words text-sm leading-snug text-foreground",
                          unread ? "font-semibold" : "font-medium",
                        )}
                      >
                        {item.title}
                      </span>
                      <span className="shrink-0 text-xs leading-snug text-muted-foreground tabular-nums">
                        {formatNotificationRelativeTime(item.createdAt)}
                      </span>
                    </span>
                    <span className="break-words text-sm leading-relaxed text-muted-foreground">
                      {item.body}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {hasNextPage ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            disabled={isFetchingNextPage}
            onClick={() => {
              void fetchNextPage();
            }}
          >
            {isFetchingNextPage ? "Loading..." : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export default function NotificationsInbox() {
  return (
    <AuthGate
      title="Sign in to view notifications"
      description="Sign in with Pi Browser to see tree checks, verdicts, reward payouts, and Local Bounty updates."
      redirect="/app/notifications"
      loadingFallback={<InboxSkeleton />}
    >
      <NotificationsInboxContent />
    </AuthGate>
  );
}
