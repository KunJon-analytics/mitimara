import type { SessionTokenPort } from "./session-token";

export type PiIdentity = Readonly<{ uid: string; username: string }>;

export type PiIdentityResult =
  | { readonly ok: true; readonly identity: PiIdentity }
  | { readonly ok: false; readonly reason: "invalid" | "unavailable" };

export type PiIdentityPort = {
  verify(accessToken: string): Promise<PiIdentityResult>;
};

export type StoredUser = Readonly<{
  id: string;
  uid: string;
  username: string;
  isActive: boolean;
  points: number;
  policingPoints: number;
}>;

export type UserStorePort = {
  findByUid(uid: string): Promise<StoredUser | null>;
  create(data: {
    uid: string;
    username: string;
    accessToken: string;
    referrer?: string;
    points: number;
  }): Promise<
    { status: "created"; user: StoredUser } | { status: "conflict" }
  >;
  updateOnSignIn(
    uid: string,
    data: { username: string; accessToken: string },
  ): Promise<StoredUser>;
};

export type AuthEventPort = {
  userCreated(payload: { userId: string }): Promise<void>;
};

export type Caller = Readonly<{
  id: string;
  uid: string;
  username: string;
  points: number;
  policingPoints: number;
  isAdmin: boolean;
}>;

export type AdminCaller = Caller & { readonly isAdmin: true };

export type Session = Readonly<{
  id: string;
  username: string;
  isLoggedIn: boolean;
  isAdmin: boolean;
}>;

export const EMPTY_SESSION: Session = Object.freeze({
  id: "",
  username: "",
  isLoggedIn: false,
  isAdmin: false,
});

export type AuthFailureCode =
  | "unauthenticated"
  | "inactive"
  | "forbidden"
  | "provider_unavailable";

export type AuthFailure =
  | {
      readonly ok: false;
      readonly failure: "unauthenticated";
      readonly status: 401;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly failure: "inactive";
      readonly status: 403;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly failure: "forbidden";
      readonly status: 403;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly failure: "provider_unavailable";
      readonly status: 503;
      readonly message: string;
    };

export type NonAdminAuthFailure = Exclude<
  AuthFailure,
  { readonly failure: "forbidden" }
>;

export type AuthenticateSuccess<C extends Caller = Caller> = {
  readonly ok: true;
  readonly caller: C;
  readonly session: Session & { readonly isLoggedIn: true };
};

export type SignInSuccess = AuthenticateSuccess<Caller> & {
  readonly created: boolean;
  readonly sessionToken: string;
  /** Epoch milliseconds (`exp * 1000`) matching the session token's `exp` claim. */
  readonly expiresAt: number;
};

export type CallerAuthDeps = {
  readonly piIdentity: PiIdentityPort;
  readonly sessionTokens: SessionTokenPort;
  readonly userStore: UserStorePort;
  readonly events: AuthEventPort;
  readonly adminUsernames?: readonly string[];
  readonly starterPoints: number;
  readonly onEventError?: (
    error: unknown,
    context: { event: "auth/user.created"; userId: string },
  ) => void;
};

export type CallerAuth = {
  authenticate(
    accessToken: string | null | undefined,
    options: { readonly requireAdmin: true },
  ): Promise<AuthenticateSuccess<AdminCaller> | AuthFailure>;
  authenticate(
    accessToken: string | null | undefined,
    options?: { readonly requireAdmin?: false },
  ): Promise<AuthenticateSuccess<Caller> | NonAdminAuthFailure>;
  signIn(input: {
    readonly accessToken: string | null | undefined;
    readonly referral?: string | null | undefined;
  }): Promise<SignInSuccess | NonAdminAuthFailure>;
};

export const DEFAULT_ADMIN_USERNAMES = ["gshawn"] as const;

export function parseAdminUsernames(raw?: string | null): readonly string[] {
  const parsed = (raw ?? "")
    .split(",")
    .map((username) => username.trim().toLowerCase())
    .filter((username) => username.length > 0);

  return parsed.length > 0 ? parsed : [...DEFAULT_ADMIN_USERNAMES];
}

export function toSession(
  caller: Caller,
): Session & { readonly isLoggedIn: true } {
  return {
    id: caller.id,
    username: caller.username,
    isLoggedIn: true,
    isAdmin: caller.isAdmin,
  };
}

function hasValidTokenShape(token: string | null | undefined): token is string {
  return typeof token === "string" && token.length > 0 && !/\s/.test(token);
}

function unauthenticatedFailure(): NonAdminAuthFailure {
  return {
    ok: false,
    failure: "unauthenticated",
    status: 401,
    message: "Authentication required",
  };
}

function inactiveFailure(): NonAdminAuthFailure {
  return {
    ok: false,
    failure: "inactive",
    status: 403,
    message: "Account is inactive",
  };
}

function providerUnavailableFailure(): NonAdminAuthFailure {
  return {
    ok: false,
    failure: "provider_unavailable",
    status: 503,
    message: "Authentication provider is unavailable",
  };
}

function forbiddenFailure(): AuthFailure {
  return {
    ok: false,
    failure: "forbidden",
    status: 403,
    message: "Admin access is required",
  };
}

