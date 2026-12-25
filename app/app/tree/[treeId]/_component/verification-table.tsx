import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CUTOFF_VERIFICATIONS,
  getVerificationQuorum,
  treeLogicConfig,
} from "@/config/rules";

type Verification = {
  id: string;
  verifier: {
    username: string;
  };
  createdAt: Date;
  rewardClaimed: boolean;
};

type VerificationTableProps = {
  verifications: Verification[];
  maxVerifications?: number;
  quorumCount?: number;
};

export function VerificationTable({
  verifications,
  maxVerifications = treeLogicConfig.maxNoOfTreeVerifications,
  quorumCount = CUTOFF_VERIFICATIONS,
}: VerificationTableProps) {
  const safeMax = Math.max(1, Math.trunc(maxVerifications) || 0);
  const safeQuorum =
    Math.min(safeMax, Math.max(0, Math.trunc(quorumCount) || 0)) ||
    getVerificationQuorum(safeMax);

  if (verifications.length === 0) {
    return (
      <div className="rounded-sm border border-dashed border-border bg-muted/40 p-5 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">No Tree Verifications yet</p>
        <p className="mt-1 tabular-nums">
          0 of {safeMax} Tree Verifications toward {safeQuorum}-of-{safeMax}{" "}
          Verification Quorum.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-sm border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Verifier</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Reward Claimed</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {verifications.map((verification) => (
            <TableRow key={verification.id}>
              <TableCell className="font-medium">
                @{verification.verifier.username}
              </TableCell>
              <TableCell className="tabular-nums">
                {new Date(verification.createdAt).toLocaleDateString()}
              </TableCell>
              <TableCell>
                {verification.rewardClaimed ? "Yes" : "No"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
