import { subMonths } from "date-fns";

import {
  MIN_POLICING_POINTS,
  MONTHS_BEFORE_TREES_ARCHIVE,
  treeLogicConfig,
} from "@/config/rules";
import { isWithinEvent } from "@/lib/local-bounty/utils";
import { createTestMediaHarness } from "@/lib/media/testing";

import { createTreeLifecycle, createTreePolicing } from "./core";
import { createTreeWorkers } from "./workers";
import {
  EDITABLE_TREE_STATUSES,
  VERIFIABLE_TREE_STATUSES,
  checkVerificationComplete,
  evaluateTreeReportEligibility,
  getTreeEvidenceAuthorization,
  matchesTreeCode,
  planReportResolution,
  planVerificationMaturity,
} from "./rules";
import type {
  BountyRewardAdjustment,
  EvidenceAuthSnapshot,
  MediaType,
  ReportResolutionPlan,
  ReportResolutionSnapshot,
  ReportableTree,
  Reporter,
  TreeConfig,
  TreeDeps,
  TreeEvent,
  TreeEventPort,
  TreeFailure,
  TreeFailureCode,
  TreeReportStatus,
  TreeResult,
  TreeStatus,
  TreeStepPort,
  TreeStores,
  UserPointAdjustment,
  VerificationCompletedStoreResult,
  VerificationMaturitySnapshot,
  VerifierClaimUpdate,
} from "./types";

export const DEFAULT_TEST_TREE_CONFIG: TreeConfig = {
  appUrl: "https://app.example.test",
  siteName: "MitiMara",
};

export type InMemoryTreeUser = {
  id: string;
  username: string;
  points: number;
  policingPoints: number;
};

export type InMemoryLocalBounty = {
  id: string;
  title: string;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  startDate: Date;
  endDate: Date;
  paymentId: string | null;
};

export type InMemoryTree = {
  id: string;
  planterId: string;
  code: string;
  latitude: number;
  longitude: number;
  status: TreeStatus;
  additionalInfo: string | null;
  isAuthentic: boolean;
  rewardClaimed: boolean;
  dateVerified: Date | null;
  localBountyId: string | null;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
};

export type InMemoryMedia = {
  id: string;
  url: string;
  type: MediaType;
  handle: string | null;
  treeId: string | null;
  treeVerificationId: string | null;
};

