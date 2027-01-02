"use server";

import { revalidatePath } from "next/cache";
import { endOfDay, startOfDay } from "date-fns";

import {
  localBountyLogicConfig,
  survivalEscrowConfig,
} from "@/config/rules";
import { Prisma } from "@/generated/prisma/client";
import { requireCaller } from "@/lib/auth";
import { validateBountyTerritoryAgainstGrove } from "@/lib/groves/bounty-territory";
import prisma from "@/lib/prisma";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";
import {
  CreateBountyInput,
  createBountySchema,
  resolveLocalBountyMode,
} from "@/lib/validations/local-bounty/create";
import { resolveBountyGeometry } from "@/lib/validations/local-bounty/geometry";

const DAY_MS = 24 * 60 * 60 * 1000;

const TRUST_GATE_MESSAGE =
  "A Trust Score of at least 40 is required to create a Local Bounty.";

function isPrismaNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "P2025"
  );
}

export async function createBounty(params: CreateBountyInput) {
  const validatedFields = createBountySchema.safeParse(params);

  if (!validatedFields.success) {
    const firstIssue = validatedFields.error.issues[0];
    return {
      error: firstIssue?.message || "Invalid params!",
      success: false,
    };
  }

  const {
    accessToken,
    mode: requestedMode,
    selectedH3Cells,
    boundaryGeoJson,
    groveId,
    ...rest
  } = validatedFields.data;

  if (endOfDay(rest.endDate).getTime() <= Date.now()) {
    return { success: false as const, error: "End date must be in the future" };
  }

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }
  const { caller } = auth;

  const geometryResult = resolveBountyGeometry({
    centerLatitude: rest.centerLatitude,
    centerLongitude: rest.centerLongitude,
    radius: rest.radius,
    selectedH3Cells: selectedH3Cells ?? null,
    boundaryGeoJson: boundaryGeoJson ?? null,
  });
  if (!geometryResult.ok) {
    return { success: false as const, error: geometryResult.error };
  }
  const geometry = geometryResult.geometry;

  if (caller.points < localBountyLogicConfig.minCreatorPoints) {
    return { success: false, error: "Insufficient points" };
  }

  const mode = resolveLocalBountyMode(rest.totalBounty, requestedMode);
  const quickCapMessage = `You can create only ${localBountyLogicConfig.maxActiveQuickPlantingPer30d} Quick Planting Local Bounty every ${localBountyLogicConfig.quickPlantingWindowDays} days. Use Survival Escrow for larger pools.`;

  try {
    const outcome = await withSerializableRetry(() =>
      prisma.$transaction(
        async (tx) => {
          const now = new Date();
          const user = await tx.user.findUnique({
            where: { id: caller.id },
            select: {
              points: true,
              trustScore: true,
              trustTier: true,
            },
          });

          if (!user) {
            return { success: false as const, error: "Insufficient points" };
          }

          if (
            user.trustScore < localBountyLogicConfig.minCreatorTrustScore ||
            user.trustTier === "RESTRICTED"
          ) {
            return { success: false as const, error: TRUST_GATE_MESSAGE };
          }

          if (user.points < localBountyLogicConfig.minCreatorPoints) {
            return { success: false as const, error: "Insufficient points" };
          }

          let resolvedGroveId: string | null = null;
          if (groveId) {
            const grove = await tx.grove.findUnique({
              where: { id: groveId },
              select: { id: true, sponsorUserId: true, h3Coverage: true },
            });
            if (!grove) {
              return { success: false as const, error: "Grove not found" };
            }
            if (
              grove.sponsorUserId !== caller.id &&
              caller.isAdmin !== true
            ) {
              return {
                success: false as const,
                error: "You can only link Local Bounties to Groves you sponsor.",
              };
            }

            const hasSelectedHexes =
              Array.isArray(selectedH3Cells) && selectedH3Cells.length > 0;
            const hasPolygonBoundary =
              boundaryGeoJson !== undefined && boundaryGeoJson !== null;
            const territoryValidation = validateBountyTerritoryAgainstGrove({
              groveH3Coverage: Array.isArray(grove.h3Coverage)
                ? grove.h3Coverage
                : [],
              territory:
                hasSelectedHexes || hasPolygonBoundary
                  ? {
                      type: "h3",
                      selectedH3Cells: hasSelectedHexes
                        ? selectedH3Cells
                        : geometry.h3Coverage,
                    }
                  : {
                      type: "circle",
                      centerLatitude: geometry.centerLatitude,
                      centerLongitude: geometry.centerLongitude,
                      radius: geometry.radius,
                      coverageCells: geometry.h3Coverage,
                    },
            });
            if (!territoryValidation.ok) {
              return {
                success: false as const,
                error: territoryValidation.error,
              };
            }

            resolvedGroveId = grove.id;
          }

          if (mode === "QUICK_PLANTING") {
            const cutoff = new Date(
              now.getTime() -
                localBountyLogicConfig.quickPlantingWindowDays * DAY_MS,
            );
            const existingQuickBounties = await tx.localBounty.count({
              where: {
                creatorId: caller.id,
                mode: "QUICK_PLANTING",
                OR: [
                  {
                    endDate: { gt: now },
                    paymentId: { not: null },
                  },
                  {
                    createdAt: { gte: cutoff },
                  },
                ],
              },
            });
            if (
              existingQuickBounties >=
              localBountyLogicConfig.maxActiveQuickPlantingPer30d
            ) {
              return { success: false as const, error: quickCapMessage };
            }
          }

          const localbountyCreator = await tx.user.update({
            where: {
              id: caller.id,
              points: { gte: localBountyLogicConfig.minCreatorPoints },
              trustScore: {
                gte: localBountyLogicConfig.minCreatorTrustScore,
              },
              trustTier: { not: "RESTRICTED" },
            },
            data: {
              points: { decrement: localBountyLogicConfig.minCreatorPoints },
              createdBounties: {
                create: {
                  ...rest,
                  groveId: resolvedGroveId,
                  mode,
                  centerLatitude: geometry.centerLatitude,
                  centerLongitude: geometry.centerLongitude,
                  radius: geometry.radius,
                  boundaryGeoJson:
                    geometry.boundaryGeoJson === null
                      ? Prisma.DbNull
                      : (geometry.boundaryGeoJson as Prisma.InputJsonValue),
                  h3Coverage: geometry.h3Coverage,
                  h3Resolution: geometry.h3Resolution,
                  startDate: startOfDay(rest.startDate),
                  endDate: endOfDay(rest.endDate),
                  sweepEmptyTranchesToGlobal:
                    rest.sweepEmptyTranchesToGlobal ?? false,
                  taxRateApplied: localBountyLogicConfig.tax,
                  maxRolloverCycles: survivalEscrowConfig.maxRolloverCycles,
                },
              },
            },
            select: {
              createdBounties: {
                orderBy: { createdAt: "desc" },
                select: { id: true },
                take: 1,
              },
            },
          });

          const createdLocalBounty = localbountyCreator.createdBounties[0];
          if (!createdLocalBounty) {
            return {
              success: false as const,
              error: "Failed to create local bounty",
            };
          }

          return {
            success: true as const,
            localBountyId: createdLocalBounty.id,
          };
        },
        { isolationLevel: "Serializable" },
      ),
    );

    if (!outcome.success) {
      return outcome;
    }

    revalidatePath("/app");
    revalidatePath("/app/local-bounty");
    revalidatePath("/app/local-bounty/active");
    revalidatePath(`/app/local-bounty/creator/${caller.id}`);
    return {
      success: true,
      localBountyId: outcome.localBountyId,
    };
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      const current = await prisma.user.findUnique({
        where: { id: caller.id },
        select: { points: true, trustScore: true, trustTier: true },
      });
      if (!current) {
        return {
          success: false,
          error: "Account is not eligible to create a Local Bounty.",
        };
      }
      if (
        current.trustScore < localBountyLogicConfig.minCreatorTrustScore ||
        current.trustTier === "RESTRICTED"
      ) {
        return { success: false, error: TRUST_GATE_MESSAGE };
      }
      if (current.points < localBountyLogicConfig.minCreatorPoints) {
        return { success: false, error: "Insufficient points" };
      }
      return {
        success: false,
        error: "Account is not eligible to create a Local Bounty.",
      };
    }
    console.error("Failed to create local bounty:", error);
    return { success: false, error: "Failed to create local bounty" };
  }
}
