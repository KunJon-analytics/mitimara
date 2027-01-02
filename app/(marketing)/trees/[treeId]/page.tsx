import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Target,
  TreeDeciduous,
  User,
} from "lucide-react";

import { VerificationTable } from "@/app/app/tree/[treeId]/_component/verification-table";
import {
  TreeGuardiansPanel,
  type TreeGuardianTimelapseStage,
} from "@/components/adoptions/tree-guardians-panel";
import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { StalledQuorumStrip } from "@/components/app/operate-primitives";
import { SupporterBadge } from "@/components/app/supporter-badge";
import VideoPlayer from "@/components/common/video-player";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { DynamicTreeMap } from "@/components/map/dynamic-maps";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { treeLogicConfig } from "@/config/rules";
import { env } from "@/env.mjs";
import {
  getTreeStageMeta,
  isActiveSupporter,
  type StatusTone,
} from "@/lib/app/status-mappers";
import {
  determineRemainingSurvivalStages,
  isTreeAdoptable,
} from "@/lib/adoptions/rules";
import {
  getTree,
  getTreePublicAdoptionSummary,
} from "@/lib/queries";
import type { TreePublicAdoptionSummary } from "@/lib/queries/adoptions";
import type { TreeDetail } from "@/lib/queries/types";
import {
  deriveActiveQuorumDisplay,
  deriveTreeVerificationBadge,
  isPubliclyIndexableTree,
  isPubliclyVisibleTree,
  mergeTreeVerifications,
} from "@/lib/queries/trees";
import { buildTreeDetailJsonLd } from "@/lib/seo/json-ld";
import { buildPublicTreeMetaSummary } from "@/lib/seo/tree-metadata";
import { EvidenceImageLightbox } from "./_components/evidence-image-lightbox";
import { PublicTreeActions } from "./_components/public-tree-actions";
import { ShareTreeButton } from "./_components/share-tree-button";

export const revalidate = 300;

const STATUS_BADGE_VARIANTS: Record<
  StatusTone,
  "success" | "warning" | "destructive" | "info" | "neutral"
> = {
  success: "success",
  warning: "warning",
  destructive: "destructive",
  info: "info",
  neutral: "neutral",
};

const getCachedPublicTree = cache(async (treeId: string) => {
  try {
    return await getTree(treeId);
  } catch (error) {
    console.error("PUBLIC_TREE_LOAD_ERROR", error);
    return null;
  }
});

const TIMELAPSE_STAGE_DEFS = [
  { stage: "PLANTING", label: "Day 0 Planting" },
  { stage: "SURVIVAL_90D", label: "Day 90 Survival" },
  { stage: "SURVIVAL_365D", label: "Day 365 Mature" },
] as const;

const SETTLED_FAILED_MILESTONE_STATUSES = new Set([
  "VERIFIED_FAKE",
  "EXPIRED_DEAD",
]);

function buildTreeTimelapse(tree: TreeDetail): TreeGuardianTimelapseStage[] {
  const milestones = tree.milestones ?? [];
  return TIMELAPSE_STAGE_DEFS.map(({ stage, label }) => {
    const stageMilestones = milestones.filter(
      (milestone) => milestone.stage === stage,
    );
    const verified = stageMilestones.find(
      (milestone) => milestone.status === "VERIFIED_AUTHENTIC",
    );
    if (verified) {
      const imageUrl =
        tree.mediaEvidence.find(
          (evidence) =>
            evidence.type === "IMAGE" &&
            evidence.milestoneId === verified.id,
        )?.url ?? null;
      return {
        stage,
        label,
        status: "verified" as const,
        statusLabel: "Verified",
        verifiedAt: verified.verifiedAt
          ? new Date(verified.verifiedAt).toISOString()
          : null,
        imageUrl,
      };
    }
    const failed = stageMilestones.find(
      (milestone) => milestone.status === "VERIFIED_FAKE",
    );
    if (failed) {
      return {
        stage,
        label,
        status: "failed" as const,
        statusLabel: "Failed check",
        verifiedAt: null,
        imageUrl: null,
      };
    }
    const missed = stageMilestones.find(
      (milestone) => milestone.status === "EXPIRED_DEAD",
    );
    if (missed) {
      return {
        stage,
        label,
        status: "missed" as const,
        statusLabel: "Missed check",
        verifiedAt: null,
        imageUrl: null,
      };
    }
    const inProgress = stageMilestones.find(
      (milestone) => !SETTLED_FAILED_MILESTONE_STATUSES.has(milestone.status),
    );
    if (inProgress) {
      return {
        stage,
        label,
        status: "pending" as const,
        statusLabel: "In progress",
        verifiedAt: null,
        imageUrl: null,
      };
    }
    return {
      stage,
      label,
      status: "upcoming" as const,
      statusLabel: "Upcoming",
      verifiedAt: null,
      imageUrl: null,
    };
  });
}

