import { cache } from "react";

import { env } from "@/env.mjs";
import { prisma } from "@/lib/prisma";

import {
  queryActiveBountyContests,
  queryActiveContest,
  queryBountiesByCreator,
  queryBountyHuntById,
  queryDraftBountiesByCreator,
  queryEligibleBountiesAtLocation,
  queryOpenBountyContests,
} from "./bounties";
import {
  queryActivePublicRewardEpoch,
  queryEpochRewardsSummaryData,
} from "./epochs";
import {
  queryHexPublicAdoptionSummary,
  queryTreePublicAdoptionSummary,
} from "./adoptions";
import {
  queryGroveAccessBySlug,
  queryGroveAuditPackBySlug,
  queryPublicGroveBySlug,
  queryPublicGroves,
  queryPublicGroveSitemapItems,
  querySponsorGroveDashboard,
  queryUserGroves,
  type SponsorCaller,
} from "./groves";
import {
  queryLivingGridCellDetail,
  queryLivingGridCells,
  type LivingGridCellDetailParams,
  type LivingGridCellsQueryParams,
} from "./geo";
import {
  queryNotificationsPage,
  type NotificationsPageQuery,
} from "./notifications";
import {
  queryReferralLeaderboard,
  queryReferrer,
  queryUserProfile,
  queryUserRewardsSummary,
} from "./profile";
import { queryReportDetails, queryUserForAdmin } from "./reports";
import {
  queryCompletedTreeRecommendation,
  queryExchangeDetails,
  queryParticipantRewardDetail,
} from "./rewards";
import {
  queryPublicOpenPots,
  queryReservedEpochClaimsPi,
  querySiteStats,
} from "./stats";
import type { TreeMapQueryParams } from "./types";
import {
  queryNearbyTree,
  queryNearbyVerificationMissions,
  queryPublicTreeSitemapItems,
  queryRecentVerifiedTrees,
  queryTreeById,
  queryTreeCode,
  queryTreeExactLocation,
  queryTreeForReport,
  queryTrees,
  queryTreesAwaitingVerification,
  queryTreesPage,
} from "./trees";

export type * from "./types";
export type {
  HexPublicAdoptionSummary,
  PublicAdoptionGuardian,
  TreePublicAdoptionSummary,
} from "./adoptions";
export type {
  GroveAccess,
  GroveAuditPackQueryResult,
  GroveQueryDb,
  SponsorCaller,
} from "./groves";
export { normalizeGroveSlug, validateGroveSlug } from "@/lib/groves/validation";
export { isMissingTableError } from "./epochs";

export const getTrees = (params?: TreeMapQueryParams) =>
  queryTrees(prisma, params);

export const getTreesPage = (params?: TreeMapQueryParams) =>
  queryTreesPage(prisma, params);

export const findNearbyTree = (
  userId: string,
  latitude: number,
  longitude: number,
) => queryNearbyTree(prisma, userId, latitude, longitude);

export const getNearbyVerificationMissions = (
  userId: string,
  latitude: number,
  longitude: number,
  now?: Date,
) =>
  queryNearbyVerificationMissions(
    prisma,
    userId,
    latitude,
    longitude,
    now,
  );

export const getTree = cache((id: string) => queryTreeById(prisma, id));

export const getTreesAwaitingVerification = (userId: string) =>
  queryTreesAwaitingVerification(prisma, userId);

export const getTreeForReport = (treeId: string) =>
  queryTreeForReport(prisma, treeId);

export const getTreeCode = (treeId: string, planterId: string) =>
  queryTreeCode(prisma, treeId, planterId);

export const getTreeExactLocation = (
  treeId: string,
  callerId: string,
  isAdmin: boolean,
) => queryTreeExactLocation(prisma, treeId, callerId, isAdmin);

export const getRecentVerifiedTrees = (limit?: number) =>
  queryRecentVerifiedTrees(prisma, limit);

export const getPublicTreeSitemapItems = (limit?: number) =>
  queryPublicTreeSitemapItems(prisma, limit);

