import { PageHeader } from "@/components/app/operate-primitives";
import { CUTOFF_VERIFICATIONS, treeLogicConfig } from "@/config/rules";
import VerifyTreeClient from "./_components/verify-tree-client";
import VerifyTreeInfo from "./_components/verify-tree-info";

const VerifyTreePage = () => {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Verify a Tree"
        description={`Inspect nearby Tree Evidence within ${treeLogicConfig.maxVerifierDistance} km and submit your Tree Verification toward the ${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications} Verification Quorum.`}
        actions={<VerifyTreeInfo />}
      />
      <VerifyTreeClient />
    </div>
  );
};

export default VerifyTreePage;
