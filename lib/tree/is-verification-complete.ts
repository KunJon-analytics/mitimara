import { getVerificationQuorum, treeLogicConfig } from "@/config/rules";

export type VerificationResult =
  | { status: "complete"; result: boolean }
  | { status: "incomplete" };

export type VerificationPolicy = {
  maxVerifications?: number;
};

export function checkVerificationComplete(
  submissions: readonly boolean[],
  newSubmission: boolean,
  policy?: VerificationPolicy,
): VerificationResult {
  const maxVerifications =
    policy?.maxVerifications ?? treeLogicConfig.maxNoOfTreeVerifications;
  const cutoff = getVerificationQuorum(maxVerifications);

  const allSubmissions = [...submissions, newSubmission];
  const realCount = allSubmissions.filter(
    (submission) => submission === true,
  ).length;
  const fakeCount = allSubmissions.filter(
    (submission) => submission === false,
  ).length;

  if (realCount >= cutoff && realCount > fakeCount) {
    return { status: "complete", result: true };
  }

  if (fakeCount >= cutoff && fakeCount > realCount) {
    return { status: "complete", result: false };
  }

  return { status: "incomplete" };
}