export const getLivingGridCells = (
  params: LivingGridCellsQueryParams,
) => queryLivingGridCells(prisma, params);

export const getLivingGridCellDetail = (
  params: LivingGridCellDetailParams,
) => queryLivingGridCellDetail(prisma, params);

export const getTreePublicAdoptionSummary = (treeId: string) =>
  queryTreePublicAdoptionSummary(prisma, treeId);

export const getHexPublicAdoptionSummary = (h3Res8: string) =>
  queryHexPublicAdoptionSummary(prisma, h3Res8);

export const getPublicGroves = (limit?: number) =>
  queryPublicGroves(prisma, { limit });

export const getPublicGroveBySlug = cache((slug: string) =>
  queryPublicGroveBySlug(prisma, slug),
);

export const getUserGroves = (userId: string) =>
  queryUserGroves(prisma, userId);

export const getSponsorGroveDashboard = (
  slug: string,
  caller: SponsorCaller,
) => querySponsorGroveDashboard(prisma, slug, caller);

export const getPublicGroveSitemapItems = (limit = 200) =>
  queryPublicGroveSitemapItems(prisma, limit);

export const getGroveAccessBySlug = (slug: string) =>
  queryGroveAccessBySlug(prisma, slug);

export const getGroveAuditPackBySlug = cache(
  (slug: string, isTestnet = false) =>
    queryGroveAuditPackBySlug(prisma, slug, new Date(), { isTestnet }),
);

export const getBountyHuntById = cache((id: string) =>
  queryBountyHuntById(prisma, id),
);

export const getActiveContest = (bountyId: string, now?: Date) =>
  queryActiveContest(prisma, bountyId, now);

export const getActiveBountyContests = (now?: Date) =>
  queryActiveBountyContests(prisma, now);

export const getOpenBountyContests = (now?: Date) =>
  queryOpenBountyContests(prisma, now);

export const getBountiesByCreator = (creatorId: string) =>
  queryBountiesByCreator(prisma, creatorId);

export const getDraftBountiesByCreator = (creatorId: string) =>
  queryDraftBountiesByCreator(prisma, creatorId);

export const getEligibleBountiesAtLocation = (
  userId: string,
  latitude: number,
  longitude: number,
  now?: Date,
) =>
  queryEligibleBountiesAtLocation(
    prisma,
    userId,
    latitude,
    longitude,
    now,
  );

export const getUserProfile = (userId: string) =>
  queryUserProfile(prisma, userId);

export const getNotificationsPage = (
  userId: string,
  input: Omit<NotificationsPageQuery, "userId"> = {},
) =>
  queryNotificationsPage(prisma, {
    ...input,
    userId,
  });

export const getUserRewardsSummary = (userId: string) =>
  queryUserRewardsSummary(prisma, userId);

export const getReferrer = cache((username: string) =>
  queryReferrer(prisma, username),
);

export const getReferralLeaderboard = (limit?: number) =>
  queryReferralLeaderboard(prisma, limit);

export const getPublicOpenPots = cache(() => queryPublicOpenPots(prisma));

export const getReservedEpochClaimsPi = cache(() =>
  queryReservedEpochClaimsPi(prisma),
);

export const getActiveRewardEpoch = cache(() =>
  queryActivePublicRewardEpoch(prisma),
);

export const getEpochRewardsSummaryData = (userId: string) =>
  queryEpochRewardsSummaryData(prisma, userId, env.PI_EXPLORER_LINK);

export const getSiteStats = cache(() => querySiteStats(prisma));

export const getExchangeDetails = (id: string) =>
  queryExchangeDetails(prisma, id, env.PI_EXPLORER_LINK);

export const getParticipantRewardDetail = (rewardId: string) =>
  queryParticipantRewardDetail(prisma, rewardId);

export const getCompletedTreeRecommendation = (id: string) =>
  queryCompletedTreeRecommendation(prisma, id);

export const getReportDetails = (reportId: string) =>
  queryReportDetails(prisma, reportId);

export const getUserForAdmin = (userId: string) =>
  queryUserForAdmin(prisma, userId);
