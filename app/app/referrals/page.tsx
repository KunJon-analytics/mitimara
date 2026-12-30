import Link from "next/link";

import { PageHeader } from "@/components/app/operate-primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { epochEconomyConfig, epochShareWeights } from "@/config/rules";
import UserReferrals from "./_components/user-referrals";
import ReferralLeaderboard from "./_components/referral-leaderboard";

export const revalidate = 18000;

const referralDescription = `Invite friends to MitiMara. You earn nothing just for a signup. When a friend's first tree is confirmed, you get +${epochShareWeights.referralActivate} referral shares, and +${epochShareWeights.referral90d} more when their tree passes the 90-day check. Shares settle into Pi every ${epochEconomyConfig.epochDurationDays} days.`;

export default function ReferralsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Referrals" description={referralDescription} />
      <p className="-mt-3 text-xs leading-relaxed text-muted-foreground">
        Want the exact referral rules? Read{" "}
        <Link
          href="/docs/points-and-rewards"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Points and rewards
        </Link>
        .
      </p>
      <Tabs defaultValue="user-referrals" className="flex flex-col gap-4">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-lg border border-border bg-card p-1 sm:inline-grid sm:w-auto">
          <TabsTrigger
            value="user-referrals"
            className="min-h-10 rounded-lg px-3 data-[state=active]:shadow-none"
          >
            Your Referrals
          </TabsTrigger>
          <TabsTrigger
            value="leaderboard"
            className="min-h-10 rounded-lg px-3 data-[state=active]:shadow-none"
          >
            Leaderboard
          </TabsTrigger>
        </TabsList>
        <TabsContent value="user-referrals" className="mt-0">
          <UserReferrals />
        </TabsContent>
        <TabsContent value="leaderboard" className="mt-0">
          <ReferralLeaderboard />
        </TabsContent>
      </Tabs>
    </div>
  );
}