function normalizeAdminUsernames(
  adminUsernames?: readonly string[],
): readonly string[] {
  const source = adminUsernames ?? DEFAULT_ADMIN_USERNAMES;
  return source
    .map((username) => username.trim().toLowerCase())
    .filter((username) => username.length > 0);
}

function sanitizeReferral(
  referral: string | null | undefined,
  verifiedUsername: string,
): string | undefined {
  if (typeof referral !== "string") return undefined;
  const trimmed = referral.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.toLowerCase() === verifiedUsername.trim().toLowerCase()) {
    return undefined;
  }
  return trimmed;
}

function buildCaller(
  user: StoredUser,
  adminUsernames: readonly string[],
): Caller {
  const isAdmin = adminUsernames.includes(
    user.username.trim().toLowerCase(),
  );
  return {
    id: user.id,
    uid: user.uid,
    username: user.username,
    points: user.points,
    policingPoints: user.policingPoints,
    isAdmin,
  };
}

const REDACTED_PI_ACCESS_TOKEN = "redacted";

export function createCallerAuth(deps: CallerAuthDeps): CallerAuth {
  const adminUsernames = normalizeAdminUsernames(deps.adminUsernames);

  function authenticate(
    accessToken: string | null | undefined,
    options: { readonly requireAdmin: true },
  ): Promise<AuthenticateSuccess<AdminCaller> | AuthFailure>;
  function authenticate(
    accessToken: string | null | undefined,
    options?: { readonly requireAdmin?: false },
  ): Promise<AuthenticateSuccess<Caller> | NonAdminAuthFailure>;
  async function authenticate(
    accessToken: string | null | undefined,
    options?: { readonly requireAdmin?: boolean },
  ): Promise<AuthenticateSuccess<Caller> | AuthFailure> {
    if (!hasValidTokenShape(accessToken)) {
      return unauthenticatedFailure();
    }

    const verified = deps.sessionTokens.verify(accessToken);
    if (!verified.ok) {
      return unauthenticatedFailure();
    }

    const claims = verified.claims;
    const user = await deps.userStore.findByUid(claims.uid);
    if (!user || user.id !== claims.sub) {
      return unauthenticatedFailure();
    }
    if (!user.isActive) {
      return inactiveFailure();
    }

    const caller = buildCaller(user, adminUsernames);
    if (options?.requireAdmin === true && !caller.isAdmin) {
      return forbiddenFailure();
    }

    return {
      ok: true,
      caller,
      session: toSession(caller),
    };
  }

  function issueSessionFor(user: StoredUser): {
    readonly sessionToken: string;
    readonly expiresAt: number;
  } {
    const issued = deps.sessionTokens.issue({
      uid: user.uid,
      userId: user.id,
      username: user.username,
    });
    return {
      sessionToken: issued.token,
      expiresAt: issued.expiresAt,
    };
  }

  async function signIn(input: {
    readonly accessToken: string | null | undefined;
    readonly referral?: string | null | undefined;
  }): Promise<SignInSuccess | NonAdminAuthFailure> {
    const accessToken = input.accessToken;
    if (!hasValidTokenShape(accessToken)) {
      return unauthenticatedFailure();
    }

    const identityResult = await deps.piIdentity.verify(accessToken);
    if (!identityResult.ok) {
      return identityResult.reason === "unavailable"
        ? providerUnavailableFailure()
        : unauthenticatedFailure();
    }

    const identity = identityResult.identity;
    const existing = await deps.userStore.findByUid(identity.uid);

    if (existing) {
      if (!existing.isActive) {
        return inactiveFailure();
      }
      const updated = await deps.userStore.updateOnSignIn(identity.uid, {
        username: identity.username,
        accessToken: REDACTED_PI_ACCESS_TOKEN,
      });
      const caller = buildCaller(updated, adminUsernames);
      return {
        ok: true,
        created: false,
        caller,
        session: toSession(caller),
        ...issueSessionFor(updated),
      };
    }

    const referrer = sanitizeReferral(input.referral, identity.username);
    const createResult = await deps.userStore.create({
      uid: identity.uid,
      username: identity.username,
      accessToken: REDACTED_PI_ACCESS_TOKEN,
      ...(referrer !== undefined ? { referrer } : {}),
      points: deps.starterPoints,
    });

    if (createResult.status === "conflict") {
      const racedUser = await deps.userStore.findByUid(identity.uid);
      if (!racedUser) {
        return unauthenticatedFailure();
      }
      if (!racedUser.isActive) {
        return inactiveFailure();
      }
      const updated = await deps.userStore.updateOnSignIn(identity.uid, {
        username: identity.username,
        accessToken: REDACTED_PI_ACCESS_TOKEN,
      });
      const caller = buildCaller(updated, adminUsernames);
      return {
        ok: true,
        created: false,
        caller,
        session: toSession(caller),
        ...issueSessionFor(updated),
      };
    }

    const createdUser = createResult.user;
    if (!createdUser.isActive) {
      return inactiveFailure();
    }

    const caller = buildCaller(createdUser, adminUsernames);
    try {
      await deps.events.userCreated({ userId: createdUser.id });
    } catch (error) {
      deps.onEventError?.(error, {
        event: "auth/user.created",
        userId: createdUser.id,
      });
    }

    return {
      ok: true,
      created: true,
      caller,
      session: toSession(caller),
      ...issueSessionFor(createdUser),
    };
  }

  return { authenticate, signIn };
}