export type InMemoryTreeVerification = {
  id: string;
  treeId: string;
  verifierId: string;
  treeIsAuthentic: boolean;
  additionalInfo: string | null;
  rewardClaimed: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryTreeReport = {
  id: string;
  treeId: string;
  reporterId: string;
  report: string;
  status: TreeReportStatus;
  resolver: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryParticipantReward = {
  id: string;
  localBountyId: string;
  userId: string;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryAdminLogAction = {
  id: string;
  admin: string;
  reason: string;
  action: string;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryTreeStoreSeed = {
  users?: readonly InMemoryTreeUser[];
  localBounties?: readonly InMemoryLocalBounty[];
  trees?: readonly InMemoryTree[];
  media?: readonly InMemoryMedia[];
  verifications?: readonly InMemoryTreeVerification[];
  reports?: readonly InMemoryTreeReport[];
  participantRewards?: readonly InMemoryParticipantReward[];
  adminLogs?: readonly InMemoryAdminLogAction[];
};

export type InMemoryTreeStoresSnapshot = {
  users: InMemoryTreeUser[];
  localBounties: InMemoryLocalBounty[];
  trees: InMemoryTree[];
  media: InMemoryMedia[];
  verifications: InMemoryTreeVerification[];
  reports: InMemoryTreeReport[];
  participantRewards: InMemoryParticipantReward[];
  adminLogs: InMemoryAdminLogAction[];
};

export type InMemoryTreeStores = {
  users: Map<string, InMemoryTreeUser>;
  localBounties: Map<string, InMemoryLocalBounty>;
  trees: Map<string, InMemoryTree>;
  media: Map<string, InMemoryMedia>;
  verifications: Map<string, InMemoryTreeVerification>;
  reports: Map<string, InMemoryTreeReport>;
  participantRewards: Map<string, InMemoryParticipantReward>;
  adminLogs: Map<string, InMemoryAdminLogAction>;
  ports: TreeStores;
  stats: {
    p2034Injected: number;
    p2034Retries: number;
  };
  failNextWithP2034(count?: number): void;
  snapshot(): InMemoryTreeStoresSnapshot;
};

const MAX_SERIALIZABLE_RETRIES = 3;

function failure(
  code: TreeFailureCode,
  status: TreeFailure["status"],
  message: string,
  retryable?: boolean,
): TreeFailure {
  return retryable === undefined
    ? { ok: false, failure: code, status, message }
    : { ok: false, failure: code, status, message, retryable };
}

function cloneDate(date: Date): Date {
  return new Date(date.getTime());
}

function cloneUser(user: InMemoryTreeUser): InMemoryTreeUser {
  return { ...user };
}

function cloneBounty(bounty: InMemoryLocalBounty): InMemoryLocalBounty {
  return {
    ...bounty,
    startDate: cloneDate(bounty.startDate),
    endDate: cloneDate(bounty.endDate),
  };
}

function cloneTree(tree: InMemoryTree): InMemoryTree {
  return {
    ...tree,
    dateVerified: tree.dateVerified ? cloneDate(tree.dateVerified) : null,
    createdAt: cloneDate(tree.createdAt),
    updatedAt: cloneDate(tree.updatedAt),
    archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
  };
}

function cloneMedia(media: InMemoryMedia): InMemoryMedia {
  return { ...media };
}

function cloneVerification(
  verification: InMemoryTreeVerification,
): InMemoryTreeVerification {
  return {
    ...verification,
    createdAt: cloneDate(verification.createdAt),
    updatedAt: cloneDate(verification.updatedAt),
  };
}

function cloneReport(report: InMemoryTreeReport): InMemoryTreeReport {
  return {
    ...report,
    createdAt: cloneDate(report.createdAt),
    updatedAt: cloneDate(report.updatedAt),
  };
}

function cloneReward(
  reward: InMemoryParticipantReward,
): InMemoryParticipantReward {
  return {
    ...reward,
    createdAt: cloneDate(reward.createdAt),
    updatedAt: cloneDate(reward.updatedAt),
  };
}

function cloneAdminLog(
  log: InMemoryAdminLogAction,
): InMemoryAdminLogAction {
  return {
    ...log,
    createdAt: cloneDate(log.createdAt),
    updatedAt: cloneDate(log.updatedAt),
  };
}

function isEditableStatus(status: TreeStatus): boolean {
  return (EDITABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

function isVerifiableStatus(status: TreeStatus): boolean {
  return (VERIFIABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

type P2034Error = Error & { code: "P2034" };

function createP2034Error(): P2034Error {
  const error = new Error(
    "Transaction failed due to a write conflict or a deadlock",
  ) as P2034Error;
  error.code = "P2034";
  return error;
}

function isP2034Error(error: unknown): error is P2034Error {
  return (
    error instanceof Error &&
    (error as Partial<P2034Error>).code === "P2034"
  );
}

type P2002Error = Error & { code: "P2002" };

function createP2002Error(message: string): P2002Error {
  const error = new Error(message) as P2002Error;
  error.code = "P2002";
  return error;
}

function isP2002Error(error: unknown): error is P2002Error {
  return (
    error instanceof Error &&
    (error as Partial<P2002Error>).code === "P2002"
  );
}

type TreeStateBackup = {
  users: Map<string, InMemoryTreeUser>;
  localBounties: Map<string, InMemoryLocalBounty>;
  trees: Map<string, InMemoryTree>;
  media: Map<string, InMemoryMedia>;
  verifications: Map<string, InMemoryTreeVerification>;
  reports: Map<string, InMemoryTreeReport>;
  participantRewards: Map<string, InMemoryParticipantReward>;
  adminLogs: Map<string, InMemoryAdminLogAction>;
};

function restoreMap<K, V>(target: Map<K, V>, source: Map<K, V>): void {
  target.clear();
  for (const [key, value] of source) {
    target.set(key, value);
  }
}

export function createInMemoryTreeStores(
  seed: InMemoryTreeStoreSeed = {},
): InMemoryTreeStores {
  const users = new Map<string, InMemoryTreeUser>();
  const localBounties = new Map<string, InMemoryLocalBounty>();
  const trees = new Map<string, InMemoryTree>();
  const media = new Map<string, InMemoryMedia>();
  const verifications = new Map<string, InMemoryTreeVerification>();
  const reports = new Map<string, InMemoryTreeReport>();
  const participantRewards = new Map<string, InMemoryParticipantReward>();
  const adminLogs = new Map<string, InMemoryAdminLogAction>();
  const stats = { p2034Injected: 0, p2034Retries: 0 };
  const counters = new Map<string, number>();
  let pendingP2034 = 0;
  let codeSequence = 0;

  for (const user of seed.users ?? []) {
    users.set(user.id, cloneUser(user));
  }
  for (const bounty of seed.localBounties ?? []) {
    localBounties.set(bounty.id, cloneBounty(bounty));
  }
  for (const tree of seed.trees ?? []) {
    trees.set(tree.id, cloneTree(tree));
  }
  for (const item of seed.media ?? []) {
    media.set(item.id, cloneMedia(item));
  }
  for (const verification of seed.verifications ?? []) {
    verifications.set(verification.id, cloneVerification(verification));
  }
  for (const report of seed.reports ?? []) {
    reports.set(report.id, cloneReport(report));
  }
  for (const reward of seed.participantRewards ?? []) {
    participantRewards.set(reward.id, cloneReward(reward));
  }
  for (const log of seed.adminLogs ?? []) {
    adminLogs.set(log.id, cloneAdminLog(log));
  }

  function nextId(prefix: string, exists: (id: string) => boolean): string {
    let value = counters.get(prefix) ?? 0;
    let candidate: string;
    do {
      value += 1;
      candidate = `${prefix}-${value}`;
    } while (exists(candidate));
    counters.set(prefix, value);
    return candidate;
  }

  function nextTreeCode(): string {
    for (;;) {
      codeSequence += 1;
      const hex = codeSequence.toString(16).padStart(12, "0");
      const candidate = `00000000-0000-4000-8000-${hex}`;
      let exists = false;
      for (const tree of trees.values()) {
        if (tree.code === candidate) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        return candidate;
      }
    }
  }

  function backupState(): TreeStateBackup {
    return {
      users: new Map(
        [...users.entries()].map(([id, user]) => [id, cloneUser(user)]),
      ),
      localBounties: new Map(
        [...localBounties.entries()].map(([id, bounty]) => [
          id,
          cloneBounty(bounty),
        ]),
      ),
      trees: new Map(
        [...trees.entries()].map(([id, tree]) => [id, cloneTree(tree)]),
      ),
      media: new Map(
        [...media.entries()].map(([id, item]) => [id, cloneMedia(item)]),
      ),
      verifications: new Map(
        [...verifications.entries()].map(([id, verification]) => [
          id,
          cloneVerification(verification),
        ]),
      ),
      reports: new Map(
        [...reports.entries()].map(([id, report]) => [
          id,
          cloneReport(report),
        ]),
      ),
      participantRewards: new Map(
        [...participantRewards.entries()].map(([id, reward]) => [
          id,
          cloneReward(reward),
        ]),
      ),
      adminLogs: new Map(
        [...adminLogs.entries()].map(([id, log]) => [id, cloneAdminLog(log)]),
      ),
    };
  }

  function restoreState(backup: TreeStateBackup): void {
    restoreMap(users, backup.users);
    restoreMap(localBounties, backup.localBounties);
    restoreMap(trees, backup.trees);
    restoreMap(media, backup.media);
    restoreMap(verifications, backup.verifications);
    restoreMap(reports, backup.reports);
    restoreMap(participantRewards, backup.participantRewards);
    restoreMap(adminLogs, backup.adminLogs);
  }

  function injectP2034IfPending(): void {
    if (pendingP2034 <= 0) {
      return;
    }
    pendingP2034 -= 1;
    stats.p2034Injected += 1;
    throw createP2034Error();
  }

  async function runSerializable<T>(
    fn: () => T,
    shouldCommit: (result: T) => boolean = () => true,
  ): Promise<T> {
    let attempt = 0;
    for (;;) {
      const backup = backupState();
      try {
        injectP2034IfPending();
        const result = fn();
        if (!shouldCommit(result)) {
          restoreState(backup);
        }
        return result;
      } catch (error) {
        restoreState(backup);
        if (isP2034Error(error) && attempt < MAX_SERIALIZABLE_RETRIES) {
          attempt += 1;
          stats.p2034Retries += 1;
          continue;
        }
        throw error;
      }
    }
  }

  function countTreeMedia(treeId: string): number {
    let count = 0;
    for (const item of media.values()) {
      if (item.treeId === treeId) {
        count += 1;
      }
    }
    return count;
  }

  function buildEvidenceSnapshot(tree: InMemoryTree): EvidenceAuthSnapshot {
    return {
      treeId: tree.id,
      planterId: tree.planterId,
      status: tree.status,
      archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
      mediaCount: countTreeMedia(tree.id),
    };
  }

  function findReportByTreeId(treeId: string): InMemoryTreeReport | undefined {
    for (const report of reports.values()) {
      if (report.treeId === treeId) {
        return report;
      }
    }
    return undefined;
  }

  function findReward(
    localBountyId: string,
    userId: string,
  ): InMemoryParticipantReward | undefined {
    for (const reward of participantRewards.values()) {
      if (
        reward.localBountyId === localBountyId &&
        reward.userId === userId
      ) {
        return reward;
      }
    }
    return undefined;
  }

  function treeVerifications(treeId: string): InMemoryTreeVerification[] {
    return [...verifications.values()]
      .filter((verification) => verification.treeId === treeId)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  function treeMediaEvidence(treeId: string): InMemoryMedia[] {
    return [...media.values()]
      .filter((item) => item.treeId === treeId)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  function applyUserPoints(
    adjustments: readonly UserPointAdjustment[],
  ): void {
    for (const adjustment of adjustments) {
      const user = users.get(adjustment.userId);
      if (!user) {
        continue;
      }
      users.set(user.id, {
        ...user,
        points: Math.max(0, user.points + adjustment.ecosystemDelta),
        policingPoints: Math.max(
          0,
          user.policingPoints + adjustment.policingDelta,
        ),
      });
    }
  }

  function applyVerifierRewards(
    rewards: readonly VerifierClaimUpdate[],
    now: Date,
  ): void {
    for (const reward of rewards) {
      const verification = verifications.get(reward.verificationId);
      if (!verification || verification.verifierId !== reward.verifierId) {
        continue;
      }
      verifications.set(verification.id, {
        ...verification,
        rewardClaimed: reward.rewardClaimed,
        updatedAt: cloneDate(now),
      });
    }
  }

  function applyBountyRewards(
    adjustments: readonly BountyRewardAdjustment[],
    now: Date,
  ): void {
    for (const adjustment of adjustments) {
      const existing = findReward(
        adjustment.localBountyId,
        adjustment.userId,
      );

      if (adjustment.delta > 0) {
        if (existing) {
          if (existing.isClaimed) {
            continue;
          }
          participantRewards.set(existing.id, {
            ...existing,
            [adjustment.field]: Math.max(
              0,
              existing[adjustment.field] + adjustment.delta,
            ),
            updatedAt: cloneDate(now),
          });
        } else if (adjustment.createIfMissing) {
          const id = nextId("reward", (candidate) =>
            participantRewards.has(candidate),
          );
          participantRewards.set(id, {
            id,
            localBountyId: adjustment.localBountyId,
            userId: adjustment.userId,
            treesPlanted:
              adjustment.field === "treesPlanted" ? adjustment.delta : 0,
            treesVerified:
              adjustment.field === "treesVerified" ? adjustment.delta : 0,
            isClaimed: false,
            createdAt: cloneDate(now),
            updatedAt: cloneDate(now),
          });
        }
        continue;
      }

      if (adjustment.delta < 0) {
        if (!existing || existing.isClaimed) {
          continue;
        }
        participantRewards.set(existing.id, {
          ...existing,
          [adjustment.field]: Math.max(
            0,
            existing[adjustment.field] + adjustment.delta,
          ),
          updatedAt: cloneDate(now),
        });
      }
    }
  }

  function applyReportResolutionPlan(
    plan: ReportResolutionPlan,
    tree: InMemoryTree,
    now: Date,
  ): void {
    const hasTreePatch =
      plan.treePatch.isAuthentic !== undefined ||
      plan.treePatch.archivedAt !== undefined ||
      plan.treePatch.rewardClaimed !== undefined;

    if (hasTreePatch) {
      const updated: InMemoryTree = {
        ...tree,
        updatedAt: cloneDate(now),
      };
      if (plan.treePatch.isAuthentic !== undefined) {
        updated.isAuthentic = plan.treePatch.isAuthentic;
      }
      if (plan.treePatch.archivedAt !== undefined) {
        updated.archivedAt =
          plan.treePatch.archivedAt === null
            ? null
            : cloneDate(plan.treePatch.archivedAt);
      }
      if (plan.treePatch.rewardClaimed !== undefined) {
        updated.rewardClaimed = plan.treePatch.rewardClaimed;
      }
      trees.set(updated.id, updated);
    }

    applyUserPoints(plan.userPoints);
    applyVerifierRewards(plan.verifierRewards, now);
    applyBountyRewards(plan.bountyRewards, now);

    const logId = nextId("admin-log", (candidate) => adminLogs.has(candidate));
    adminLogs.set(logId, {
      id: logId,
      action: plan.adminLog.action,
      reason: plan.adminLog.reason,
      admin: plan.adminLog.admin,
      createdAt: cloneDate(now),
      updatedAt: cloneDate(now),
    });
  }

  async function createTree(
    input: {
      callerId: string;
      latitude: number;
      longitude: number;
      localBountyId?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>> {
    return runSerializable<TreeResult<{ treeId: string }>>(
      () => {
        const user = users.get(input.callerId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (user.points < treeLogicConfig.minPlanterPoints) {
          return failure("insufficient_points", 400, "Insufficient points");
        }

        const bountyId =
          input.localBountyId && input.localBountyId.length > 0
            ? input.localBountyId
            : undefined;
        if (bountyId !== undefined) {
          const bounty = localBounties.get(bountyId);
          if (!bounty || bounty.paymentId === null) {
            return failure(
              "bounty_not_eligible",
              400,
              "Local bounty is not eligible for this location",
            );
          }
          if (
            bounty.startDate.getTime() > now.getTime() ||
            bounty.endDate.getTime() < now.getTime()
          ) {
            return failure(
              "bounty_not_eligible",
              400,
              "Local bounty is not eligible for this location",
            );
          }
          const geometry = isWithinEvent({
            eventLat: bounty.centerLatitude,
            eventLng: bounty.centerLongitude,
            eventRadius: bounty.radius,
            userLat: input.latitude,
            userLng: input.longitude,
          });
          if (!geometry.withinEvent) {
            return failure(
              "bounty_not_eligible",
              400,
              "Local bounty is not eligible for this location",
            );
          }
        }

        users.set(user.id, {
          ...user,
          points: user.points - treeLogicConfig.minPlanterPoints,
        });

        const treeId = nextId("tree", (candidate) => trees.has(candidate));
        const timestamp = cloneDate(now);
        trees.set(treeId, {
          id: treeId,
          planterId: user.id,
          code: nextTreeCode(),
          latitude: input.latitude,
          longitude: input.longitude,
          status: "PLANTED",
          additionalInfo: null,
          isAuthentic: false,
          rewardClaimed: false,
          dateVerified: null,
          localBountyId: bountyId ?? null,
          createdAt: cloneDate(timestamp),
          updatedAt: cloneDate(timestamp),
          archivedAt: null,
        });
        return { ok: true, treeId };
      },
      (result) => result.ok,
    );
  }

  async function editTreeInfo(
    input: {
      callerId: string;
      treeId: string;
      additionalInfo?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; updatedAt: Date }>> {
    return runSerializable<TreeResult<{ treeId: string; updatedAt: Date }>>(
      () => {
        const tree = trees.get(input.treeId);
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }
        if (tree.planterId !== input.callerId) {
          return failure(
            "forbidden",
            403,
            "You can only edit trees you planted",
          );
        }
        if (tree.archivedAt !== null || !isEditableStatus(tree.status)) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }

        const updatedAt = cloneDate(now);
        trees.set(tree.id, {
          ...tree,
          additionalInfo:
            input.additionalInfo === undefined
              ? tree.additionalInfo
              : input.additionalInfo,
          updatedAt: cloneDate(updatedAt),
        });
        return { ok: true, treeId: tree.id, updatedAt };
      },
      (result) => result.ok,
    );
  }

  async function getEvidenceAuthSnapshot(
    treeId: string,
  ): Promise<EvidenceAuthSnapshot | null> {
    const tree = trees.get(treeId);
    return tree ? buildEvidenceSnapshot(tree) : null;
  }

  async function addEvidence(
    input: {
      callerId: string;
      treeId: string;
      url: string;
      type: MediaType;
      handle?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; evidenceId: string }>> {
    try {
      return await runSerializable<
        TreeResult<{ treeId: string; evidenceId: string }>
      >(
        () => {
          const tree = trees.get(input.treeId);
          if (!tree) {
            return failure("not_found", 404, "Tree not found");
          }
          const authorization = getTreeEvidenceAuthorization(
            buildEvidenceSnapshot(tree),
            input.callerId,
          );
          if (!authorization.ok) {
            return authorization;
          }

          for (const item of media.values()) {
            if (item.url === input.url) {
              throw createP2002Error(
                "Unique constraint failed on the fields: (`url`)",
              );
            }
          }

          const evidenceId = nextId("media", (candidate) =>
            media.has(candidate),
          );
          media.set(evidenceId, {
            id: evidenceId,
            url: input.url,
            type: input.type,
            handle: input.handle ?? null,
            treeId: tree.id,
            treeVerificationId: null,
          });
          trees.set(tree.id, {
            ...tree,
            status: "LISTED",
            updatedAt: cloneDate(now),
          });

          return { ok: true, treeId: tree.id, evidenceId };
        },
        (result) => result.ok,
      );
    } catch (error) {
      if (isP2002Error(error)) {
        return failure(
          "duplicate_evidence",
          409,
          "Media with this URL already exists",
        );
      }
      throw error;
    }
  }

  async function deleteEvidence(
    input: { callerId: string; evidenceId: string },
    now: Date,
  ): Promise<
    TreeResult<{
      evidenceId: string;
      url: string;
      type: MediaType;
      handle: string | null;
    }>
  > {
    return runSerializable<
      TreeResult<{
        evidenceId: string;
        url: string;
        type: MediaType;
        handle: string | null;
      }>
    >(
      () => {
        const item = media.get(input.evidenceId);
        if (!item || item.treeId === null) {
          return failure("not_found", 404, "Evidence not found");
        }
        const tree = trees.get(item.treeId);
        if (!tree) {
          return failure("not_found", 404, "Evidence not found");
        }
        if (tree.planterId !== input.callerId) {
          return failure(
            "forbidden",
            403,
            "You can only manage evidence for trees you planted",
          );
        }
        if (tree.archivedAt !== null || !isEditableStatus(tree.status)) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }

        media.delete(item.id);
        if (countTreeMedia(tree.id) === 0 && tree.status === "LISTED") {
          trees.set(tree.id, {
            ...tree,
            status: "PLANTED",
            updatedAt: cloneDate(now),
          });
        }

        return {
          ok: true,
          evidenceId: item.id,
          url: item.url,
          type: item.type,
          handle: item.handle,
        };
      },
      (result) => result.ok,
    );
  }

  async function submitVerification(
    input: {
      callerId: string;
      treeId: string;
      code: string;
      isAuthentic: boolean;
      additionalInfo?: string;
      type?: MediaType;
      url?: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      verificationId: string;
      treeId: string;
      treeStatus: "VERIFYING" | "VERIFIED";
    }>
  > {
    try {
      return await runSerializable<
        TreeResult<{
          verificationId: string;
          treeId: string;
          treeStatus: "VERIFYING" | "VERIFIED";
        }>
      >(
        () => {
          const user = users.get(input.callerId);
          if (!user) {
            return failure("not_found", 404, "User not found");
          }
          const tree = trees.get(input.treeId);
          if (!tree || tree.archivedAt !== null) {
            return failure("not_found", 404, "Tree not found");
          }
          if (!isVerifiableStatus(tree.status)) {
            return failure(
              "verification_closed",
              409,
              "Tree verification is closed",
            );
          }
          if (tree.planterId === input.callerId) {
            return failure(
              "self_verification",
              403,
              "You cannot verify your own tree",
            );
          }
          const alreadyVerified = [...verifications.values()].some(
            (verification) =>
              verification.treeId === tree.id &&
              verification.verifierId === input.callerId,
          );
          if (alreadyVerified) {
            return failure(
              "already_verified",
              409,
              "You have already verified this tree",
            );
          }
          if (!matchesTreeCode(tree.code, input.code)) {
            return failure("wrong_tree_code", 400, "Wrong Tree Code");
          }
          if (user.points < treeLogicConfig.minVerifierPoints) {
            return failure("insufficient_points", 400, "Insufficient points");
          }

          users.set(user.id, {
            ...user,
            points: user.points - treeLogicConfig.minVerifierPoints,
          });

          const submissions = treeVerifications(tree.id).map(
            (verification) => verification.treeIsAuthentic,
          );
          const completion = checkVerificationComplete(
            submissions,
            input.isAuthentic,
          );
          const treeStatus: "VERIFYING" | "VERIFIED" =
            completion.status === "complete" ? "VERIFIED" : "VERIFYING";
          const updatedTree: InMemoryTree = {
            ...tree,
            status: treeStatus,
            updatedAt: cloneDate(now),
          };
          if (completion.status === "complete") {
            updatedTree.isAuthentic = completion.result;
            updatedTree.dateVerified = cloneDate(now);
          }
          trees.set(tree.id, updatedTree);

          const verificationId = nextId("verification", (candidate) =>
            verifications.has(candidate),
          );
          verifications.set(verificationId, {
            id: verificationId,
            treeId: tree.id,
            verifierId: user.id,
            treeIsAuthentic: input.isAuthentic,
            additionalInfo: input.additionalInfo ?? null,
            rewardClaimed: false,
            createdAt: cloneDate(now),
            updatedAt: cloneDate(now),
          });

          if (input.type && input.url) {
            for (const item of media.values()) {
              if (item.url === input.url) {
                throw createP2002Error(
                  "Unique constraint failed on the fields: (`url`)",
                );
              }
            }
            const mediaId = nextId("media", (candidate) =>
              media.has(candidate),
            );
            media.set(mediaId, {
              id: mediaId,
              url: input.url,
              type: input.type,
              handle: null,
              treeId: null,
              treeVerificationId: verificationId,
            });
          }

          return {
            ok: true,
            verificationId,
            treeId: tree.id,
            treeStatus,
          };
        },
        (result) => result.ok,
      );
    } catch (error) {
      if (isP2002Error(error)) {
        return failure(
          "duplicate_evidence",
          409,
          "Media with this URL already exists",
        );
      }
      throw error;
    }
  }

  async function createReport(
    input: { callerId: string; treeId: string; report: string },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      reporterUsername: string;
      treeIsAuthentic: boolean;
    }>
  > {
    return runSerializable<
      TreeResult<{
        reportId: string;
        reporterUsername: string;
        treeIsAuthentic: boolean;
      }>
    >(
      () => {
        const tree = trees.get(input.treeId);
        const reportRow = tree ? findReportByTreeId(tree.id) : undefined;
        const user = users.get(input.callerId);
        const reportable: (ReportableTree & {
          status?: TreeStatus;
          archivedAt?: Date | null;
        }) | null = tree
          ? {
              isAuthentic: tree.isAuthentic,
              planter: { id: tree.planterId },
              verifications: treeVerifications(tree.id).map(
                (verification) => ({
                  verifierId: verification.verifierId,
                }),
              ),
              report: reportRow ? { id: reportRow.id } : null,
              status: tree.status,
              archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
            }
          : null;
        const reporter: Reporter = user
          ? { id: user.id, policingPoints: user.policingPoints }
          : null;

        const eligibility = evaluateTreeReportEligibility(
          reportable,
          reporter,
        );
        if (!eligibility.ok) {
          return eligibility;
        }
        if (!tree || !user) {
          return failure("not_found", 404, "Tree not found");
        }

        users.set(user.id, {
          ...user,
          policingPoints: Math.max(
            0,
            user.policingPoints - MIN_POLICING_POINTS,
          ),
        });
        const reportId = nextId("report", (candidate) =>
          reports.has(candidate),
        );
        reports.set(reportId, {
          id: reportId,
          treeId: tree.id,
          reporterId: user.id,
          report: input.report,
          status: "PENDING",
          resolver: null,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });

        return {
          ok: true,
          reportId,
          reporterUsername: user.username,
          treeIsAuthentic: tree.isAuthentic,
        };
      },
      (result) => result.ok,
    );
  }

  async function resolveReport(
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
      adminUsername: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      treeId: string;
      resolution: "AGREED" | "DECLINED";
      resolver: string;
      treeWasAuthentic: boolean;
    }>
  > {
    return runSerializable<
      TreeResult<{
        reportId: string;
        treeId: string;
        resolution: "AGREED" | "DECLINED";
        resolver: string;
        treeWasAuthentic: boolean;
      }>
    >(
      () => {
        const report = reports.get(input.reportId);
        if (!report) {
          return failure("not_found", 404, "Report not found");
        }
        if (report.status !== "PENDING") {
          return failure(
            "report_not_pending",
            409,
            "This report has already been resolved",
          );
        }
        const tree = trees.get(report.treeId);
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }

        const treeWasAuthentic = tree.isAuthentic;
        const reporterUser = users.get(report.reporterId);
        const planterUser = users.get(tree.planterId);
        const planterReward =
          tree.localBountyId !== null
            ? findReward(tree.localBountyId, tree.planterId)
            : undefined;
        const snapshot: ReportResolutionSnapshot = {
          report: {
            id: report.id,
            status: report.status,
            reporterId: report.reporterId,
            reporterPolicingPoints: reporterUser?.policingPoints ?? 0,
          },
          tree: {
            id: tree.id,
            isAuthentic: tree.isAuthentic,
            archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
            planterId: tree.planterId,
            planterPoints: planterUser?.points ?? 0,
            localBountyId: tree.localBountyId,
            rewardClaimed: tree.rewardClaimed,
            planterBountyReward: planterReward
              ? {
                  isClaimed: planterReward.isClaimed,
                  treesPlanted: planterReward.treesPlanted,
                }
              : null,
          },
          verifications: treeVerifications(tree.id).map((verification) => {
            const reward =
              tree.localBountyId !== null
                ? findReward(tree.localBountyId, verification.verifierId)
                : undefined;
            return {
              id: verification.id,
              verifierId: verification.verifierId,
              treeIsAuthentic: verification.treeIsAuthentic,
              rewardClaimed: verification.rewardClaimed,
              verifierPoints:
                users.get(verification.verifierId)?.points ?? 0,
              bountyReward: reward
                ? {
                    isClaimed: reward.isClaimed,
                    treesVerified: reward.treesVerified,
                  }
                : null,
            };
          }),
        };

        const plan = planReportResolution(
          snapshot,
          input.resolution,
          input.adminUsername,
          input.notes,
          now,
        );

        reports.set(report.id, {
          ...report,
          status: plan.reportPatch.status,
          resolver: plan.reportPatch.resolver,
          updatedAt: cloneDate(now),
        });
        applyReportResolutionPlan(plan, tree, now);

        return {
          ok: true,
          reportId: report.id,
          treeId: plan.treeId,
          resolution: plan.resolution,
          resolver: plan.reportPatch.resolver,
          treeWasAuthentic,
        };
      },
      (result) => result.ok,
    );
  }

  async function completeVerification(
    treeId: string,
    now: Date,
  ): Promise<VerificationCompletedStoreResult> {
    return runSerializable<VerificationCompletedStoreResult>(
      () => {
        const tree = trees.get(treeId);
        if (!tree) {
          return { outcome: "ignored" };
        }
        const planterReward =
          tree.localBountyId !== null
            ? findReward(tree.localBountyId, tree.planterId)
            : undefined;
        const evidence = treeMediaEvidence(tree.id).map((item) => ({
          url: item.url,
          type: item.type,
        }));
        const snapshot: VerificationMaturitySnapshot = {
          tree: {
            id: tree.id,
            status: tree.status,
            isAuthentic: tree.isAuthentic,
            planterId: tree.planterId,
            localBountyId: tree.localBountyId,
            rewardClaimed: tree.rewardClaimed,
            mediaEvidence: evidence,
            planterBountyReward: planterReward
              ? {
                  isClaimed: planterReward.isClaimed,
                  treesPlanted: planterReward.treesPlanted,
                }
              : null,
          },
          verifications: treeVerifications(tree.id).map((verification) => {
            const reward =
              tree.localBountyId !== null
                ? findReward(tree.localBountyId, verification.verifierId)
                : undefined;
            return {
              id: verification.id,
              verifierId: verification.verifierId,
              treeIsAuthentic: verification.treeIsAuthentic,
              rewardClaimed: verification.rewardClaimed,
              bountyReward: reward
                ? {
                    isClaimed: reward.isClaimed,
                    treesVerified: reward.treesVerified,
                  }
                : null,
            };
          }),
        };

        const plan = planVerificationMaturity(snapshot);
        if (!plan) {
          return { outcome: "ignored" };
        }

        trees.set(tree.id, {
          ...tree,
          status: "MATURED",
          isAuthentic: plan.treeIsAuthentic,
          rewardClaimed: plan.treeRewardClaimed,
          updatedAt: cloneDate(now),
        });
        applyUserPoints(plan.userPoints);
        applyVerifierRewards(plan.verifierRewards, now);
        applyBountyRewards(plan.bountyRewards, now);

        return {
          outcome: "matured",
          treeId: tree.id,
          treeIsAuthentic: plan.treeIsAuthentic,
          mediaEvidence: evidence,
        };
      },
      (result) => result.outcome === "matured",
    );
  }

  async function archiveOutdated(now: Date): Promise<{ archivedCount: number }> {
    return runSerializable<{ archivedCount: number }>(() => {
      const cutoff = subMonths(now, MONTHS_BEFORE_TREES_ARCHIVE);
      let archivedCount = 0;

      for (const tree of [...trees.values()]) {
        if (tree.archivedAt !== null) {
          continue;
        }
        if (tree.updatedAt.getTime() >= cutoff.getTime()) {
          continue;
        }
        const outdatedEditable = isEditableStatus(tree.status);
        const outdatedFakeMatured =
          tree.status === "MATURED" && !tree.isAuthentic;
        if (!outdatedEditable && !outdatedFakeMatured) {
          continue;
        }
        const report = findReportByTreeId(tree.id);
        if (report && report.status === "PENDING") {
          continue;
        }
        trees.set(tree.id, {
          ...tree,
          archivedAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
        archivedCount += 1;
      }

      return { archivedCount };
    });
  }

  async function getPlantedTree(treeId: string): Promise<Readonly<{
    planterUsername: string;
    latitude: number;
    longitude: number;
  }> | null> {
    const tree = trees.get(treeId);
    if (!tree) {
      return null;
    }
    return {
      planterUsername: users.get(tree.planterId)?.username ?? "",
      latitude: tree.latitude,
      longitude: tree.longitude,
    };
  }

  async function getUpdatedTree(treeId: string): Promise<Readonly<{
    planterUsername: string;
    additionalInfo: string | null;
    updatedAt: Date;
  }> | null> {
    const tree = trees.get(treeId);
    if (!tree) {
      return null;
    }
    return {
      planterUsername: users.get(tree.planterId)?.username ?? "",
      additionalInfo: tree.additionalInfo,
      updatedAt: cloneDate(tree.updatedAt),
    };
  }

  async function getEvidence(evidenceId: string): Promise<Readonly<{
    evidenceId: string;
    url: string;
    type: MediaType;
    planterUsername: string | null;
  }> | null> {
    const item = media.get(evidenceId);
    if (!item) {
      return null;
    }

    let treeId: string | null = item.treeId;
    if (treeId === null && item.treeVerificationId !== null) {
      treeId =
        verifications.get(item.treeVerificationId)?.treeId ?? null;
    }
    let planterUsername: string | null = null;
    if (treeId !== null) {
      const tree = trees.get(treeId);
      if (tree) {
        planterUsername = users.get(tree.planterId)?.username ?? null;
      }
    }

    return {
      evidenceId: item.id,
      url: item.url,
      type: item.type,
      planterUsername,
    };
  }

  async function getVerification(verificationId: string): Promise<Readonly<{
    verificationId: string;
    verifierUsername: string;
    additionalInfo: string | null;
    treeIsAuthentic: boolean;
    tree: Readonly<{
      id: string;
      status: TreeStatus;
      isAuthentic: boolean;
    }>;
  }> | null> {
    const verification = verifications.get(verificationId);
    if (!verification) {
      return null;
    }
    const tree = trees.get(verification.treeId);
    if (!tree) {
      return null;
    }
    return {
      verificationId: verification.id,
      verifierUsername:
        users.get(verification.verifierId)?.username ?? "",
      additionalInfo: verification.additionalInfo,
      treeIsAuthentic: verification.treeIsAuthentic,
      tree: {
        id: tree.id,
        status: tree.status,
        isAuthentic: tree.isAuthentic,
      },
    };
  }

  async function getReportContext(treeId: string): Promise<Readonly<{
    reportId: string;
    treeId: string;
    report: string;
    reporterUsername: string;
    treeIsAuthentic: boolean;
  }> | null> {
    const tree = trees.get(treeId);
    if (!tree) {
      return null;
    }
    const report = findReportByTreeId(treeId);
    if (!report) {
      return null;
    }
    return {
      reportId: report.id,
      treeId: tree.id,
      report: report.report,
      reporterUsername:
        users.get(report.reporterId)?.username ?? "",
      treeIsAuthentic: tree.isAuthentic,
    };
  }

  async function getReportResolutionContext(reportId: string): Promise<Readonly<{
    reportId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeId: string;
    treeIsAuthentic: boolean;
    treeArchivedAt: Date | null;
  }> | null> {
    const report = reports.get(reportId);
    if (!report || report.status === "PENDING" || report.resolver === null) {
      return null;
    }
    const tree = trees.get(report.treeId);
    if (!tree) {
      return null;
    }
    const adminLog = [...adminLogs.values()].find(
      (log) => log.action === `REPORT_RESOLUTION_${report.id}`,
    );
    return {
      reportId: report.id,
      resolution: report.status,
      resolver: report.resolver,
      notes: adminLog?.reason ?? "",
      treeId: tree.id,
      treeIsAuthentic: tree.isAuthentic,
      treeArchivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
    };
  }

  async function settleLegacyResolvedReport(
    reportId: string,
    notes: string,
    now: Date,
  ): Promise<Readonly<{
    reportId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeId: string;
    treeWasAuthentic: boolean;
  }> | null> {
    return runSerializable<Readonly<{
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      resolver: string;
      notes: string;
      treeId: string;
      treeWasAuthentic: boolean;
    }> | null>(() => {
      const report = reports.get(reportId);
      if (
        !report ||
        report.status === "PENDING" ||
        report.resolver === null
      ) {
        return null;
      }
      const tree = trees.get(report.treeId);
      if (!tree) {
        return null;
      }
      const existingLog = [...adminLogs.values()].find(
        (log) => log.action === `REPORT_RESOLUTION_${report.id}`,
      );
      if (existingLog) {
        return {
          reportId: report.id,
          resolution: report.status,
          resolver: report.resolver,
          notes: notes || existingLog.reason,
          treeId: tree.id,
          treeWasAuthentic:
            report.status === "AGREED"
              ? !tree.isAuthentic
              : tree.isAuthentic,
        };
      }

      const reporterUser = users.get(report.reporterId);
      const planterUser = users.get(tree.planterId);
      const planterReward =
        tree.localBountyId !== null
          ? findReward(tree.localBountyId, tree.planterId)
          : undefined;
      const snapshot: ReportResolutionSnapshot = {
        report: {
          id: report.id,
          status: report.status,
          reporterId: report.reporterId,
          reporterPolicingPoints: reporterUser?.policingPoints ?? 0,
        },
        tree: {
          id: tree.id,
          isAuthentic: tree.isAuthentic,
          archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
          planterId: tree.planterId,
          planterPoints: planterUser?.points ?? 0,
          localBountyId: tree.localBountyId,
          rewardClaimed: tree.rewardClaimed,
          planterBountyReward: planterReward
            ? {
                isClaimed: planterReward.isClaimed,
                treesPlanted: planterReward.treesPlanted,
              }
            : null,
        },
        verifications: treeVerifications(tree.id).map((verification) => {
          const reward =
            tree.localBountyId !== null
              ? findReward(tree.localBountyId, verification.verifierId)
              : undefined;
          return {
            id: verification.id,
            verifierId: verification.verifierId,
            treeIsAuthentic: verification.treeIsAuthentic,
            rewardClaimed: verification.rewardClaimed,
            verifierPoints:
              users.get(verification.verifierId)?.points ?? 0,
            bountyReward: reward
              ? {
                  isClaimed: reward.isClaimed,
                  treesVerified: reward.treesVerified,
                }
              : null,
          };
        }),
      };
      const plan = planReportResolution(
        snapshot,
        report.status,
        report.resolver,
        notes,
        now,
      );

      applyReportResolutionPlan(plan, tree, now);

      return {
        reportId: report.id,
        resolution: report.status,
        resolver: report.resolver,
        notes,
        treeId: tree.id,
        treeWasAuthentic: tree.isAuthentic,
      };
    });
  }

  const ports: TreeStores = {
    lifecycle: {
      createTree,
      editTreeInfo,
      getEvidenceAuthSnapshot,
      addEvidence,
      deleteEvidence,
      submitVerification,
    },
    policing: {
      createReport,
      resolveReport,
    },
    workers: {
      completeVerification,
      archiveOutdated,
      getPlantedTree,
      getUpdatedTree,
      getEvidence,
      getVerification,
      getReportContext,
      getReportResolutionContext,
      settleLegacyResolvedReport,
    },
  };

  return {
    users,
    localBounties,
    trees,
    media,
    verifications,
    reports,
    participantRewards,
    adminLogs,
    ports,
    stats,
    failNextWithP2034(count = 1) {
      const normalized = Number.isFinite(count) ? Math.floor(count) : 1;
      pendingP2034 += normalized > 0 ? normalized : 1;
    },
    snapshot() {
      return {
        users: [...users.values()]
          .map(cloneUser)
          .sort((a, b) => a.id.localeCompare(b.id)),
        localBounties: [...localBounties.values()]
          .map(cloneBounty)
          .sort((a, b) => a.id.localeCompare(b.id)),
        trees: [...trees.values()]
          .map(cloneTree)
          .sort((a, b) => a.id.localeCompare(b.id)),
        media: [...media.values()]
          .map(cloneMedia)
          .sort((a, b) => a.id.localeCompare(b.id)),
        verifications: [...verifications.values()]
          .map(cloneVerification)
          .sort((a, b) => a.id.localeCompare(b.id)),
        reports: [...reports.values()]
          .map(cloneReport)
          .sort((a, b) => a.id.localeCompare(b.id)),
        participantRewards: [...participantRewards.values()]
          .map(cloneReward)
          .sort((a, b) => a.id.localeCompare(b.id)),
        adminLogs: [...adminLogs.values()]
          .map(cloneAdminLog)
          .sort((a, b) => a.id.localeCompare(b.id)),
      };
    },
  };
}

export type RecordingTreeEvents = TreeEventPort & {
  sent: TreeEvent[];
  attempted: TreeEvent[];
  failNext(error?: unknown): void;
};

export function createRecordingTreeEvents(): RecordingTreeEvents {
  const sent: TreeEvent[] = [];
  const attempted: TreeEvent[] = [];
  const sentIds = new Set<string>();
  const failures: unknown[] = [];

  return {
    sent,
    attempted,
    failNext(error) {
      failures.push(error ?? new Error("Tree event send failed"));
    },
    async send(event) {
      attempted.push(event);
      if (failures.length > 0) {
        throw failures.shift();
      }
      if (sentIds.has(event.id)) {
        return;
      }
      sentIds.add(event.id);
      sent.push(event);
    },
  };
}

export class SimulatedTreeStepCrash extends Error {
  readonly stepId: string;
  readonly kind: "run" | "emit";

  constructor(stepId: string, kind: "run" | "emit") {
    super(`Simulated crash at ${kind} step "${stepId}"`);
    this.name = "SimulatedTreeStepCrash";
    this.stepId = stepId;
    this.kind = kind;
  }
}

export type SimulatedTreeStepPortOptions = {
  failAt?: string | readonly string[] | null;
  failError?: unknown;
  events?: TreeEventPort;
};

export type SimulatedTreeStepPort = TreeStepPort & {
  runCounts: Record<string, number>;
  runAttempts: Record<string, number>;
  emitCounts: Record<string, number>;
  emitted: TreeEvent[];
  lastCrashStep: string | null;
  setFailAt(failAt: string | readonly string[] | null): void;
  resetFailures(): void;
};

export function createSimulatedTreeStepPort(
  options: SimulatedTreeStepPortOptions = {},
): SimulatedTreeStepPort {
  const runMemo = new Map<string, unknown>();
  const emitMemo = new Map<string, true>();
  const runCounts: Record<string, number> = {};
  const runAttempts: Record<string, number> = {};
  const emitCounts: Record<string, number> = {};
  const emitted: TreeEvent[] = [];
  let pendingFailAt = new Set<string>(
    options.failAt == null
      ? []
      : typeof options.failAt === "string"
        ? [options.failAt]
        : options.failAt,
  );
  let lastCrashStep: string | null = null;

  function maybeCrash(stepId: string, kind: "run" | "emit"): void {
    if (!pendingFailAt.has(stepId)) return;
    pendingFailAt.delete(stepId);
    lastCrashStep = stepId;
    throw options.failError ?? new SimulatedTreeStepCrash(stepId, kind);
  }

  return {
    runCounts,
    runAttempts,
    emitCounts,
    emitted,
    get lastCrashStep() {
      return lastCrashStep;
    },
    setFailAt(failAt) {
      pendingFailAt = new Set<string>(
        failAt == null
          ? []
          : typeof failAt === "string"
            ? [failAt]
            : failAt,
      );
    },
    resetFailures() {
      pendingFailAt = new Set<string>();
    },
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      runAttempts[id] = (runAttempts[id] ?? 0) + 1;
      if (runMemo.has(id)) {
        return runMemo.get(id) as T;
      }
      runCounts[id] = (runCounts[id] ?? 0) + 1;
      const result = await fn();
      runMemo.set(id, result);
      maybeCrash(id, "run");
      return result;
    },
    async emit(stepId, event) {
      if (emitMemo.has(stepId)) {
        return;
      }
      if (options.events) {
        await options.events.send(event);
      }
      emitted.push(event);
      emitMemo.set(stepId, true);
      emitCounts[stepId] = (emitCounts[stepId] ?? 0) + 1;
      maybeCrash(stepId, "emit");
    },
  };
}

export type TreeEventErrorRecord = {
  error: unknown;
  eventName: TreeEvent["name"];
};

export type TestTreeHarnessOverrides = {
  seed?: InMemoryTreeStoreSeed;
  stores?: InMemoryTreeStores;
  events?: RecordingTreeEvents;
  config?: Partial<TreeConfig>;
  media?: TreeDeps["media"];
  now?: Date;
  revalidateApp?: () => void | Promise<void>;
  onEventError?: TreeDeps["onEventError"];
};

export function createTestTreeHarness(
  overrides: TestTreeHarnessOverrides = {},
) {
  let currentNow = new Date(
    (overrides.now ?? new Date("2026-12-21T12:00:00.000Z")).getTime(),
  );
  const now = () => new Date(currentNow.getTime());
  const setNow = (date: Date) => {
    currentNow = new Date(date.getTime());
  };

  const config: TreeConfig = {
    ...DEFAULT_TEST_TREE_CONFIG,
    ...overrides.config,
  };
  const stores = overrides.stores ?? createInMemoryTreeStores(overrides.seed);
  const events = overrides.events ?? createRecordingTreeEvents();
  const revalidatedPaths: string[] = [];
  const eventErrors: TreeEventErrorRecord[] = [];
  const customRevalidate = overrides.revalidateApp;
  const customOnEventError = overrides.onEventError;

  const revalidateApp = async () => {
    revalidatedPaths.push("/app");
    await customRevalidate?.();
  };
  const onEventError = (
    error: unknown,
    eventName: TreeEvent["name"],
  ) => {
    eventErrors.push({ error, eventName });
    customOnEventError?.(error, eventName);
  };

  const media =
    overrides.media ??
    createTestMediaHarness({ config: { cloudinaryCloudName: "demo" } })
      .storage;

  const deps: TreeDeps = {
    stores: stores.ports,
    events,
    config,
    media,
    now,
    revalidateApp,
    onEventError,
  };

  const lifecycle = createTreeLifecycle(deps);
  const policing = createTreePolicing(deps);
  const workers = createTreeWorkers(deps);

  return {
    lifecycle,
    policing,
    workers,
    stores,
    events,
    config,
    now,
    setNow,
    revalidatedPaths,
    eventErrors,
    deps,
  };
}

export type TestTreeHarness = ReturnType<typeof createTestTreeHarness>;
