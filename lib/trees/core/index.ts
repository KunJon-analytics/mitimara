import type { TreeDeps, TreeLifecycle } from "../types";
import { createTreeLifecycleOperations } from "./lifecycle";
import { createTreeMilestoneOperations } from "./milestones";

export { createTreePolicing } from "./policing";

export function createTreeLifecycle(deps: TreeDeps): TreeLifecycle {
  const lifecycle = createTreeLifecycleOperations(deps);
  const milestones = createTreeMilestoneOperations(deps);
  return {
    createTree: lifecycle.createTree,
    updateLocationPrivacy: lifecycle.updateLocationPrivacy,
    editTreeInfo: lifecycle.editTreeInfo,
    skipNearbyTree: lifecycle.skipNearbyTree,
    authorizeEvidenceUpload: lifecycle.authorizeEvidenceUpload,
    authorizeVerificationUpload: lifecycle.authorizeVerificationUpload,
    addTreeEvidence: lifecycle.addTreeEvidence,
    deleteTreeEvidence: lifecycle.deleteTreeEvidence,
    submitVerification: lifecycle.submitVerification,
    submitMilestoneEvidence: milestones.submitMilestoneEvidence,
    contestAiRejection: milestones.contestAiRejection,
    submitLocalVerification: milestones.submitLocalVerification,
    claimNextJuryAssignment: milestones.claimNextJuryAssignment,
    submitJuryVote: milestones.submitJuryVote,
    releaseJuryAssignment: milestones.releaseJuryAssignment,
    claimOperationalRefill: lifecycle.claimOperationalRefill,
  };
}
