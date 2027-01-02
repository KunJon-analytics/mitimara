import {
  parseOnboardingState,
  type OnboardingRole,
  type UserOnboardingState,
} from "@/lib/onboarding/state";

export type OnboardingDb = {
  user: {
    findUnique(args: unknown): Promise<unknown>;
    update(args: unknown): Promise<unknown>;
  };
};

type OnboardingUserRow = {
  onboardingState?: unknown;
  starterChecklistDismissedAt?: Date | null;
};

async function readCurrentState(
  db: OnboardingDb,
  userId: string,
): Promise<UserOnboardingState> {
  const user = (await db.user.findUnique({
    where: { id: userId },
    select: { onboardingState: true },
  })) as OnboardingUserRow | null;
  return parseOnboardingState(user?.onboardingState);
}

async function writeState(
  db: OnboardingDb,
  userId: string,
  nextState: UserOnboardingState,
): Promise<UserOnboardingState> {
  const updated = (await db.user.update({
    where: { id: userId },
    data: { onboardingState: nextState },
    select: { onboardingState: true },
  })) as OnboardingUserRow | null;

  return updated?.onboardingState !== undefined
    ? parseOnboardingState(updated.onboardingState)
    : nextState;
}

export async function setOnboardingRole(
  db: OnboardingDb,
  userId: string,
  role: OnboardingRole,
): Promise<UserOnboardingState> {
  const current = await readCurrentState(db, userId);
  const next: UserOnboardingState = {
    ...current,
    role,
    roleRouterDismissedAt: null,
  };
  return writeState(db, userId, next);
}

export async function dismissRoleRouter(
  db: OnboardingDb,
  userId: string,
  now: Date = new Date(),
): Promise<UserOnboardingState> {
  const current = await readCurrentState(db, userId);
  const next: UserOnboardingState = {
    ...current,
    roleRouterDismissedAt: now.toISOString(),
  };
  return writeState(db, userId, next);
}

export async function reopenRoleRouter(
  db: OnboardingDb,
  userId: string,
): Promise<UserOnboardingState> {
  const current = await readCurrentState(db, userId);
  const next: UserOnboardingState = {
    ...current,
    roleRouterDismissedAt: null,
  };
  return writeState(db, userId, next);
}

export async function markOnboardingExplored(
  db: OnboardingDb,
  userId: string,
  now: Date = new Date(),
): Promise<UserOnboardingState> {
  const current = await readCurrentState(db, userId);
  const next: UserOnboardingState = {
    ...current,
    exploredAt: now.toISOString(),
  };
  return writeState(db, userId, next);
}

export async function markOnboardingProofShared(
  db: OnboardingDb,
  userId: string,
  now: Date = new Date(),
): Promise<UserOnboardingState> {
  const current = await readCurrentState(db, userId);
  const next: UserOnboardingState = {
    ...current,
    sharedProofAt: now.toISOString(),
  };
  return writeState(db, userId, next);
}

export async function dismissStarterChecklist(
  db: OnboardingDb,
  userId: string,
  now: Date = new Date(),
): Promise<{ starterChecklistDismissedAt: string }> {
  const updated = (await db.user.update({
    where: { id: userId },
    data: { starterChecklistDismissedAt: now },
    select: { starterChecklistDismissedAt: true },
  })) as OnboardingUserRow | null;

  const dismissedAt = updated?.starterChecklistDismissedAt ?? now;
  return {
    starterChecklistDismissedAt:
      dismissedAt instanceof Date
        ? dismissedAt.toISOString()
        : new Date(dismissedAt).toISOString(),
  };
}
