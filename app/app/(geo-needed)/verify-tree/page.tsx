import { PageHeader } from "@/components/app/operate-primitives";
import {
  CUTOFF_VERIFICATIONS,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import VerifyTreeClient from "./_components/verify-tree-client";
import VerifyTreeInfo from "./_components/verify-tree-info";

const VerifyTreePage = () => {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Verify a Tree"
        description={`Discover nearby Tree Milestones within ${treeLogicConfig.maxVerifierDistance} km and capture a live photo within ${verificationV2Config.maxPhysicalVerifyMeters} m toward the ${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications} local quorum. Stewards and Guardians can also claim Steward Jury and Dispute Panel cases.`}
        actions={<VerifyTreeInfo />}
      />
      <VerifyTreeClient nowIso={new Date().toISOString()} />
    </div>
  );
};

export default VerifyTreePage;
