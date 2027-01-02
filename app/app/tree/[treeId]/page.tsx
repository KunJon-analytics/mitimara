import { notFound } from "next/navigation";

import { InfoPopover } from "@/components/app/info-surface";
import {
  PageHeader,
  StalledQuorumStrip,
} from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  getVerificationQuorum,
  verificationV2Config,
} from "@/config/rules";
import { getTreeStageMeta } from "@/lib/app/status-mappers";
import { getTree } from "@/lib/queries";
import {
  deriveActiveQuorumDisplay,
  deriveTreeVerificationBadge,
  mergeTreeVerifications,
} from "@/lib/queries/trees";
import { verificationNotStartedStatus } from "@/lib/tree/constants";
import { TreeEvidenceSection } from "./_component/evidence-modal";
import MilestoneTimeline from "./_component/milestone-timeline";
import { TreeLocationCard } from "./_component/tree-location-card";
import TreeInfoCard from "./_component/tree-info-card";
import { VerificationTable } from "./_component/verification-table";

type TreeDetailPageParams = {
  params: Promise<{ treeId: string }>;
};

export default async function TreeDetail({ params }: TreeDetailPageParams) {
  const treeId = (await params).treeId;

  const tree = await getTree(treeId);

  if (!tree) notFound();

  const stageMeta = getTreeStageMeta(
    tree.status,
    tree.status === "MATURED" ? tree.isAuthentic : undefined,
  );
  const verificationStarted = !verificationNotStartedStatus.includes(
    tree.status,
  );
  const treeVerifications = mergeTreeVerifications(tree);
  const verifierUsernames = treeVerifications.map(
    (verification) => verification.verifier.username,
  );
  const milestones = tree.milestones ?? [];
  const verificationBadge = deriveTreeVerificationBadge(
    tree.status,
    milestones,
    tree.status === "MATURED" ? tree.isAuthentic : undefined,
  );
  const activeQuorum = deriveActiveQuorumDisplay(tree, treeVerifications);
  const juryQuorum = getVerificationQuorum(
    verificationV2Config.juryQuorumMaxVerifications,
  );
  const juryQuorumLabel = `${juryQuorum}-of-${verificationV2Config.juryQuorumMaxVerifications}`;
  const photoUrl =
    tree.mediaEvidence.find((item) => item.type === "IMAGE")?.url ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Tree #${tree.id.slice(-6)}`}
        backHref="/app/trees"
        backLabel="Trees Map"
        description={stageMeta.description}
      />

      <StalledQuorumStrip
        currentCount={activeQuorum.currentCount}
        quorumCount={activeQuorum.quorumCount}
        maxCount={activeQuorum.maxCount}
        statusLabel={stageMeta.label}
        isAuthentic={
          tree.status === "MATURED" ? tree.isAuthentic : undefined
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <TreeInfoCard
          report={tree.report}
          additionalInfo={tree.additionalInfo ?? ""}
          datePlanted={tree.createdAt}
          planter={tree.planter}
          treeId={tree.id}
          treeStatus={tree.status}
          treeIsAuthentic={tree.isAuthentic}
          localBounty={tree.localBounty}
          verifierUsernames={verifierUsernames}
          verificationBadge={verificationBadge}
          milestones={milestones}
        />

        <TreeLocationCard
          treeId={tree.id}
          planterId={tree.planter.id}
          latitude={tree.latitude}
          longitude={tree.longitude}
          h3Res9={tree.h3Res9}
          zoneCode={tree.zoneCode}
          isPublicExactPin={tree.isPublicExactPin}
          publicHexBoundary={tree.publicHexBoundary}
        />
      </div>

      <MilestoneTimeline
        treeId={tree.id}
        planterId={tree.planter.id}
        treeStatus={tree.status}
        milestones={milestones}
        nowIso={new Date().toISOString()}
        isPublicExactPin={tree.isPublicExactPin}
        h3Res9={tree.h3Res9}
        countryCode={tree.countryCode ?? null}
        speciesName={tree.speciesName ?? null}
        publicLatitude={tree.isPublicExactPin ? tree.latitude : null}
        publicLongitude={tree.isPublicExactPin ? tree.longitude : null}
        imageUrl={photoUrl}
      />

      <TreeEvidenceSection
        treeId={tree.id}
        planterId={tree.planter.id}
        verificationStarted={verificationStarted}
        evidences={tree.mediaEvidence}
        milestones={milestones}
        treeStatus={tree.status}
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground">
              Tree Verifications
            </CardTitle>
            <InfoPopover
              label="How Tree Verification quorum and escalation work"
              title="Verification quorum and escalation"
              align="start"
            >
              <p>
                Local physical checks within{" "}
                {verificationV2Config.maxPhysicalVerifyMeters} m count toward
                the active {activeQuorum.quorumCount}-of-
                {activeQuorum.maxCount} Verification Quorum. If local quorum
                does not close within{" "}
                {verificationV2Config.localVerificationWindowDays} days, the
                stage escalates to a blind Steward Jury ({juryQuorumLabel}).
              </p>
            </InfoPopover>
          </div>
        </CardHeader>
        <CardContent>
          <VerificationTable
            verifications={treeVerifications}
            maxVerifications={activeQuorum.maxCount}
            quorumCount={activeQuorum.quorumCount}
          />
        </CardContent>
      </Card>
    </div>
  );
}
