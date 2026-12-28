"use client";

import { toast } from "sonner";
import {
  createContext,
  ReactNode,
  startTransition,
  useCallback,
  useContext,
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
  AuthResultSchema,
  defaultSession,
  LoginParams,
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

type SessionContextType = {
  session: SessionData;
  isPending: boolean;
  accessToken: string;
  isPiBrowser: boolean;
  canUsePiSignIn: boolean;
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
  const isPiBrowser = useSyncExternalStore(
    subscribePiBrowser,
    getPiBrowserSnapshot,
    getServerIsPiBrowser,
  );
  const router = useRouter();

  const { data, status, mutate, mutateStatus, isLoading } =
    useSession(accessToken);
  const isPending = isLoading || mutateStatus === "pending";

  const completeExternalSignIn = useCallback(
    (token: string) => {
      setAccessToken(token);
      queryClient.invalidateQueries({ queryKey: ["session"] });
    },
    [queryClient, setAccessToken],
  );

  const logout = () => {
    setAccessToken("");
    for (const queryKey of [
      ["session"],
      ["profile"],
      ["profile-rewards"],
      ["my-trees"],
      ["nearby-tree"],
      ["tree-code"],
    ]) {
      queryClient.removeQueries({ queryKey });
    }
  };

  const login = async (params?: LoginParams) => {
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
            toast.success("You are successfully logged in");
          },
          onError: (error) => {
            setAccessToken("");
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

  return (
    <SessionContext.Provider
      value={{
        session: data || defaultSession,
        isPending,
        isPiBrowser,
        canUsePiSignIn: Boolean(PI_SIGN_IN_CLIENT_ID),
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
