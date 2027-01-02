"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  dismissStarterChecklistAction,
  markOnboardingExploredAction,
  markOnboardingProofSharedAction,
  selectOnboardingRoleAction,
  updateOnboardingAction,
} from "@/actions/onboarding/update-onboarding";
import useCurrentSession from "@/components/providers/session-provider";
import type {
  OnboardingRole,
  UserOnboardingState,
} from "@/lib/onboarding/state";

function patchProfileCache(
  queryClient: ReturnType<typeof useQueryClient>,
  sessionId: string,
  update: (profile: Record<string, unknown>) => Record<string, unknown>,
) {
  queryClient.setQueryData(["profile", sessionId], (current: unknown) => {
    if (!current || typeof current !== "object") {
      return current;
    }
    return update(current as Record<string, unknown>);
  });
}

function mergeOnboardingState(
  profile: Record<string, unknown>,
  nextState: UserOnboardingState,
): Record<string, unknown> {
  const existing =
    profile.onboardingState &&
    typeof profile.onboardingState === "object" &&
    !Array.isArray(profile.onboardingState)
      ? (profile.onboardingState as Record<string, unknown>)
      : {};
  return {
    ...profile,
    onboardingState: { ...existing, ...nextState },
  };
}

export function useSelectOnboardingRole() {
  const { accessToken, session } = useCurrentSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (role: OnboardingRole) => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      const result = await selectOnboardingRoleAction({ role, accessToken });
      if (!result.success) {
        throw new Error(result.error);
      }
      return result;
    },
    onMutate: (role) => {
      const previous = queryClient.getQueryData(["profile", session.id]);
      patchProfileCache(queryClient, session.id, (profile) =>
        mergeOnboardingState(profile, { role }),
      );
      return { previous };
    },
    onError: (_error, _role, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(["profile", session.id], context.previous);
      }
    },
    onSuccess: (result) => {
      patchProfileCache(queryClient, session.id, (profile) =>
        mergeOnboardingState(profile, result.onboardingState),
      );
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["profile", session.id],
      });
    },
  });
}

export function useMarkOnboardingExplored() {
  const { accessToken, session } = useCurrentSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      const result = await markOnboardingExploredAction({ accessToken });
      if (!result.success) {
        throw new Error(result.error);
      }
      return result;
    },
    onMutate: () => {
      const previous = queryClient.getQueryData(["profile", session.id]);
      patchProfileCache(queryClient, session.id, (profile) =>
        mergeOnboardingState(profile, {
          exploredAt: new Date().toISOString(),
        }),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(["profile", session.id], context.previous);
      }
    },
    onSuccess: (result) => {
      patchProfileCache(queryClient, session.id, (profile) =>
        mergeOnboardingState(profile, result.onboardingState),
      );
    },
  });
}

export function useMarkOnboardingProofShared() {
  const { accessToken, session } = useCurrentSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      const result = await markOnboardingProofSharedAction({ accessToken });
      if (!result.success) {
        throw new Error(result.error);
      }
      return result;
    },
    onSuccess: (result) => {
      patchProfileCache(queryClient, session.id, (profile) =>
        mergeOnboardingState(profile, result.onboardingState),
      );
    },
  });
}

export type OnboardingUpdateIntent =
  | "dismiss_role_router"
  | "reopen_role_router";

export function useUpdateOnboardingIntent() {
  const { accessToken, session } = useCurrentSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (intent: OnboardingUpdateIntent) => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      const result = await updateOnboardingAction({ intent, accessToken });
      if (!result.success) {
        throw new Error(result.error);
      }
      return result;
    },
    onMutate: (intent) => {
      const previous = queryClient.getQueryData(["profile", session.id]);
      patchProfileCache(queryClient, session.id, (profile) =>
        mergeOnboardingState(profile, {
          roleRouterDismissedAt:
            intent === "dismiss_role_router"
              ? new Date().toISOString()
              : null,
        }),
      );
      return { previous };
    },
    onError: (_error, _intent, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(["profile", session.id], context.previous);
      }
    },
    onSuccess: (result) => {
      patchProfileCache(queryClient, session.id, (profile) =>
        mergeOnboardingState(profile, result.onboardingState),
      );
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["profile", session.id],
      });
    },
  });
}

export function useDismissStarterChecklist() {
  const { accessToken, session } = useCurrentSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      if (!accessToken) {
        throw new Error("Not authenticated");
      }
      const result = await dismissStarterChecklistAction({ accessToken });
      if (!result.success) {
        throw new Error(result.error);
      }
      return result;
    },
    onMutate: () => {
      const previous = queryClient.getQueryData(["profile", session.id]);
      patchProfileCache(queryClient, session.id, (profile) => ({
        ...profile,
        starterChecklistDismissedAt: new Date().toISOString(),
      }));
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(["profile", session.id], context.previous);
      }
    },
    onSuccess: (result) => {
      patchProfileCache(queryClient, session.id, (profile) => ({
        ...profile,
        starterChecklistDismissedAt: result.starterChecklistDismissedAt,
      }));
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["profile", session.id],
      });
    },
  });
}
