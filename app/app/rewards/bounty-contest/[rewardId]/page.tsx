import { BountyRewardDetailShell } from "./_components/bounty-reward-detail-shell";

type RewardDetailPageProps = { params: Promise<{ rewardId: string }> };

export default async function RewardDetailPage({
  params,
}: RewardDetailPageProps) {
  const rewardId = (await params).rewardId;

  return <BountyRewardDetailShell rewardId={rewardId} />;
}
