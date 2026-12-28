import type {
  AdminCaller,
  Caller,
  CallerAuth,
  NonAdminAuthFailure,
} from "./core";

export type ActionAuthFailure = {
  readonly success: false;
  readonly error: string;
  readonly status?: 401 | 403 | 503;
};

type ActionAuthResult<C extends Caller = Caller> =
  | { readonly ok: true; readonly caller: C }
  | { readonly ok: false; readonly result: ActionAuthFailure };

export type ActionAuth = {
  requireCaller(
    accessToken: string | null | undefined,
    options: { readonly requireAdmin: true },
  ): Promise<ActionAuthResult<AdminCaller>>;
  requireCaller(
    accessToken: string | null | undefined,
    options?: { readonly requireAdmin?: false },
  ): Promise<ActionAuthResult<Caller>>;
};

function failureResult(
  failure: NonAdminAuthFailure | { readonly message: string },
): ActionAuthResult<never> {
  const status = "status" in failure ? failure.status : undefined;
  return {
    ok: false,
    result: {
      success: false,
      error: failure.message,
      ...(status !== undefined ? { status } : {}),
    },
  };
}

export function createActionAuth(auth: CallerAuth): ActionAuth {
  function requireCaller(
    accessToken: string | null | undefined,
    options: { readonly requireAdmin: true },
  ): Promise<ActionAuthResult<AdminCaller>>;
  function requireCaller(
    accessToken: string | null | undefined,
    options?: { readonly requireAdmin?: false },
  ): Promise<ActionAuthResult<Caller>>;
  async function requireCaller(
    accessToken: string | null | undefined,
    options?: { readonly requireAdmin?: boolean },
  ): Promise<ActionAuthResult<Caller>> {
    try {
      const result =
        options?.requireAdmin === true
          ? await auth.authenticate(accessToken, { requireAdmin: true })
          : await auth.authenticate(accessToken);
      if (!result.ok) {
        return failureResult(result);
      }
      return { ok: true, caller: result.caller };
    } catch (error) {
      console.error(
        "[auth/action] Unexpected error while verifying caller",
        error,
      );
      return failureResult({ message: "Internal server error" });
    }
  }

  return { requireCaller };
}
