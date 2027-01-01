import {
  buildTreeEventId,
  getTreeEvidenceAuthorization,
  getTreeVerificationUploadAuthorization,
} from "../rules";
import type {
  EvidenceAuthSnapshot,
  MediaType,
  SkipNearbyTreeReason,
  TreeCaller,
  TreeDeps,
  TreeFailure,
  TreeLifecycle,
  TreeResult,
} from "../types";
import { emitSafely, revalidateSafely, storeUnavailable } from "./shared";

type TreeLifecycleOperations = Pick<
  TreeLifecycle,
  | "createTree"
  | "updateLocationPrivacy"
  | "editTreeInfo"
  | "skipNearbyTree"
  | "authorizeEvidenceUpload"
  | "authorizeVerificationUpload"
  | "addTreeEvidence"
  | "deleteTreeEvidence"
  | "submitVerification"
  | "claimOperationalRefill"
>;

export function createTreeLifecycleOperations(
  deps: TreeDeps,
): TreeLifecycleOperations {
  const { stores, now = () => new Date() } = deps;

  async function createTree(
    caller: TreeCaller,
    input: {
      latitude: number;
      longitude: number;
      speciesName?: string;
      localBountyId?: string;
      isPublicExactPin?: boolean;
    },
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      let countryCode: string | null = null;
      if (deps.geocoder?.reverseCountryCode) {
        try {
          const resolved = await deps.geocoder.reverseCountryCode({
            latitude: input.latitude,
            longitude: input.longitude,
          });
          countryCode = typeof resolved === "string" ? resolved : null;
        } catch {
          countryCode = null;
        }
      }

      const result = await stores.lifecycle.createTree(
        {
          callerId: caller.id,
          latitude: input.latitude,
          longitude: input.longitude,
          speciesName: input.speciesName,
          localBountyId: input.localBountyId,
          countryCode,
          isPublicExactPin: input.isPublicExactPin,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.treePlanted(result.treeId),
        name: "tree/tree.planted",
        data: { treeId: result.treeId },
      });
      await revalidateSafely(deps, "tree/tree.planted");

      return { ok: true, treeId: result.treeId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function updateLocationPrivacy(
    caller: TreeCaller & { isAdmin?: boolean },
    input: { treeId: string; isPublicExactPin: boolean },
  ): Promise<TreeResult<{ treeId: string; isPublicExactPin: boolean }>> {
    try {
      const result = await stores.lifecycle.updateLocationPrivacy(
        {
          callerId: caller.id,
          treeId: input.treeId,
          isPublicExactPin: input.isPublicExactPin,
          isAdmin: caller.isAdmin === true,
        },
        now(),
      );
      if (!result.ok) {
        return result;
      }
      return {
        ok: true,
        treeId: result.treeId,
        isPublicExactPin: result.isPublicExactPin,
      };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function editTreeInfo(
    caller: TreeCaller,
    input: { treeId: string; additionalInfo?: string },
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const result = await stores.lifecycle.editTreeInfo(
        {
          callerId: caller.id,
          treeId: input.treeId,
          additionalInfo: input.additionalInfo,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.infoUpdated(result.treeId, result.updatedAt),
        name: "tree/info.updated",
        data: { treeId: result.treeId },
      });
      await revalidateSafely(deps, "tree/info.updated");

      return { ok: true, treeId: result.treeId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function skipNearbyTree(
    caller: TreeCaller,
    input: { treeId: string; reason?: SkipNearbyTreeReason },
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      return await stores.lifecycle.skipNearbyTree(
        {
          callerId: caller.id,
          treeId: input.treeId,
          reason: input.reason,
        },
        now(),
      );
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function authorizeEvidenceUpload(
    caller: TreeCaller,
    treeId: string,
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const snapshot = await stores.lifecycle.getEvidenceAuthSnapshot(
        treeId,
        now(),
      );
      const authorization = getTreeEvidenceAuthorization(
        snapshot,
        caller.id,
      );

      if (!authorization.ok) {
        return authorization;
      }

      return { ok: true, treeId: authorization.treeId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function authorizeVerificationUpload(
    caller: TreeCaller,
    treeId: string,
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const snapshot =
        await stores.lifecycle.getVerificationUploadAuthSnapshot(
          treeId,
          caller.id,
        );
      const authorization = getTreeVerificationUploadAuthorization(
        snapshot,
        caller.id,
      );

      if (!authorization.ok) {
        return authorization;
      }

      return { ok: true, treeId: authorization.treeId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function maybeEmitRejectedImageCleanup(
    caller: TreeCaller,
    input: { treeId: string; url: string; type: MediaType; handle?: string },
    failure: TreeFailure,
  ): Promise<void> {
    if (
      failure.failure !== "max_evidence_reached" &&
      failure.failure !== "tree_not_editable"
    ) {
      return;
    }

    const plan = deps.media.planEvidenceDeletion({
      type: input.type,
      url: input.url,
      handle: input.handle,
      dedupeKey: `rejected:${input.treeId}`,
    });
    if (plan.action !== "delete") {
      return;
    }

    let snapshot: EvidenceAuthSnapshot | null;
    try {
      snapshot = await stores.lifecycle.getEvidenceAuthSnapshot(
        input.treeId,
        now(),
      );
    } catch {
      return;
    }
    if (!snapshot || snapshot.planterId !== caller.id) {
      return;
    }

    await emitSafely(deps, plan.event);
  }


  async function addTreeEvidence(
    caller: TreeCaller,
    input: {
      treeId: string;
      url: string;
      type: MediaType;
      handle?: string;
    },
  ): Promise<TreeResult<{ treeId: string; evidenceId: string }>> {
    try {
      const validation = deps.media.validateTreeEvidence({
        type: input.type,
        url: input.url,
        handle: input.handle,
      });
      if (!validation.ok) {
        return {
          ok: false,
          failure: "invalid_media",
          status: 400,
          message: validation.message,
        };
      }

      const result = await stores.lifecycle.addEvidence(
        {
          callerId: caller.id,
          treeId: input.treeId,
          url: input.url,
          type: input.type,
          handle: input.handle,
        },
        now(),
      );

      if (!result.ok) {
        await maybeEmitRejectedImageCleanup(caller, input, result);
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.evidenceAdded(result.evidenceId),
        name: "tree/evidence.added",
        data: { evidenceId: result.evidenceId },
      });
      await revalidateSafely(deps, "tree/evidence.added");

      return { ok: true, treeId: result.treeId, evidenceId: result.evidenceId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function deleteTreeEvidence(
    caller: TreeCaller,
    input: { evidenceId: string },
  ): Promise<TreeResult<{ evidenceId: string }>> {
    try {
      const result = await stores.lifecycle.deleteEvidence(
        {
          callerId: caller.id,
          evidenceId: input.evidenceId,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      const plan = deps.media.planEvidenceDeletion({
        type: result.type,
        url: result.url,
        handle: result.handle,
        dedupeKey: `evidence:${result.evidenceId}`,
      });
      if (plan.action === "delete") {
        await emitSafely(deps, plan.event);
      }

      await revalidateSafely(deps, "media/file.delete");

      return { ok: true, evidenceId: result.evidenceId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function submitVerification(
    caller: TreeCaller,
    input: {
      treeId: string;
      code: string;
      isAuthentic: boolean;
      additionalInfo?: string;
      type?: MediaType;
      url?: string;
    },
  ): Promise<
    TreeResult<{
      verificationId: string;
      treeStatus: "VERIFYING" | "VERIFIED";
    }>
  > {
    try {
      const result = await stores.lifecycle.submitVerification(
        {
          callerId: caller.id,
          treeId: input.treeId,
          code: input.code,
          isAuthentic: input.isAuthentic,
          additionalInfo: input.additionalInfo,
          type: input.type,
          url: input.url,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.verificationAdded(result.verificationId),
        name: "tree/verification.added",
        data: { verificationId: result.verificationId },
      });

      if (result.treeStatus === "VERIFIED") {
        await emitSafely(deps, {
          id: buildTreeEventId.verificationCompleted(result.treeId),
          name: "tree/verification.completed",
          data: { treeId: result.treeId },
        });
      }

      await revalidateSafely(deps, "tree/verification.added");

      return {
        ok: true,
        verificationId: result.verificationId,
        treeStatus: result.treeStatus,
      };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function claimOperationalRefill(
    caller: TreeCaller,
  ): Promise<TreeResult<{ points: number }>> {
    try {
      return await stores.lifecycle.claimOperationalRefill(
        { callerId: caller.id },
        now(),
      );
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  return {
    createTree,
    updateLocationPrivacy,
    editTreeInfo,
    skipNearbyTree,
    authorizeEvidenceUpload,
    authorizeVerificationUpload,
    addTreeEvidence,
    deleteTreeEvidence,
    submitVerification,
    claimOperationalRefill,
  };
}
