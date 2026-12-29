import { notFound } from "next/navigation";

import {
  PageHeader,
  StalledQuorumStrip,
} from "@/components/app/operate-primitives";
import TreeMap from "@/components/map/tree-map";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  CUTOFF_VERIFICATIONS,
  getVerificationQuorum,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import {
  getTreeStageMeta,
  getVerificationBadgeTone,
} from "@/lib/app/status-mappers";
import { getTree } from "@/lib/queries";
import {
  deriveTreeVerificationBadge,
  mergeTreeVerifications,
} from "@/lib/queries/trees";
import { verificationNotStartedStatus } from "@/lib/tree/constants";
import { TreeEvidenceSection } from "./_component/evidence-modal";
import MilestoneTimeline from "./_component/milestone-timeline";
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
  const verificationBadgeTone = getVerificationBadgeTone(verificationBadge);
  const juryQuorum = getVerificationQuorum(
    verificationV2Config.juryQuorumMaxVerifications,
  );
  const juryQuorumLabel = `${juryQuorum}-of-${verificationV2Config.juryQuorumMaxVerifications}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Tree #${tree.id.slice(-6)}`}
        backHref="/app/trees"
        backLabel="Trees Map"
        description={stageMeta.description}
      />

      <StalledQuorumStrip
        currentCount={treeVerifications.length}
        quorumCount={CUTOFF_VERIFICATIONS}
        maxCount={treeLogicConfig.maxNoOfTreeVerifications}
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
          verificationBadgeTone={verificationBadgeTone}
          milestones={milestones}
        />

        <Card className="flex h-full flex-col">
          <CardHeader>
            <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
              Location
            </CardTitle>
            <CardDescription>Where this Tree was planted.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <div className="h-72 w-full overflow-hidden rounded-sm border border-border sm:h-80">
              <TreeMap
                latitude={tree.latitude}
                longitude={tree.longitude}
              />
            </div>
            <dl className="rounded-sm border border-border bg-background px-3 py-2.5">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Coordinates
              </dt>
              <dd className="mt-1 font-mono text-sm tabular-nums text-foreground">
                {tree.latitude.toFixed(6)}, {tree.longitude.toFixed(6)}
              </dd>
            </dl>
          </CardContent>
        </Card>
      </div>

      <MilestoneTimeline
        treeId={tree.id}
        planterId={tree.planter.id}
        treeStatus={tree.status}
        milestones={milestones}
        nowIso={new Date().toISOString()}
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
          <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
            Tree Verifications
          </CardTitle>
          <CardDescription>
            Local physical checks within{" "}
            {verificationV2Config.maxPhysicalVerifyMeters} m count toward the{" "}
            {CUTOFF_VERIFICATIONS}-of-{treeLogicConfig.maxNoOfTreeVerifications}{" "}
            local Verification Quorum across all 3 Tree Milestone stages. If
            local quorum does not close within{" "}
            {verificationV2Config.localVerificationWindowDays} days, the stage
            escalates to a blind Steward Jury ({juryQuorumLabel}).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <VerificationTable
            verifications={treeVerifications}
            maxVerifications={treeLogicConfig.maxNoOfTreeVerifications}
            quorumCount={CUTOFF_VERIFICATIONS}
          />
        </CardContent>
      </Card>
    </div>
  );
}
