"use client";

import { toast } from "sonner";
import {
  createContext,
  ReactNode,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";

import useLocalStorage from "@/hooks/use-local-storage";
import {
  PI_OAUTH_REDIRECT_KEY,
  PI_OAUTH_REFERRAL_KEY,
  PI_OAUTH_STATE_KEY,
  PI_SIGN_IN_SCOPES,
  buildPiSignInAuthorizeUrl,
  isPiBrowserEnvironment,
  sanitizePostLoginRedirect,
} from "@/lib/auth/pi-sign-in";
import {
  normalizeReferralCode,
  resolveEffectiveReferral,
  resolveReferralToPersist,
} from "@/lib/auth/referral-capture";
import { getPiAuthScopes } from "@/lib/pi/auth-scopes";
import { onIncompletePaymentFound } from "@/lib/pi/callbacks";
import {
  formatPiSdkErrorMessage,
  isUserCancelledPiError,
} from "@/lib/pi/payment-client";
import { ensurePiSdkReady } from "@/lib/pi/sdk-store";
import {
  AuthResultSchema,
  defaultSession,
  isSessionToken,
  LoginParams,
  SessionData,
} from "@/lib/validations/session";
import useSession from "@/hooks/use-session";

const scopes = getPiAuthScopes(
  process.env.NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED === "true",
);

const PI_SIGN_IN_CLIENT_ID =
  process.env.NEXT_PUBLIC_PI_SIGN_IN_CLIENT_ID?.trim() || "";

function readRawReferralFromUrl(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return new URLSearchParams(window.location.search).get("ref") ?? undefined;
  } catch {
    return undefined;
  }
}

function readReferralFromUrl(): string | undefined {
  return normalizeReferralCode(readRawReferralFromUrl());
}

function readStoredReferral(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return normalizeReferralCode(sessionStorage.getItem(PI_OAUTH_REFERRAL_KEY));
  } catch {
    return undefined;
  }
}

export const USER_SCOPED_QUERY_KEYS = [
  ["session"],
  ["profile"],
  ["profile-rewards"],
  ["my-trees"],
  ["nearby-tree"],
  ["tree-code"],
  ["epoch-rewards"],
  ["my-bounty-drafts"],
  ["bounty-draft"],
  ["bounty-reward-detail"],
  ["my-groves"],
  ["sponsor-grove"],
  ["recommended-tree-detail"],
  ["notifications"],
  ["verification-missions"],
] as const;

export function clearUserScopedQueries(
  queryClient: QueryClient,
  mode: "remove" | "invalidate",
): void {
  for (const queryKey of USER_SCOPED_QUERY_KEYS) {
    if (mode === "remove") {
      queryClient.removeQueries({ queryKey });
    } else {
      void queryClient.invalidateQueries({ queryKey });
    }
  }
}

function toSessionData(input: {
  id: string;
  username: string;
  isLoggedIn: boolean;
  isAdmin: boolean;
}): SessionData {
  return {
    id: input.id,
    username: input.username,
    isLoggedIn: input.isLoggedIn,
    isAdmin: input.isAdmin,
  };
}

function detectPiBrowserNow(): boolean {
  if (typeof window === "undefined") return false;
  let isEmbedded = false;
  try {
    isEmbedded = window.self !== window.top;
  } catch {
    isEmbedded = true;
  }
  return isPiBrowserEnvironment({
    userAgent: navigator.userAgent,
    referrer: document.referrer,
    isEmbedded,
  });
}

