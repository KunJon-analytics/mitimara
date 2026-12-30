import Link from "next/link";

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
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Verify a Tree"
        description={`Find trees within ${treeLogicConfig.maxVerifierDistance} km. Walk to one, take a fresh photo from within ${verificationV2Config.maxPhysicalVerifyMeters} m, and share what you see. When ${CUTOFF_VERIFICATIONS} of ${treeLogicConfig.maxNoOfTreeVerifications} neighbors agree, the check is done. Stewards and Guardians can also help with jury and dispute cases.`}
        actions={<VerifyTreeInfo />}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        Want the exact distance, photo, and payout rules? Read{" "}
        <Link
          href="/docs/verification-and-survival"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Verification and survival
        </Link>{" "}
        or{" "}
        <Link
          href="/docs/policing-and-disputes"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Policing and disputes
        </Link>
        .
      </p>
      <VerifyTreeClient nowIso={new Date().toISOString()} />
    </div>
  );
};

export default VerifyTreePage;
