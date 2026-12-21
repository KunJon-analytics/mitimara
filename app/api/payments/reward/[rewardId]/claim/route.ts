import { NextResponse } from "next/server";

import { siteConfig } from "@/config/site";
import { inngest } from "@/inngest/client";
import { withCaller } from "@/lib/auth";
import { getUserRewards } from "@/lib/local-bounty/utils";
import prisma from "@/lib/prisma";

export const maxDuration = 60;

export const POST = withCaller<{ params: Promise<{ rewardId: string }> }>(
  async (_request, caller, { params }) => {
    const id = (await params).rewardId;

    try {
      const reward = await prisma.participantReward.findUnique({
        where: {
          id,
          isClaimed: false,
          localBounty: { endDate: { lt: new Date() } },
          userId: caller.id,
        },
        select: {
          treesPlanted: true,
          user: { select: { uid: true } },
          treesVerified: true,
          localBounty: {
            select: {
              bountyClaimed: true,
              endDate: true,
              totalBounty: true,
              participantRewards: {
                select: { treesVerified: true, treesPlanted: true },
                where: { isClaimed: false },
              },
            },
          },
        },
      });

      // return error if no reward
      if (!reward) {
        console.error("CLAIM_REWARDS", "Invalid request params");
        return NextResponse.json(
          { error: "Invalid request", success: false },
          { status: 404 },
        );
      }

      await prisma.participantReward.update({
        where: { id },
        data: { isClaimed: true },
      });

      const { localBounty, treesPlanted, treesVerified } = reward;

      const amount = getUserRewards({
        bountyClaimed: localBounty.bountyClaimed,
        bountyRewards: localBounty.participantRewards,
        endDate: localBounty.endDate,
        totalBounty: localBounty.totalBounty,
        userTreesPlanted: treesPlanted,
        userTreesVerified: treesVerified,
      });

      await inngest.send({
        name: "payments/app-to-user",
        data: {
          amount,
          memo: `Reward Payment for ${siteConfig.name} Bounty Hunt Contest`,
          purpose: id,
          type: "CLAIM_REWARD",
          uid: reward.user.uid,
        },
      });

      return NextResponse.json({ success: true }, { status: 200 });
    } catch (error) {
      console.error("CLAIM_REWARDS", error);
      return NextResponse.json(
        { error: "Internal Server Error", success: false },
        { status: 500 },
      );
    }
  },
);
