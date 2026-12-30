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
    <div className="flex flex-col gap-6">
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
        <CardHeader className="flex flex-col gap-1.5">
          <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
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
      className="flex flex-col gap-6"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col rounded-xl border border-border bg-card p-4 gap-3">
          <Skeleton className="h-4 w-32 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-3 w-40 rounded-md" />
        </div>
        <div className="flex flex-col rounded-xl border border-border bg-card p-4 gap-3">
          <Skeleton className="h-4 w-32 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-3 w-40 rounded-md" />
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card p-6 gap-4">
        <Skeleton className="h-6 w-52 rounded-md" />
        <Skeleton className="h-4 w-72 max-w-full rounded-md" />
        <Skeleton className="h-24 w-full rounded-md" />
        <Skeleton className="h-24 w-full rounded-md" />
        <Skeleton className="h-11 w-44 rounded-md" />
      </div>
    </div>
  );
}
