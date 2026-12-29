"use client";

import { toast } from "sonner";
import {
  createContext,
  ReactNode,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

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
import { onIncompletePaymentFound } from "@/lib/pi/callbacks";
import {
  formatPiSdkErrorMessage,
  isUserCancelledPiError,
} from "@/lib/pi/payment-client";
import { ensurePiSdkReady } from "@/lib/pi/sdk-store";
import {
  AuthResultSchema,
  defaultSession,
  LoginParams,
  sessionSchema,
  SessionData,
} from "@/lib/validations/session";
import useSession from "@/hooks/use-session";
import { Scope } from "@/types/pi";

const scopes: Scope[] = ["payments", "username", "wallet_address"];

const PI_SIGN_IN_CLIENT_ID =
  process.env.NEXT_PUBLIC_PI_SIGN_IN_CLIENT_ID?.trim() || "";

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
  completeExternalSignIn: (accessToken: string) => void;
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

  const { data, status, mutate, mutateAsync, mutateStatus, isLoading } =
    useSession(accessToken);
  const isPending = isLoading || mutateStatus === "pending";
  const lastKnownUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (data?.isLoggedIn && data.id) {
      lastKnownUserIdRef.current = data.id;
    }
  }, [data?.isLoggedIn, data?.id]);

  const completeExternalSignIn = useCallback(
    (token: string) => {
      setAccessToken(token);
      queryClient.invalidateQueries({ queryKey: ["session"] });
    },
    [queryClient, setAccessToken],
  );

  const invalidateNativePaymentsAuth = useCallback(() => {
    setHasNativePaymentsAuth(false);
  }, []);

  const logout = () => {
    setAccessToken("");
    setHasNativePaymentsAuth(false);
    lastKnownUserIdRef.current = null;
    for (const queryKey of [
      ["session"],
      ["profile"],
      ["profile-rewards"],
      ["my-trees"],
      ["nearby-tree"],
      ["tree-code"],
      ["epoch-rewards"],
      ["my-bounty-drafts"],
      ["bounty-draft"],
    ]) {
      queryClient.removeQueries({ queryKey });
    }
  };

  const login = async (params?: LoginParams) => {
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

      try {
        sessionStorage.setItem(PI_OAUTH_STATE_KEY, state);
        sessionStorage.setItem(PI_OAUTH_REDIRECT_KEY, targetRedirect);
        if (params?.referral?.trim()) {
          sessionStorage.setItem(PI_OAUTH_REFERRAL_KEY, params.referral.trim());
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
      mutate(
        { accessToken: authResult.accessToken, referral: params?.referral },
        {
          onSuccess: (_data, variables) => {
            setAccessToken(variables.accessToken);
            setHasNativePaymentsAuth(true);
            toast.success("You are successfully logged in");
          },
          onError: (error) => {
            setAccessToken("");
            setHasNativePaymentsAuth(false);
            toast.error(error.message);
          },
          onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ["session"] });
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
  };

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

    const parsed = sessionSchema.safeParse(response.data);
    if (!parsed.success || !parsed.data.isLoggedIn) {
      return {
        ok: false,
        reason: "failed",
        message: "Could not verify your Pi session. Please try signing in again.",
      };
    }

    const currentSession = data || defaultSession;
    const previousUserId =
      (currentSession.isLoggedIn && currentSession.id) ||
      lastKnownUserIdRef.current;
    const accountChanged = Boolean(
      previousUserId && parsed.data.id !== previousUserId,
    );
    lastKnownUserIdRef.current = parsed.data.id;

    setAccessToken(authResult.accessToken);
    setHasNativePaymentsAuth(true);
    queryClient.setQueryData(
      ["session", authResult.accessToken],
      parsed.data,
    );
    queryClient.invalidateQueries({ queryKey: ["session"] });

    if (accountChanged) {
      for (const queryKey of [
        ["profile"],
        ["profile-rewards"],
        ["epoch-rewards"],
        ["my-trees"],
        ["nearby-tree"],
        ["my-bounty-drafts"],
        ["bounty-draft"],
      ]) {
        queryClient.invalidateQueries({ queryKey });
      }
    }

    return {
      ok: true,
      accessToken: authResult.accessToken,
      session: parsed.data,
      accountChanged,
    };
  }, [data, mutateAsync, queryClient, setAccessToken]);

  return (
    <SessionContext.Provider
      value={{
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
      }}
    >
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
