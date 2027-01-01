"use client";

import {
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  setPiNotificationsEnabledAction,
} from "@/actions/notifications/manage";
import useCurrentSession from "@/components/providers/session-provider";
import {
  notificationsResponseSchema,
  type NotificationFilter,
  type NotificationsResponse,
} from "@/lib/validations/notifications";

export const NOTIFICATIONS_QUERY_KEY = ["notifications"] as const;

async function fetchNotificationsPage(input: {
  accessToken: string;
  filter: NotificationFilter;
  cursor?: string;
  limit?: number;
}): Promise<NotificationsResponse> {
  const params = new URLSearchParams({ filter: input.filter });
  if (input.cursor) {
    params.set("cursor", input.cursor);
  }
  if (typeof input.limit === "number") {
    params.set("limit", String(input.limit));
  }

  const response = await fetch(`/api/me/notifications?${params.toString()}`, {
    headers: { Authorization: `Bearer ${input.accessToken}` },
  });
  if (!response.ok) {
    throw new Error("Network response was not ok");
  }
  const json: unknown = await response.json();
  const parsed = notificationsResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("Unexpected notifications response format");
  }
  return parsed.data;
}

export function useNotificationPreview() {
  const { accessToken, session } = useCurrentSession();

  const query = useQuery({
    queryKey: [...NOTIFICATIONS_QUERY_KEY, "preview", session.id],
    staleTime: 1000 * 30,
    queryFn: Boolean(accessToken && session.isLoggedIn)
      ? () =>
          fetchNotificationsPage({
            accessToken,
            filter: "all",
            limit: 5,
          })
      : skipToken,
  });

  return {
    ...query,
    items: query.data?.items ?? [],
    unreadCount: query.data?.unreadCount ?? 0,
  };
}

export function useNotifications(filter: NotificationFilter = "all") {
  const { accessToken, session } = useCurrentSession();

  const query = useInfiniteQuery<
    NotificationsResponse,
    Error,
    InfiniteData<NotificationsResponse>,
    readonly ["notifications", "inbox", string, NotificationFilter],
    string | undefined
  >({
    queryKey: ["notifications", "inbox", session.id, filter],
    staleTime: 1000 * 30,
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    queryFn: Boolean(accessToken && session.isLoggedIn)
      ? async ({ pageParam }) =>
          fetchNotificationsPage({
            accessToken,
            filter,
            cursor: pageParam,
            limit: 20,
          })
      : skipToken,
  });

  const pages = query.data?.pages ?? [];
  return {
    ...query,
    items: pages.flatMap((page) => page.items),
    unreadCount: pages[0]?.unreadCount ?? 0,
  };
}

export function useMarkNotificationRead() {
  const { accessToken } = useCurrentSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      const result = await markNotificationReadAction({
        accessToken,
        notificationId,
      });
      if (!result.success) {
        throw new Error(result.error);
      }
      return result;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const { accessToken } = useCurrentSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      const result = await markAllNotificationsReadAction({ accessToken });
      if (!result.success) {
        throw new Error(result.error);
      }
      return result;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY });
    },
  });
}

export function useSetPiNotificationsEnabled() {
  const { accessToken, session } = useCurrentSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      const result = await setPiNotificationsEnabledAction({
        accessToken,
        enabled,
      });
      if (!result.success) {
        throw new Error(result.error);
      }
      return result;
    },
    onSuccess: async (result) => {
      queryClient.setQueryData(
        ["profile", session.id],
        (current: unknown) => {
          if (!current || typeof current !== "object") {
            return current;
          }
          return {
            ...(current as Record<string, unknown>),
            piNotificationsEnabled: result.enabled,
          };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY }),
        queryClient.invalidateQueries({
          queryKey: ["profile", session.id],
        }),
      ]);
    },
  });
}
