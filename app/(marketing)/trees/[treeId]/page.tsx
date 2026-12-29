import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Calendar, Target, User } from "lucide-react";

import { VerificationTable } from "@/app/app/tree/[treeId]/_component/verification-table";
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
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineOnGreenBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import { JsonLd } from "@/components/seo/json-ld";
import { treeLogicConfig } from "@/config/rules";
import { env } from "@/env.mjs";
import {
  getTreeStageMeta,
  isActiveSupporter,
} from "@/lib/app/status-mappers";
import { getTree } from "@/lib/queries";
import {
  deriveActiveQuorumDisplay,
  deriveTreeVerificationBadge,
  isPubliclyIndexableTree,
  isPubliclyVisibleTree,
  mergeTreeVerifications,
} from "@/lib/queries/trees";
import { buildTreeDetailJsonLd } from "@/lib/seo/json-ld";
import { cn } from "@/lib/utils";
import { EvidenceImageLightbox } from "./_components/evidence-image-lightbox";
import { PublicTreeActions } from "./_components/public-tree-actions";
import { ShareTreeButton } from "./_components/share-tree-button";

export const revalidate = 300;

const getCachedPublicTree = cache(async (treeId: string) => {
  try {
    return await getTree(treeId);
  } catch (error) {
    console.error("PUBLIC_TREE_LOAD_ERROR", error);
    return null;
  }
});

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
  const description = `Planted by @${tree.planter.username} (${tree.latitude.toFixed(4)}, ${tree.longitude.toFixed(4)}). ${treeVerifications.length} of ${treeLogicConfig.maxNoOfTreeVerifications} Tree Verifications recorded on MitiMara (Pi Mainnet).`;

  const firstImage = tree.mediaEvidence.find((item) => item.type === "IMAGE")?.url;
  const imageQuery =
    firstImage && firstImage.startsWith("https://res.cloudinary.com/")
      ? `&image=${encodeURIComponent(firstImage)}`
      : "";
  const ogImage = `/api/og?title=${encodeURIComponent(title)}&description=${encodeURIComponent(description)}${imageQuery}`;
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
            statusLabel: verificationBadge ?? stageMeta.label,
            verificationCount: treeVerifications.length,
            imageUrl: firstImage,
          })}
        />
      ) : null}

      <DepotCourse tone="calico" seamTop={false} className="py-8 sm:py-12">
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Trees Map", href: "/trees" },
            { label: `Tree #${shortId}` },
          ]}
        />

        <div className="space-y-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-2">
              <h1 className="depot-display text-[clamp(2.4rem,7vw,4rem)] font-extrabold text-[var(--depot-calico-ink)] tabular-nums">
                Tree #{shortId}
              </h1>
              <p className="max-w-[58ch] text-base leading-relaxed text-[var(--depot-calico-muted)]">
                {stageMeta.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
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
            statusLabel={verificationBadge ?? stageMeta.label}
            isAuthentic={
              tree.status === "MATURED" ? tree.isAuthentic : undefined
            }
          />
        </div>
      </DepotCourse>

      <DepotCourse tone="prose" className="py-10 sm:py-12">
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="flex flex-col justify-between gap-6 border border-[var(--depot-green)]/25 bg-[#f7f4ec] p-6 text-[var(--depot-calico-ink)] dark:border-[#ffd200]/35 dark:bg-[#0d2f25] dark:text-[var(--depot-prose-ink)]">
            <div className="space-y-4">
              <h2 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Planting Record
              </h2>

              <dl className="divide-y divide-dashed divide-[#0e3a2e]/20 text-sm dark:divide-[#ffd200]/25">
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="inline-flex items-center gap-2 text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                    <User className="h-4 w-4" aria-hidden="true" />
                    Planter
                  </dt>
                  <dd className="flex flex-wrap items-center justify-end gap-2 font-semibold">
                    <span>@{tree.planter.username}</span>
                    {isActiveSupporter(tree.planter.supporterUntil) ? (
                      <SupporterBadge variant="public" compact />
                    ) : null}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="inline-flex items-center gap-2 text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    Recorded Date
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    {new Date(tree.createdAt).toLocaleDateString()}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                    Verification Status
                  </dt>
                  <dd className="depot-label text-xs font-bold text-[var(--depot-green)] dark:text-[var(--depot-yellow)]">
                    {verificationBadge ?? stageMeta.label}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                    Locked Coordinates
                  </dt>
                  <dd className="font-mono text-xs tabular-nums sm:text-sm">
                    {tree.latitude.toFixed(6)}, {tree.longitude.toFixed(6)}
                  </dd>
                </div>
              </dl>

              {tree.localBounty ? (
                <div className="flex items-start gap-2.5 border border-[var(--depot-green)]/30 bg-[var(--depot-calico-band)] p-3 text-sm dark:border-[#ffd200]/35 dark:bg-[#09271f]">
                  <Target
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      Local Bounty: {tree.localBounty.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                      This Tree counts toward a geographically bounded Pi reward
                      pool.
                    </p>
                  </div>
                </div>
              ) : null}

              {tree.additionalInfo ? (
                <div className="space-y-1.5 border-t border-dashed border-[#0e3a2e]/20 pt-4 dark:border-[#ffd200]/25">
                  <h3 className="depot-label text-xs font-bold text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                    Planter Notes
                  </h3>
                  <p className="max-w-[60ch] whitespace-pre-line text-sm leading-relaxed">
                    {tree.additionalInfo}
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          <section className="flex flex-col gap-3 border border-[var(--depot-green)]/25 bg-[#f7f4ec] p-6 text-[var(--depot-calico-ink)] dark:border-[#ffd200]/35 dark:bg-[#0d2f25] dark:text-[var(--depot-prose-ink)]">
            <div>
              <h2 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Locked GPS Site
              </h2>
              <p className="mt-1 text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                Coordinates lock at submission so nearby Users verify the exact
                planting site within {treeLogicConfig.maxVerifierDistance} km.
              </p>
            </div>
            <div className="h-72 w-full overflow-hidden border border-[var(--depot-green)]/30 sm:h-80 dark:border-[#ffd200]/35">
              <DynamicTreeMap latitude={tree.latitude} longitude={tree.longitude} />
            </div>
          </section>
        </div>
      </DepotCourse>

      <DepotCourse tone="green" className="py-10 sm:py-12">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
              Tree Evidence
            </h2>
            <p className="mt-1 text-sm text-[var(--depot-on-green-muted)]">
              Read-only photos and YouTube videos attached before Tree
              Verification started.
            </p>
          </div>
          <span className="depot-label text-xs font-bold text-[var(--depot-on-green-muted)] tabular-nums">
            {tree.mediaEvidence.length} of{" "}
            {treeLogicConfig.maxNoOfTreeEvidences} items
          </span>
        </div>

        {tree.mediaEvidence.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {tree.mediaEvidence.map((evidence) => (
              <article
                key={evidence.id}
                className="flex flex-col gap-3 border border-[#ffd200]/40 bg-[#09271f]/65 p-3"
              >
                {evidence.type === "IMAGE" ? (
                  <EvidenceImageLightbox
                    url={evidence.url}
                    alt={`Tree Evidence for Tree #${shortId} planted by @${tree.planter.username}`}
                    title={`Tree #${shortId} Evidence`}
                  />
                ) : (
                  <div className="overflow-hidden border border-[#ffd200]/25 bg-[#071b15]">
                    <VideoPlayer url={evidence.url} />
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="border border-dashed border-[#ffd200]/40 p-6 text-sm text-[var(--depot-on-green-muted)]">
            No public Tree Evidence has been attached to this Tree yet.
          </div>
        )}
      </DepotCourse>

      <DepotCourse tone="prose" className="py-10 sm:py-14">
        <div className="space-y-6">
          <div>
            <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
              Verification Quorum Ledger
            </h2>
            <p className="mt-1.5 text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
              Each nearby User assessment counts toward the active{" "}
              {activeQuorum.quorumCount}-of-{activeQuorum.maxCount}{" "}
              Verification Quorum.
            </p>
          </div>

          <VerificationTable
            verifications={treeVerifications}
            maxVerifications={activeQuorum.maxCount}
            quorumCount={activeQuorum.quorumCount}
          />

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-dashed border-[#0e3a2e]/25 pt-6 dark:border-[#ffd200]/25">
            <Link
              href="/trees"
              className="depot-label inline-flex items-center gap-1.5 text-xs font-bold text-[var(--depot-green)] underline-offset-4 hover:underline dark:text-[var(--depot-yellow)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Trees Map</span>
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/donate"
                className={cn(
                  depotPrimaryBtnClass,
                  "inline-flex items-center justify-center",
                )}
              >
                <DepotButtonLabel>
                  <span>Donate Pi</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </DepotButtonLabel>
              </Link>
              <Link
                href="/revenue-pots"
                className={cn(
                  depotOutlineOnGreenBtnClass,
                  "inline-flex items-center justify-center border-[var(--depot-green)] text-[var(--depot-green)] hover:bg-[var(--depot-green)] hover:text-[var(--depot-yellow)] dark:border-[var(--depot-yellow)] dark:text-[var(--depot-yellow)]",
                )}
              >
                <DepotButtonLabel>Open Revenue Pots</DepotButtonLabel>
              </Link>
            </div>
          </div>
        </div>
      </DepotCourse>
    </div>
  );
}
