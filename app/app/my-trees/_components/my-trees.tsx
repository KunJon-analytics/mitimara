"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { ArrowRight, MapPin, ShieldAlert, TreePine } from "lucide-react";

import {
  AuthGateCard,
  EmptyState,
  ErrorStateCard,
  StatusBadge,
} from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import useMyTrees from "@/hooks/queries/use-my-trees";
import {
  getTreeStageMeta,
  getVerificationBadgeTone,
} from "@/lib/app/status-mappers";
import type { UnverifiedTreeSummary } from "@/lib/queries/types";

function MyTreesSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading My Trees"
      className="space-y-4"
    >
      <Skeleton className="h-10 w-full max-w-xs rounded-sm" />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="space-y-4 rounded-sm border border-border bg-card p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-28 rounded-sm" />
              <Skeleton className="h-6 w-24 rounded-sm" />
            </div>
            <Skeleton className="h-4 w-36 rounded-sm" />
            <Skeleton className="h-4 w-44 rounded-sm" />
            <Skeleton className="h-10 w-full rounded-sm" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PlantTreeCta() {
  return (
    <Button asChild className="min-h-11 w-full sm:w-auto">
      <Link href="/app/plant-tree">
        <TreePine className="h-4 w-4" aria-hidden="true" />
        Plant a Tree
      </Link>
    </Button>
  );
}

function TreeGrid({
  trees,
  empty,
}: {
  trees: UnverifiedTreeSummary[];
  empty: ReactNode;
}) {
  if (trees.length === 0) {
    return <>{empty}</>;
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {trees.map((tree) => {
        const failedBadge =
          tree.failedMilestoneStage === "SURVIVAL_365D"
            ? "1-Year Failed"
            : tree.failedMilestoneStage === "SURVIVAL_90D"
              ? "90-Day Failed"
              : null;
        const stageMeta = getTreeStageMeta(
          tree.status,
          tree.status === "MATURED" ? tree.isAuthentic : undefined,
        );
        const badgeLabel = failedBadge ?? stageMeta.label;
        const badgeTone = failedBadge
          ? getVerificationBadgeTone(failedBadge)
          : stageMeta.tone;

        return (
          <Card key={tree.id} className="flex h-full flex-col">
            <CardHeader className="space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
                  Tree #{tree.id.slice(-6)}
                </CardTitle>
                <StatusBadge tone={badgeTone}>{badgeLabel}</StatusBadge>
              </div>
              <CardDescription className="text-xs">
                Planted{" "}
                {formatDistanceToNow(new Date(tree.createdAt), {
                  addSuffix: true,
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex-1">
              <div className="flex items-start gap-2 text-sm">
                <MapPin
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {tree.latitude.toFixed(6)}, {tree.longitude.toFixed(6)}
                </span>
              </div>
            </CardContent>
            <CardFooter className="mt-auto pt-0">
              <Button asChild className="min-h-11 w-full">
                <Link href={`/app/tree/${tree.id}`}>
                  View Tree Details
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </CardFooter>
          </Card>
        );
      })}
    </div>
  );
}

const MyTrees = () => {
  const { session, isPending: isSessionPending } = useCurrentSession();
  const { data: trees, isLoading, error, refetch } = useMyTrees();

  if (isSessionPending) {
    return <MyTreesSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to view My Trees"
        description="Sign in with Pi Browser to track the Trees you planted, add Tree Evidence, and contest verdicts."
        redirect="/app/my-trees"
      />
    );
  }

  if (isLoading) {
    return <MyTreesSkeleton />;
  }

  if (error) {
    return (
      <ErrorStateCard
        title="Unable to load your Trees"
        description="We could not load the Trees you planted. Check your connection and try again."
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  const allTrees = trees ?? [];
  const needsActionTrees = allTrees.filter(
    (tree) => tree.status !== "MATURED",
  );
  const markedFakeTrees = allTrees.filter(
    (tree) => tree.status === "MATURED",
  );

  return (
    <Tabs defaultValue="needs-action" className="space-y-4">
      <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-sm border border-border bg-card p-1 sm:inline-grid sm:w-auto">
        <TabsTrigger
          value="needs-action"
          className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
        >
          <span className="tabular-nums">
            Needs Action ({needsActionTrees.length})
          </span>
        </TabsTrigger>
        <TabsTrigger
          value="marked-fake"
          className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
        >
          <span className="tabular-nums">
            Marked Fake ({markedFakeTrees.length})
          </span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="needs-action" className="mt-0 space-y-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          Add Tree Evidence to list a Tree for Tree Verification, then wait for
          nearby Users to submit Tree Verification toward the Verification
          Quorum.
        </p>
        <TreeGrid
          trees={needsActionTrees}
          empty={
            <EmptyState
              icon={<TreePine />}
              title="No Trees Need Action"
              description="There are no Trees waiting for Tree Evidence or Tree Verification right now. Plant another Tree to grow your grove."
              action={<PlantTreeCta />}
            />
          }
        />
      </TabsContent>

      <TabsContent value="marked-fake" className="mt-0 space-y-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          Trees marked fake after maturing appear here so you can file a Tree
          Report to contest the verdict.
        </p>
        <TreeGrid
          trees={markedFakeTrees}
          empty={
            <EmptyState
              icon={<ShieldAlert />}
              title="No Trees Marked Fake"
              description="None of your matured Trees were marked fake. Plant another Tree to keep growing your grove."
              action={<PlantTreeCta />}
            />
          }
        />
      </TabsContent>
    </Tabs>
  );
};

export default MyTrees;
