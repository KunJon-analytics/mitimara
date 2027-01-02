import {
  BadgeCheck,
  Bell,
  CalendarClock,
  Clock,
  Coins,
  Gift,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Timer,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { NotificationType } from "@/generated/prisma/enums";

export const NOTIFICATION_ICONS: Readonly<Record<NotificationType, LucideIcon>> =
  {
    SURVIVAL_WINDOW_OPEN: Sprout,
    SURVIVAL_WINDOW_REMINDER: Clock,
    VERIFICATION_VERDICT: BadgeCheck,
    DISPUTE_RESOLVED: ShieldCheck,
    EPOCH_CLAIMABLE: Coins,
    EPOCH_CLAIM_EXPIRY: Timer,
    BOUNTY_FUNDED: Gift,
    BOUNTY_EXPIRING: CalendarClock,
    BOUNTY_ROLLED_OVER: RefreshCw,
    REFERRAL_ACTIVATED: Users,
    ADOPTED_TREE_SURVIVAL: Sprout,
    ADOPTION_BONUS_AVAILABLE: Gift,
    HEX_ADOPTION_CONFIRMED: ShieldCheck,
  };

export const DEFAULT_NOTIFICATION_ICON = Bell;

export function formatNotificationRelativeTime(
  value: Date | string,
  now: Date = new Date(),
): string {
  const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    return "";
  }

  const nowTimestamp = now.getTime();
  const future = timestamp > nowTimestamp;
  const diffMs = Math.abs(nowTimestamp - timestamp);
  const minuteMs = 60 * 1000;
  const hourMs = 60 * minuteMs;
  const dayMs = 24 * hourMs;

  if (diffMs < minuteMs) {
    return "Just now";
  }
  if (diffMs < hourMs) {
    const minutes = Math.floor(diffMs / minuteMs);
    return future ? `in ${minutes}m` : `${minutes}m ago`;
  }
  if (diffMs < dayMs) {
    const hours = Math.floor(diffMs / hourMs);
    return future ? `in ${hours}h` : `${hours}h ago`;
  }
  if (diffMs < 7 * dayMs) {
    const days = Math.floor(diffMs / dayMs);
    return future ? `in ${days}d` : `${days}d ago`;
  }

  const date = new Date(timestamp);
  const includeYear = date.getFullYear() !== now.getFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(includeYear ? { year: "numeric" } : {}),
  });
}
