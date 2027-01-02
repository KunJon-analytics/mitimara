import { prisma } from "@/lib/prisma";

import {
  validateHexAdoptionDraft,
  validateTreeAdoptionDraft,
} from "./rules";
import {
  buildHexAdoptionPersistData,
  buildTreeAdoptionPersistData,
  type AdoptionsRepository,
  type HexAdoptionPersistData,
  type TreeAdoptionPersistData,
} from "./store";
import type {
  AdoptionRuleResult,
  PlanterAdoptionRewardItem,
  SurvivalStage,
  TreeAdoptionTarget,
} from "./types";

export type CreateTreeAdoptionDraftInput = Readonly<{
  adopterUserId: string;
  treeId: string;
  amountPi: number;
  dedication?: string | null;
  isAnonymous?: boolean;
}>;

export type CreateHexAdoptionDraftInput = Readonly<{
  adopterUserId: string;
  h3Res8: string;
  amountPi: number;
  dedication?: string | null;
  isAnonymous?: boolean;
}>;

export type CreatedTreeAdoptionDraft = Readonly<{
  adoptionId: string;
  treeId: string;
  amountPi: number;
  potSharePi: number;
  escrowSharePi: number;
  remainingStages: readonly SurvivalStage[];
}>;

export type CreatedHexAdoptionDraft = Readonly<{
  adoptionId: string;
  h3Res8: string;
  amountPi: number;
  potSharePi: number;
}>;

export function createPrismaAdoptionsRepository(
  db: typeof prisma,
): AdoptionsRepository {
  return {
    async findTreeAdoptionTarget(treeId) {
      const tree = await db.tree.findUnique({
        where: { id: treeId },
        select: {
          id: true,
          planterId: true,
          status: true,
          isAuthentic: true,
          archivedAt: true,
          milestones: { select: { stage: true, status: true } },
        },
      });
      if (!tree) {
        return null;
      }
      const target: TreeAdoptionTarget = {
        id: tree.id,
        planterId: tree.planterId,
        status: tree.status,
        isAuthentic: tree.isAuthentic,
        archivedAt: tree.archivedAt,
        milestones: tree.milestones.map((milestone) => ({
          stage: milestone.stage,
          status: milestone.status,
        })),
      };
      return target;
    },

    async insertTreeAdoption(data: TreeAdoptionPersistData) {
      return db.treeAdoption.create({
        data: {
          adopterUserId: data.adopterUserId,
          treeId: data.treeId,
          amountPi: data.amountPi,
          potSharePi: data.potSharePi,
          escrowSharePi: data.escrowSharePi,
          dedication: data.dedication,
          isAnonymous: data.isAnonymous,
          status: "PENDING",
        },
        select: { id: true },
      });
    },

    async insertHexAdoption(data: HexAdoptionPersistData) {
      return db.hexAdoption.create({
        data: {
          adopterUserId: data.adopterUserId,
          h3Res8: data.h3Res8,
          amountPi: data.amountPi,
          dedication: data.dedication,
          isAnonymous: data.isAnonymous,
          status: "PENDING",
          badgeActive: false,
        },
        select: { id: true },
      });
    },

    async listPlanterRewards(planterUserId) {
      const rows = await db.adoptionSurvivalReward.findMany({
        where: { planterUserId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 200,
        select: {
          id: true,
          adoptionId: true,
          treeId: true,
          stage: true,
          amountPi: true,
          status: true,
          unlockedAt: true,
          claimedAt: true,
          sweptAt: true,
          tree: { select: { code: true, speciesName: true } },
        },
      });
      const items: PlanterAdoptionRewardItem[] = [];
      for (const row of rows) {
        if (row.stage !== "SURVIVAL_90D" && row.stage !== "SURVIVAL_365D") {
          continue;
        }
        items.push({
          id: row.id,
          adoptionId: row.adoptionId,
          treeId: row.treeId,
          treeName:
            row.tree.speciesName?.trim() || row.tree.code || row.treeId,
          stage: row.stage,
          amountPi: row.amountPi,
          status: row.status,
          unlockedAt: row.unlockedAt,
          claimedAt: row.claimedAt,
          sweptAt: row.sweptAt,
        });
      }
      return items;
    },
  };
}

const defaultRepository = createPrismaAdoptionsRepository(prisma);

export async function createTreeAdoptionDraft(
  input: CreateTreeAdoptionDraftInput,
  repository: AdoptionsRepository = defaultRepository,
): Promise<AdoptionRuleResult<CreatedTreeAdoptionDraft>> {
  const tree = await repository.findTreeAdoptionTarget(input.treeId);
  const validation = validateTreeAdoptionDraft({
    adopterUserId: input.adopterUserId,
    tree,
    amountPi: input.amountPi,
    dedication: input.dedication,
  });
  if (!validation.ok) {
    return validation;
  }

  const persisted = await repository.insertTreeAdoption(
    buildTreeAdoptionPersistData(validation, input.isAnonymous === true),
  );

  return {
    ok: true,
    adoptionId: persisted.id,
    treeId: validation.treeId,
    amountPi: validation.amountPi,
    potSharePi: validation.split.potSharePi,
    escrowSharePi: validation.split.escrowSharePi,
    remainingStages: validation.remainingStages,
  };
}

export async function createHexAdoptionDraft(
  input: CreateHexAdoptionDraftInput,
  repository: AdoptionsRepository = defaultRepository,
): Promise<AdoptionRuleResult<CreatedHexAdoptionDraft>> {
  const validation = validateHexAdoptionDraft({
    h3Res8: input.h3Res8,
    amountPi: input.amountPi,
    dedication: input.dedication,
  });
  if (!validation.ok) {
    return validation;
  }

  const persisted = await repository.insertHexAdoption({
    ...buildHexAdoptionPersistData(validation, input.isAnonymous === true),
    adopterUserId: input.adopterUserId,
  });

  return {
    ok: true,
    adoptionId: persisted.id,
    h3Res8: validation.h3Res8,
    amountPi: validation.amountPi,
    potSharePi: validation.potSharePi,
  };
}

export async function listPlanterAdoptionRewards(
  planterUserId: string,
  repository: AdoptionsRepository = defaultRepository,
): Promise<PlanterAdoptionRewardItem[]> {
  return repository.listPlanterRewards(planterUserId);
}

export type {
  AdoptionRuleResult,
  PlanterAdoptionRewardItem,
} from "./types";
export {
  computeTreeAdoptionSplit,
  determineRemainingSurvivalStages,
  isTreeAdoptable,
  validateHexAdoptionDraft,
  validateTreeAdoptionDraft,
} from "./rules";