type PageProps = {
  params: Promise<{ treeId: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { treeId } = await params;
  const tree = await getCachedPublicTree(treeId);

  if (!tree || !isPubliclyVisibleTree(tree)) {
    return {
      ...defaultMetadata,
      title: "Tree Not Found",
      robots: { index: false, follow: false },
    };
  }

  const shortId = tree.id.slice(-6);
  const stageMeta = getTreeStageMeta(
    tree.status,
    tree.status === "MATURED" ? tree.isAuthentic : undefined,
  );
  const verificationBadge = deriveTreeVerificationBadge(
    tree.status,
    tree.milestones ?? [],
    tree.status === "MATURED" ? tree.isAuthentic : undefined,
  );
  const title = `Tree #${shortId} — ${verificationBadge ?? stageMeta.label}`;
  const treeVerifications = mergeTreeVerifications(tree);
  const firstImage = tree.mediaEvidence.find((item) => item.type === "IMAGE")?.url;
  const { description, ogImage } = buildPublicTreeMetaSummary({
    title,
    planterUsername: tree.planter.username,
    verificationCount: treeVerifications.length,
    latitude: tree.latitude,
    longitude: tree.longitude,
    isPublicExactPin: tree.isPublicExactPin,
    zoneCode: tree.zoneCode,
    countryCode: tree.countryCode,
    imageUrl: firstImage,
  });
  const isIndexable = isPubliclyIndexableTree(tree);
  const sharedMetadata: Metadata = {
    ...defaultMetadata,
    title,
    description,
    openGraph: {
      ...ogMetadata,
      title,
      description,
      images: [ogImage],
    },
    twitter: {
      ...twitterMetadata,
      title,
      description,
      images: [ogImage],
    },
  };

  return isIndexable
    ? {
        ...sharedMetadata,
        alternates: {
          canonical: `/trees/${tree.id}`,
        },
      }
    : {
        ...sharedMetadata,
        robots: { index: false, follow: false },
      };
}

export default async function PublicTreeDetailPage({ params }: PageProps) {
  const { treeId } = await params;
  const tree = await getCachedPublicTree(treeId);

  if (!tree || !isPubliclyVisibleTree(tree)) notFound();

  const shortId = tree.id.slice(-6);
  const stageMeta = getTreeStageMeta(
    tree.status,
    tree.status === "MATURED" ? tree.isAuthentic : undefined,
  );
  const verificationBadge = deriveTreeVerificationBadge(
    tree.status,
    tree.milestones ?? [],
    tree.status === "MATURED" ? tree.isAuthentic : undefined,
  );
  const firstImage = tree.mediaEvidence.find((item) => item.type === "IMAGE")?.url;
  const treeVerifications = mergeTreeVerifications(tree);
  const activeQuorum = deriveActiveQuorumDisplay(tree, treeVerifications);
  const isIndexable = isPubliclyIndexableTree(tree);
  const canVerifyStage = tree.status === "LISTED" || tree.status === "VERIFYING";
  const badgeLabel = verificationBadge ?? stageMeta.label;

  let adoptionSummary: TreePublicAdoptionSummary;
  try {
    adoptionSummary = await getTreePublicAdoptionSummary(tree.id);
  } catch (error) {
    console.error("PUBLIC_TREE_ADOPTION_LOAD_ERROR", error);
    adoptionSummary = {
      activeCount: 0,
      totalBackedPi: 0,
      totalSurvivalBonusPi: 0,
      guardians: [],
    };
  }
  const remainingStages = determineRemainingSurvivalStages(
    tree.milestones ?? [],
    tree.status,
  );
  const isAdoptable = isTreeAdoptable({
    id: tree.id,
    planterId: tree.planter.id,
    status: tree.status,
    isAuthentic: tree.isAuthentic,
    archivedAt: null,
    milestones: (tree.milestones ?? []).map((milestone) => ({
      stage: milestone.stage,
      status: milestone.status,
    })),
  });
  const treeName = tree.speciesName?.trim()
    ? `${tree.speciesName.trim()} · Tree #${shortId}`
    : `Tree #${shortId}`;
  const timelapse = buildTreeTimelapse(tree);

  return (
    <div className="flex w-full flex-col">
      {isIndexable ? (
        <JsonLd
          data={buildTreeDetailJsonLd(env.NEXT_PUBLIC_APP_URL, {
            id: tree.id,
            latitude: tree.latitude,
            longitude: tree.longitude,
            createdAt: tree.createdAt,
            planterUsername: tree.planter.username,
            statusLabel: badgeLabel,
            verificationCount: treeVerifications.length,
            imageUrl: firstImage,
            isPublicExactPin: tree.isPublicExactPin,
            zoneCode: tree.zoneCode,
          })}
        />
      ) : null}

      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
          <Breadcrumbs
            items={[
              { label: "Home", href: "/" },
              { label: "Trees Map", href: "/trees" },
              { label: `Tree #${shortId}` },
            ]}
          />

          <div className="mt-6 flex flex-col gap-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex flex-col gap-2">
                <h1 className="font-serif text-[clamp(2.5rem,7vw,4rem)] font-semibold leading-[1.04] tracking-[-0.025em] text-foreground tabular-nums">
                  Tree #{shortId}
                </h1>
                <p className="max-w-[58ch] text-base leading-relaxed text-muted-foreground">
                  {stageMeta.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isAdoptable ? (
                  <Button asChild variant="pi" className="min-h-11">
                    <a href="#tree-guardians">
                      <TreeDeciduous className="size-4" aria-hidden="true" />
                      <span>Adopt this Tree</span>
                    </a>
                  </Button>
                ) : null}
                <PublicTreeActions
                  treeId={tree.id}
                  canVerifyStage={canVerifyStage}
                />
                <ShareTreeButton treeId={tree.id} shortId={shortId} />
              </div>
            </div>

            <StalledQuorumStrip
              currentCount={activeQuorum.currentCount}
              quorumCount={activeQuorum.quorumCount}
              maxCount={activeQuorum.maxCount}
              statusLabel={badgeLabel}
              isAuthentic={
                tree.status === "MATURED" ? tree.isAuthentic : undefined
              }
            />
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="flex flex-col justify-between gap-6 p-6">
              <div className="flex flex-col gap-4">
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  Planting record
                </h2>

                <dl className="flex flex-col divide-y divide-border text-sm">
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="inline-flex items-center gap-2 text-muted-foreground">
                      <User className="size-4" aria-hidden="true" />
                      Planter
                    </dt>
                    <dd className="flex flex-wrap items-center justify-end gap-2 font-medium text-foreground">
                      <span>@{tree.planter.username}</span>
                      {isActiveSupporter(tree.planter.supporterUntil) ? (
                        <SupporterBadge variant="public" compact />
                      ) : null}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="inline-flex items-center gap-2 text-muted-foreground">
                      <Calendar className="size-4" aria-hidden="true" />
                      Recorded date
                    </dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {new Date(tree.createdAt).toLocaleDateString()}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-muted-foreground">
                      Verification status
                    </dt>
                    <dd>
                      <Badge variant={STATUS_BADGE_VARIANTS[stageMeta.tone]}>
                        {badgeLabel}
                      </Badge>
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-muted-foreground">Location</dt>
                    <dd className="flex flex-col items-end gap-1.5">
                      {tree.isPublicExactPin ? (
                        <>
                          <Badge variant="success">Public exact pin</Badge>
                          <span className="font-mono text-xs tabular-nums text-foreground sm:text-sm">
                            {tree.latitude.toFixed(6)},{" "}
                            {tree.longitude.toFixed(6)}
                          </span>
                        </>
                      ) : (
                        <>
                          <Badge variant="neutral">
                            Approximate privacy zone (~200 m)
                          </Badge>
                          <span className="font-mono text-xs tabular-nums text-foreground sm:text-sm">
                            {tree.zoneCode}
                          </span>
                        </>
                      )}
                    </dd>
                  </div>
                </dl>

                {tree.localBounty ? (
                  <div className="flex items-start gap-2.5 rounded-lg border border-border bg-secondary p-3 text-sm text-foreground">
                    <Target
                      className="mt-0.5 size-4 shrink-0 text-pi"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-medium">
                        Local Bounty: {tree.localBounty.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        This Tree counts toward a geographically bounded Pi reward
                        pool.
                      </p>
                    </div>
                  </div>
                ) : null}

                {tree.additionalInfo ? (
                  <div className="flex flex-col gap-1.5 border-t border-border pt-4">
                    <h3 className="text-xs font-medium text-muted-foreground">
                      Planter notes
                    </h3>
                    <p className="max-w-[60ch] whitespace-pre-line text-sm leading-relaxed text-foreground">
                      {tree.additionalInfo}
                    </p>
                  </div>
                ) : null}
              </div>
            </Card>

            <Card className="flex flex-col gap-4 p-6">
              <div>
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  {tree.isPublicExactPin
                    ? "Locked GPS site"
                    : "Approximate GPS area"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {tree.isPublicExactPin
                    ? `Coordinates lock at planting so nearby Users verify the exact planting site within ${treeLogicConfig.maxVerifierDistance} km.`
                    : "Private planting locations are shown only as an approximate area of about 200 m on public pages. Authorized nearby verifiers still confirm the exact planting spot."}
                </p>
              </div>
              <div className="h-72 w-full overflow-hidden rounded-lg border border-border sm:h-80">
                <DynamicTreeMap
                  latitude={tree.latitude}
                  longitude={tree.longitude}
                  isPublicExactPin={tree.isPublicExactPin}
                  hexBoundary={tree.publicHexBoundary}
                />
              </div>
            </Card>
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-secondary/35">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Tree evidence
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Read-only photos and YouTube videos attached before Tree
                Verification started.
              </p>
            </div>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {tree.mediaEvidence.length} of{" "}
              {treeLogicConfig.maxNoOfTreeEvidences} items
            </span>
          </div>

          {tree.mediaEvidence.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {tree.mediaEvidence.map((evidence) => (
                <Card
                  key={evidence.id}
                  className="flex flex-col gap-3 overflow-hidden p-3"
                >
                  {evidence.type === "IMAGE" ? (
                    <EvidenceImageLightbox
                      url={evidence.url}
                      alt={`Tree Evidence for Tree #${shortId} planted by @${tree.planter.username}`}
                      title={`Tree #${shortId} Evidence`}
                    />
                  ) : (
                    <div className="overflow-hidden rounded-lg border border-border bg-muted">
                      <VideoPlayer url={evidence.url} />
                    </div>
                  )}
                </Card>
              ))}
            </div>
          ) : (
            <Empty className="border-solid bg-card">
              <EmptyHeader>
                <EmptyTitle as="h2">No public Tree Evidence yet</EmptyTitle>
                <EmptyDescription>
                  No public Tree Evidence has been attached to this Tree yet.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </section>

      <section
        id="tree-guardians"
        className="scroll-mt-20 border-b border-border bg-background"
      >
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <TreeGuardiansPanel
            treeId={tree.id}
            treeName={treeName}
            planterId={tree.planter.id}
            isAdoptable={isAdoptable}
            remainingStages={remainingStages}
            summary={adoptionSummary}
            timelapse={timelapse}
            zoneCode={tree.zoneCode}
            countryCode={tree.countryCode ?? null}
          />
        </div>
      </section>

      <section className="border-b border-border bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <div>
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Neighbor check record
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Each nearby check counts toward the{" "}
              {activeQuorum.quorumCount}-of-{activeQuorum.maxCount} checks
              needed for a clear decision on this Tree.
            </p>
          </div>

          <VerificationTable
            verifications={treeVerifications}
            maxVerifications={activeQuorum.maxCount}
            quorumCount={activeQuorum.quorumCount}
          />

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
            <Link
              href="/trees"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Back to Trees Map</span>
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="pi" className="min-h-11">
                <Link href="/donate">
                  <span>Donate Pi</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11">
                <Link href="/revenue-pots">Open Pi Pools</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