function createOAuthState(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

let piBrowserHydrated = false;
let piBrowserCached = false;

function subscribePiBrowser(onStoreChange: () => void): () => void {
  if (!piBrowserHydrated) {
    piBrowserHydrated = true;
    piBrowserCached = detectPiBrowserNow();
    if (piBrowserCached) {
      startTransition(() => {
        onStoreChange();
      });
    }
  }
  return () => {};
}

function getPiBrowserSnapshot(): boolean {
  return piBrowserHydrated ? piBrowserCached : false;
}

const getServerIsPiBrowser = () => false;

export type ReauthForPaymentsResult =
  | {
      ok: true;
      accessToken: string;
      session: SessionData;
      accountChanged: boolean;
    }
  | {
      ok: false;
      reason: "not_pi_browser" | "no_pi_sdk" | "cancelled" | "failed";
      message: string;
    };

type SessionContextType = {
  session: SessionData;
  isPending: boolean;
  accessToken: string;
  isPiBrowser: boolean;
  canUsePiSignIn: boolean;
  hasNativePaymentsAuth: boolean;
  invalidateNativePaymentsAuth: () => void;
  reauthenticateForPayments: () => Promise<ReauthForPaymentsResult>;
  login: (params?: LoginParams) => Promise<void>;
  completeExternalSignIn: (sessionToken: string, session?: SessionData) => void;
  logout: () => void;
  status: "error" | "success" | "pending";
};

export const SessionContext = createContext<SessionContextType | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const [accessToken, setAccessToken] = useLocalStorage<string>(
    "access-token",
    "",
  );
  const [hasNativePaymentsAuth, setHasNativePaymentsAuth] = useState(false);
  const isPiBrowser = useSyncExternalStore(
    subscribePiBrowser,
    getPiBrowserSnapshot,
    getServerIsPiBrowser,
  );
  const router = useRouter();
  const pathname = usePathname();

  const { data, status, mutate, mutateAsync, mutateStatus, isLoading } =
    useSession(accessToken);
  const isPending = isLoading || mutateStatus === "pending";
  const lastKnownUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (data?.isLoggedIn && data.id) {
      lastKnownUserIdRef.current = data.id;
    }
  }, [data?.isLoggedIn, data?.id]);

  useEffect(() => {
    if (accessToken && !isSessionToken(accessToken)) {
      setAccessToken("");
    }
  }, [accessToken, setAccessToken]);

  const lastReferralCapturePathRef = useRef<string | null>(null);

  useEffect(() => {
    if (status === "pending") return;
    if (lastReferralCapturePathRef.current === pathname) return;
    lastReferralCapturePathRef.current = pathname;
    const referral = resolveReferralToPersist({
      isLoggedIn: Boolean(data?.isLoggedIn),
      rawUrlReferral: readRawReferralFromUrl(),
    });
    if (!referral) return;
    try {
      sessionStorage.setItem(PI_OAUTH_REFERRAL_KEY, referral);
    } catch {
      // Ignore storage failures; the URL fallback still works during login.
    }
  }, [data?.isLoggedIn, pathname, status]);

  useEffect(() => {
    if (
      isSessionToken(accessToken) &&
      status === "success" &&
      data &&
      !data.isLoggedIn
    ) {
      setAccessToken("");
      // Clear the native payments-auth flag alongside the expired token.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHasNativePaymentsAuth(false);
    }
  }, [accessToken, status, data, setAccessToken]);

  const completeExternalSignIn = useCallback(
    (sessionToken: string, session?: SessionData) => {
      const previousUserId = lastKnownUserIdRef.current;
      const accountChanged = Boolean(
        session && previousUserId && session.id !== previousUserId,
      );
      if (accountChanged) {
        clearUserScopedQueries(queryClient, "remove");
      }
      if (session?.id) {
        lastKnownUserIdRef.current = session.id;
      }
      setAccessToken(sessionToken);
      if (session) {
        queryClient.setQueryData(["session", sessionToken], session);
      } else {
        void queryClient.invalidateQueries({ queryKey: ["session"] });
      }
    },
    [queryClient, setAccessToken],
  );

  const invalidateNativePaymentsAuth = useCallback(() => {
    setHasNativePaymentsAuth(false);
  }, []);

  const logout = useCallback(() => {
    setAccessToken("");
    setHasNativePaymentsAuth(false);
    lastKnownUserIdRef.current = null;
    try {
      sessionStorage.removeItem(PI_OAUTH_REFERRAL_KEY);
    } catch {
      // Ignore storage cleanup failures.
    }
    clearUserScopedQueries(queryClient, "remove");
  }, [queryClient, setAccessToken]);

  const login = useCallback(
    async (params?: LoginParams) => {
      if (
        detectPiBrowserNow() &&
        typeof window.Pi?.authenticate !== "function"
      ) {
        await ensurePiSdkReady({
          sandbox: process.env.NODE_ENV !== "production",
        });
      }
      const canUseNativeBridge =
        detectPiBrowserNow() && typeof window.Pi?.authenticate === "function";

      if (!canUseNativeBridge) {
        if (!PI_SIGN_IN_CLIENT_ID) {
          toast.info("Open MitiMara inside Pi Browser to sign in with Pi.");
          return;
        }

        const state = createOAuthState();
        const redirectUri = `${window.location.origin}/signin/callback`;
        const targetRedirect = sanitizePostLoginRedirect(params?.redirect);
        const effectiveReferral = resolveEffectiveReferral({
          explicitReferral: params?.referral,
          urlReferral: readReferralFromUrl(),
          storedReferral: readStoredReferral(),
        });

        try {
          sessionStorage.setItem(PI_OAUTH_STATE_KEY, state);
          sessionStorage.setItem(PI_OAUTH_REDIRECT_KEY, targetRedirect);
          if (effectiveReferral) {
            sessionStorage.setItem(PI_OAUTH_REFERRAL_KEY, effectiveReferral);
          } else {
            sessionStorage.removeItem(PI_OAUTH_REFERRAL_KEY);
          }
        } catch {
          toast.error(
            "Enable browser storage to complete Pi Sign-In, or open MitiMara in Pi Browser.",
          );
          return;
        }

        const authorizeUrl = buildPiSignInAuthorizeUrl({
          clientId: PI_SIGN_IN_CLIENT_ID,
          redirectUri,
          scopes: [...PI_SIGN_IN_SCOPES],
          state,
        });

        if (typeof window.Pi?.signIn === "function") {
          try {
            await window.Pi.signIn({
              clientId: PI_SIGN_IN_CLIENT_ID,
              redirectUri,
              scopes: [...PI_SIGN_IN_SCOPES],
              state,
            });
            return;
          } catch {
            // Fall back to direct OAuth redirect if SDK signIn helper fails.
          }
        }

        window.location.assign(authorizeUrl);
        return;
      }

      try {
        const authResult: AuthResultSchema = await window.Pi.authenticate(
          scopes,
          onIncompletePaymentFound,
        );
        const effectiveReferral = resolveEffectiveReferral({
          explicitReferral: params?.referral,
          urlReferral: readReferralFromUrl(),
          storedReferral: readStoredReferral(),
        });
        mutate(
          {
            accessToken: authResult.accessToken,
            ...(effectiveReferral ? { referral: effectiveReferral } : {}),
          },
          {
            onSuccess: (response) => {
              try {
                sessionStorage.removeItem(PI_OAUTH_REFERRAL_KEY);
              } catch {
                // Ignore storage cleanup failures.
              }
              const sessionData = toSessionData(response);
              const previousUserId =
                (data?.isLoggedIn && data.id) || lastKnownUserIdRef.current;
              const accountChanged = Boolean(
                previousUserId && previousUserId !== sessionData.id,
              );
              if (accountChanged) {
                clearUserScopedQueries(queryClient, "remove");
              }
              lastKnownUserIdRef.current = sessionData.id;
              setAccessToken(response.sessionToken);
              setHasNativePaymentsAuth(true);
              queryClient.setQueryData(
                ["session", response.sessionToken],
                sessionData,
              );
              toast.success("You are successfully logged in");
            },
            onError: (error) => {
              setAccessToken("");
              setHasNativePaymentsAuth(false);
              toast.error(error.message);
            },
            onSettled: () => {
              if (params?.redirect) {
                router.push(sanitizePostLoginRedirect(params.redirect));
              }
            },
          },
        );
      } catch (_e) {
        toast.error("Network Error");
        console.log("LOG_IN_ACTION", _e);
      }
    },
    [data, mutate, queryClient, router, setAccessToken],
  );

  const reauthenticateForPayments = useCallback(async (): Promise<ReauthForPaymentsResult> => {
    if (!detectPiBrowserNow()) {
      return {
        ok: false,
        reason: "not_pi_browser",
        message: "Open MitiMara inside Pi Browser to sign in for Pi Payments.",
      };
    }

    const sdkReady = await ensurePiSdkReady({
      sandbox: process.env.NODE_ENV !== "production",
    });
    if (
      !sdkReady ||
      typeof window === "undefined" ||
      typeof window.Pi?.authenticate !== "function"
    ) {
      return {
        ok: false,
        reason: "no_pi_sdk",
        message:
          "Pi Wallet connection isn't ready yet. Retry or reload this page in Pi Browser.",
      };
    }

    let authResult: AuthResultSchema;
    try {
      authResult = await window.Pi.authenticate(
        scopes,
        onIncompletePaymentFound,
      );
    } catch (error) {
      if (isUserCancelledPiError(error)) {
        return {
          ok: false,
          reason: "cancelled",
          message: "Pi sign-in was cancelled.",
        };
      }
      return {
        ok: false,
        reason: "failed",
        message: formatPiSdkErrorMessage(
          error,
          "Could not sign in with Pi. Please try again.",
        ),
      };
    }

    let response;
    try {
      response = await mutateAsync({ accessToken: authResult.accessToken });
    } catch (error) {
      return {
        ok: false,
        reason: "failed",
        message: formatPiSdkErrorMessage(
          error,
          "Could not verify your Pi session. Please try signing in again.",
        ),
      };
    }

    if (!response.isLoggedIn) {
      return {
        ok: false,
        reason: "failed",
        message: "Could not verify your Pi session. Please try signing in again.",
      };
    }

    const sessionData = toSessionData(response);
    const currentSession = data || defaultSession;
    const previousUserId =
      (currentSession.isLoggedIn && currentSession.id) ||
      lastKnownUserIdRef.current;
    const accountChanged = Boolean(
      previousUserId && sessionData.id !== previousUserId,
    );
    if (accountChanged) {
      clearUserScopedQueries(queryClient, "remove");
    }
    lastKnownUserIdRef.current = sessionData.id;

    setAccessToken(response.sessionToken);
    setHasNativePaymentsAuth(true);
    queryClient.setQueryData(
      ["session", response.sessionToken],
      sessionData,
    );

    return {
      ok: true,
      accessToken: response.sessionToken,
      session: sessionData,
      accountChanged,
    };
  }, [data, mutateAsync, queryClient, setAccessToken]);

  const contextValue = useMemo(
    () => ({
      session: data || defaultSession,
      isPending,
      isPiBrowser,
      canUsePiSignIn: Boolean(PI_SIGN_IN_CLIENT_ID),
      hasNativePaymentsAuth,
      invalidateNativePaymentsAuth,
      reauthenticateForPayments,
      login,
      completeExternalSignIn,
      logout,
      status,
      accessToken,
    }),
    [
      accessToken,
      completeExternalSignIn,
      data,
      hasNativePaymentsAuth,
      invalidateNativePaymentsAuth,
      isPending,
      isPiBrowser,
      login,
      logout,
      reauthenticateForPayments,
      status,
    ],
  );

  return (
    <SessionContext.Provider value={contextValue}>
      {children}
    </SessionContext.Provider>
  );
}

const useCurrentSession = () => {
  const sessionContext = useContext(SessionContext);

  if (!sessionContext) {
    throw new Error(
      "useClient has to be used within <SessionContext.Provider>",
    );
  }

  return sessionContext;
};

export default useCurrentSession;
