import { skipToken, useMutation, useQuery } from "@tanstack/react-query";

import { postJson } from "@/lib/http/post-json";
import {
  defaultSession,
  isSessionToken,
  type LoginPayload,
  type SignInResponse,
  sessionSchema,
  signInResponseSchema,
} from "@/lib/validations/session";

function useSession(token: string) {
  const { status, data, isLoading } = useQuery({
    queryKey: ["session", token],
    staleTime: 1000 * 60 * 15,
    retry: false,
    queryFn: isSessionToken(token)
      ? async () => {
          const response = await fetch("/api/session", {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!response.ok) {
            throw new Error("Network response was not ok");
          }
          const json = await response.json();
          const parsed = sessionSchema.safeParse(json);
          if (!parsed.success) return defaultSession;
          return parsed.data;
        }
      : skipToken,
  });

  const {
    mutate,
    mutateAsync,
    status: mutateStatus,
  } = useMutation({
    mutationFn: async (payload: LoginPayload): Promise<SignInResponse> => {
      const result = await postJson<unknown>("/api/session", payload);
      return signInResponseSchema.parse(result.data);
    },
  });

  return { status, data, mutate, mutateAsync, mutateStatus, isLoading };
}

export default useSession;
