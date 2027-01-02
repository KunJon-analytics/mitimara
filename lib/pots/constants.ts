import type { Prisma } from "@/generated/prisma/client";

export const TREE_REWARD_POT_NAME = "Planter / Verifier Rewards Pot";

export const treeRewardPot: Prisma.PotCreateInput = {
  isPublic: true,
  name: TREE_REWARD_POT_NAME,
  revenueFraction: 70 / 100,
  isOpen: true,
};

export const referralRewardPot: Prisma.PotCreateInput = {
  isPublic: true,
  name: "Referral Rewards Pot",
  revenueFraction: 5 / 100,
  isOpen: true,
};

export const policingRewardPot: Prisma.PotCreateInput = {
  isPublic: true,
  name: "Community Policing Rewards Pot",
  revenueFraction: 5 / 100,
  isOpen: true,
};

export const teamRewardPot: Prisma.PotCreateInput = {
  isPublic: true,
  name: "Platform Development Pot",
  revenueFraction: 20 / 100,
  isOpen: true,
};

export const pots = [
  teamRewardPot,
  treeRewardPot,
  referralRewardPot,
  policingRewardPot,
];
