import { PageHeader } from "@/components/app/operate-primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { epochEconomyConfig, epochShareWeights } from "@/config/rules";
import UserReferrals from "./_components/user-referrals";
import ReferralLeaderboard from "./_components/referral-leaderboard";

export const revalidate = 18000;

const referralDescription = `Zero-Sybil referrals: 0 shares on signup, +${epochShareWeights.referralActivate} REFERRAL Epoch Shares on a referral's first authentic PLANTING, and +${epochShareWeights.referral90d} more on their first authentic SURVIVAL_90D, settled via ${epochEconomyConfig.epochDurationDays}-day Reward Epochs.`;

export default function ReferralsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Referrals" description={referralDescription} />
      <Tabs defaultValue="user-referrals" className="space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-sm border border-border bg-card p-1 sm:inline-grid sm:w-auto">
          <TabsTrigger
            value="user-referrals"
            className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
          >
            Your Referrals
          </TabsTrigger>
          <TabsTrigger
            value="leaderboard"
            className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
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
