import { notFound } from "next/navigation";
import { Coins, ShieldCheck } from "lucide-react";

import { MetricTile } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getUserForAdmin } from "@/lib/queries";
import { RewardUserForm } from "./reward-user-form";

export async function RewardUserContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = (await params).id;
  const user = await getUserForAdmin(userId);
  if (!user) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MetricTile
          label="Ecosystem Points"
          value={user.points}
          sublabel="Primary participation balance."
          icon={<Coins />}
          accent="primary"
        />
        <MetricTile
          label="Policing Points"
          value={user.policingPoints}
          sublabel="Tree Report reputation balance."
          icon={<ShieldCheck />}
          accent="info"
        />
      </div>

      <Card>
        <CardHeader className="space-y-1.5">
          <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
            Reward or Penalize User
          </CardTitle>
          <CardDescription>
            Modify @{user.username}&apos;s Ecosystem Points or Policing Points
            balance.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RewardUserForm
            userId={userId}
            ecosystemPoints={user.points}
            policingPoints={user.policingPoints}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export function RewardUserSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading User points adjustment"
      className="space-y-6"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-3 rounded-sm border border-border bg-card p-4">
          <Skeleton className="h-4 w-32 rounded-sm" />
          <Skeleton className="h-8 w-20 rounded-sm" />
          <Skeleton className="h-3 w-40 rounded-sm" />
        </div>
        <div className="space-y-3 rounded-sm border border-border bg-card p-4">
          <Skeleton className="h-4 w-32 rounded-sm" />
          <Skeleton className="h-8 w-20 rounded-sm" />
          <Skeleton className="h-3 w-40 rounded-sm" />
        </div>
      </div>

      <div className="space-y-4 rounded-sm border border-border bg-card p-6">
        <Skeleton className="h-6 w-52 rounded-sm" />
        <Skeleton className="h-4 w-72 max-w-full rounded-sm" />
        <Skeleton className="h-24 w-full rounded-sm" />
        <Skeleton className="h-24 w-full rounded-sm" />
        <Skeleton className="h-11 w-44 rounded-sm" />
      </div>
    </div>
  );
}
