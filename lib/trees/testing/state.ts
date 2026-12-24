import {
  createPrismaCodeError,
  isP2034Error,
  MAX_SERIALIZABLE_RETRIES,
} from "@/lib/shared/prisma-errors";

import {
  EDITABLE_TREE_STATUSES,
  VERIFIABLE_TREE_STATUSES,
} from "../rules";
import type {
  MediaType,
  TreeConfig,
  TreeFailure,
  TreeFailureCode,
  TreeReportStatus,
  TreeStatus,
  TreeStores,
} from "../types";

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

export function failure(
  code: TreeFailureCode,
  status: TreeFailure["status"],
  message: string,
  retryable?: boolean,
): TreeFailure {
  return retryable === undefined
    ? { ok: false, failure: code, status, message }
    : { ok: false, failure: code, status, message, retryable };
}

export function cloneDate(date: Date): Date {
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

export function isEditableStatus(status: TreeStatus): boolean {
  return (EDITABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

export function isVerifiableStatus(status: TreeStatus): boolean {
  return (VERIFIABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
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

export type InMemoryTreeState = {
  users: Map<string, InMemoryTreeUser>;
  localBounties: Map<string, InMemoryLocalBounty>;
  trees: Map<string, InMemoryTree>;
  media: Map<string, InMemoryMedia>;
  verifications: Map<string, InMemoryTreeVerification>;
  reports: Map<string, InMemoryTreeReport>;
  participantRewards: Map<string, InMemoryParticipantReward>;
  adminLogs: Map<string, InMemoryAdminLogAction>;
  stats: {
    p2034Injected: number;
    p2034Retries: number;
  };
  nextId(prefix: string, exists: (id: string) => boolean): string;
  nextTreeCode(): string;
  runSerializable<T>(
    fn: () => T,
    shouldCommit?: (result: T) => boolean,
  ): Promise<T>;
  failNextWithP2034(count?: number): void;
  snapshot(): InMemoryTreeStoresSnapshot;
};

export function createInMemoryState(
  seed: InMemoryTreeStoreSeed = {},
): InMemoryTreeState {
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
    throw createPrismaCodeError("P2034");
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
  const state: InMemoryTreeState = {
    users,
    localBounties,
    trees,
    media,
    verifications,
    reports,
    participantRewards,
    adminLogs,
    stats,
    nextId,
    nextTreeCode,
    runSerializable,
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
  return state;
}
