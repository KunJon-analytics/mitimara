import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

type FakeUserRecord = {
  onboardingState: unknown;
  starterChecklistDismissedAt: Date | null;
};

const state = vi.hoisted(() => ({
  record: {
    onboardingState: null,
    starterChecklistDismissedAt: null,
  } as FakeUserRecord,
  fakePrisma: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: state.fakePrisma,
  default: state.fakePrisma,
}));

import {
  dismissStarterChecklistAction,
  markOnboardingExploredAction,
  markOnboardingProofSharedAction,
  selectOnboardingRoleAction,
  updateOnboardingAction,
} from "@/actions/onboarding/update-onboarding";

function authenticateAs(id = "caller-1") {
  mocks.requireCaller.mockResolvedValue({
    ok: true,
    caller: { id, username: "alice", isAdmin: false },
  });
}

describe("onboarding server actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    authenticateAs();
    state.record = {
      onboardingState: null,
      starterChecklistDismissedAt: null,
    };

    state.fakePrisma.user.findUnique.mockImplementation(async () => ({
      onboardingState: state.record.onboardingState,
    }));

    state.fakePrisma.user.update.mockImplementation(
      async (args: {
        where: { id: string };
        data: {
          onboardingState?: unknown;
          starterChecklistDismissedAt?: Date;
        };
      }) => {
        if (args.data.onboardingState !== undefined) {
          state.record.onboardingState = args.data.onboardingState;
        }
        if (args.data.starterChecklistDismissedAt !== undefined) {
          state.record.starterChecklistDismissedAt =
            args.data.starterChecklistDismissedAt;
        }
        return {
          onboardingState: state.record.onboardingState,
          starterChecklistDismissedAt: state.record.starterChecklistDismissedAt,
        };
      },
    );
  });

  describe("selectOnboardingRoleAction", () => {
    it("rejects invalid roles before authenticating", async () => {
      await expect(
        selectOnboardingRoleAction({ role: "INVALID", accessToken: "tok" }),
      ).resolves.toEqual({ success: false, error: "Invalid params" });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
      expect(state.fakePrisma.user.update).not.toHaveBeenCalled();
    });

    it("rejects malformed access tokens before authenticating", async () => {
      await expect(
        selectOnboardingRoleAction({ role: "PLANTER", accessToken: 123 }),
      ).resolves.toEqual({ success: false, error: "Invalid params" });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
    });

    it("returns the auth failure without mutating user state", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(
        selectOnboardingRoleAction({ role: "VERIFIER" }),
      ).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(state.fakePrisma.user.update).not.toHaveBeenCalled();
    });

    it("persists the role for the authenticated caller, preserves sibling keys, and clears roleRouterDismissedAt", async () => {
      state.record.onboardingState = {
        exploredAt: "2027-01-01T00:00:00.000Z",
        sharedProofAt: "2027-01-02T00:00:00.000Z",
        roleRouterDismissedAt: "2027-01-01T12:00:00.000Z",
      };

      await expect(
        selectOnboardingRoleAction({ role: "SPONSOR", accessToken: "valid" }),
      ).resolves.toEqual({
        success: true,
        onboardingState: {
          role: "SPONSOR",
          exploredAt: "2027-01-01T00:00:00.000Z",
          sharedProofAt: "2027-01-02T00:00:00.000Z",
          roleRouterDismissedAt: null,
        },
      });

      expect(mocks.requireCaller).toHaveBeenCalledWith("valid");
      expect(state.fakePrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "caller-1" } }),
      );
    });
  });

  describe("markOnboardingExploredAction", () => {
    it("rejects malformed input before authenticating", async () => {
      await expect(
        markOnboardingExploredAction({ accessToken: 123 }),
      ).resolves.toEqual({ success: false, error: "Invalid params" });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
    });

    it("accepts undefined input while still requiring auth", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(markOnboardingExploredAction()).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(mocks.requireCaller).toHaveBeenCalledWith(undefined);
      expect(state.fakePrisma.user.update).not.toHaveBeenCalled();
    });

    it("sets exploredAt while preserving role and sharedProofAt", async () => {
      state.record.onboardingState = {
        role: "VERIFIER",
        sharedProofAt: "2027-01-02T00:00:00.000Z",
      };

      const result = await markOnboardingExploredAction("valid-token");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.onboardingState.role).toBe("VERIFIER");
        expect(result.onboardingState.sharedProofAt).toBe(
          "2027-01-02T00:00:00.000Z",
        );
        expect(typeof result.onboardingState.exploredAt).toBe("string");
        expect(
          Number.isNaN(Date.parse(result.onboardingState.exploredAt ?? "")),
        ).toBe(false);
      }
      expect(mocks.requireCaller).toHaveBeenCalledWith("valid-token");
    });
  });

  describe("markOnboardingProofSharedAction", () => {
    it("sets sharedProofAt while preserving role and exploredAt", async () => {
      state.record.onboardingState = {
        role: "PLANTER",
        exploredAt: "2027-01-01T00:00:00.000Z",
      };

      const result = await markOnboardingProofSharedAction({
        accessToken: "valid-token",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.onboardingState.role).toBe("PLANTER");
        expect(result.onboardingState.exploredAt).toBe(
          "2027-01-01T00:00:00.000Z",
        );
        expect(typeof result.onboardingState.sharedProofAt).toBe("string");
        expect(
          Number.isNaN(Date.parse(result.onboardingState.sharedProofAt ?? "")),
        ).toBe(false);
      }
    });

    it("returns auth failures without updating onboarding state", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(markOnboardingProofSharedAction()).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(state.fakePrisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe("dismissStarterChecklistAction", () => {
    it("rejects malformed input before authenticating", async () => {
      await expect(
        dismissStarterChecklistAction({ accessToken: "" }),
      ).resolves.toEqual({ success: false, error: "Invalid params" });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
    });

    it("sets starterChecklistDismissedAt without clearing onboardingState", async () => {
      state.record.onboardingState = {
        role: "PLANTER",
        exploredAt: "2027-01-01T00:00:00.000Z",
      };

      const result = await dismissStarterChecklistAction();

      expect(result.success).toBe(true);
      if (result.success) {
        expect(
          Number.isNaN(Date.parse(result.starterChecklistDismissedAt)),
        ).toBe(false);
      }
      expect(state.record.starterChecklistDismissedAt).toBeInstanceOf(Date);
      expect(state.record.onboardingState).toEqual({
        role: "PLANTER",
        exploredAt: "2027-01-01T00:00:00.000Z",
      });
      expect(state.fakePrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "caller-1" },
          data: expect.objectContaining({
            starterChecklistDismissedAt: expect.any(Date),
          }),
        }),
      );
    });
  });

  describe("updateOnboardingAction role router intents", () => {
    it("rejects unknown intents before authenticating", async () => {
      await expect(
        updateOnboardingAction({ intent: "dismiss_everything", accessToken: "tok" }),
      ).resolves.toEqual({ success: false, error: "Invalid params" });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
      expect(state.fakePrisma.user.update).not.toHaveBeenCalled();
    });

    it("returns auth failures without mutating state", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(
        updateOnboardingAction({ intent: "dismiss_role_router" }),
      ).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(state.fakePrisma.user.update).not.toHaveBeenCalled();
    });

    it("dismiss_role_router persists roleRouterDismissedAt without touching starterChecklistDismissedAt", async () => {
      state.record.onboardingState = {
        exploredAt: "2027-01-01T00:00:00.000Z",
      };

      const result = await updateOnboardingAction({
        intent: "dismiss_role_router",
        accessToken: "valid",
      });

      expect(mocks.requireCaller).toHaveBeenCalledWith("valid");
      expect(result.success).toBe(true);
      if (result.success) {
        expect(typeof result.onboardingState.roleRouterDismissedAt).toBe(
          "string",
        );
        expect(
          Number.isNaN(
            Date.parse(result.onboardingState.roleRouterDismissedAt ?? ""),
          ),
        ).toBe(false);
        expect(result.onboardingState.exploredAt).toBe(
          "2027-01-01T00:00:00.000Z",
        );
        expect(result.onboardingState.role).toBeUndefined();
      }

      expect(state.record.starterChecklistDismissedAt).toBeNull();
      expect(state.record.onboardingState).toMatchObject({
        exploredAt: "2027-01-01T00:00:00.000Z",
        roleRouterDismissedAt: expect.any(String),
      });
      const updateArgs = state.fakePrisma.user.update.mock.calls[0]?.[0] as {
        data: Record<string, unknown>;
      };
      expect(updateArgs.data).not.toHaveProperty("starterChecklistDismissedAt");
      expect(updateArgs.data).toMatchObject({
        onboardingState: {
          exploredAt: "2027-01-01T00:00:00.000Z",
          roleRouterDismissedAt: expect.any(String),
        },
      });
    });

    it("reopen_role_router clears roleRouterDismissedAt while preserving the chosen role", async () => {
      state.record.onboardingState = {
        role: "PLANTER",
        exploredAt: "2027-01-01T00:00:00.000Z",
        roleRouterDismissedAt: "2027-01-02T00:00:00.000Z",
      };

      const result = await updateOnboardingAction({
        intent: "reopen_role_router",
        accessToken: "valid",
      });

      expect(result).toEqual({
        success: true,
        onboardingState: {
          role: "PLANTER",
          exploredAt: "2027-01-01T00:00:00.000Z",
          roleRouterDismissedAt: null,
        },
      });
      expect(state.record.starterChecklistDismissedAt).toBeNull();
    });
  });
});
