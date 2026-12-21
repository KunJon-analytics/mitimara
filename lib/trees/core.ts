import {
  buildTreeEventId,
  getTreeEvidenceAuthorization,
} from "./rules";
import type {
  EvidenceAuthSnapshot,
  MediaType,
  TreeAdminCaller,
  TreeCaller,
  TreeDeps,
  TreeEvent,
  TreeFailure,
  TreeLifecycle,
  TreePolicing,
  TreeResult,
} from "./types";

function storeUnavailable(error: unknown): TreeFailure {
  const message =
    error instanceof Error && error.message.length > 0
      ? error.message
      : "Tree store unavailable";
  return {
    ok: false,
    failure: "provider_unavailable",
    status: 503,
    message,
    retryable: true,
  };
}

function reportError(
  deps: TreeDeps,
  error: unknown,
  eventName: TreeEvent["name"],
): void {
  try {
    deps.onEventError?.(error, eventName);
  } catch {
    // Error reporting is best-effort.
  }
}

async function emitSafely(
  deps: TreeDeps,
  event: TreeEvent,
): Promise<void> {
  try {
    await deps.events.send(event);
  } catch (error) {
    reportError(deps, error, event.name);
  }
}

async function revalidateSafely(
  deps: TreeDeps,
  eventName: TreeEvent["name"],
): Promise<void> {
  try {
    await deps.revalidateApp?.();
  } catch (error) {
    // Revalidation is best-effort after a committed tree transition.
    reportError(deps, error, eventName);
  }
}

export function createTreeLifecycle(deps: TreeDeps): TreeLifecycle {
  const { stores, now = () => new Date() } = deps;

  async function createTree(
    caller: TreeCaller,
    input: {
      latitude: number;
      longitude: number;
      localBountyId?: string;
    },
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const result = await stores.lifecycle.createTree(
        {
          callerId: caller.id,
          latitude: input.latitude,
          longitude: input.longitude,
          localBountyId: input.localBountyId,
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

  async function authorizeEvidenceUpload(
    caller: TreeCaller,
    treeId: string,
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const snapshot = await stores.lifecycle.getEvidenceAuthSnapshot(treeId);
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

  async function maybeEmitRejectedImageCleanup(
    caller: TreeCaller,
    input: { treeId: string; type: MediaType; handle?: string },
    failure: TreeFailure,
  ): Promise<void> {
    const handle = input.handle?.trim();
    if (input.type !== "IMAGE" || !handle) {
      return;
    }
    if (
      failure.failure !== "max_evidence_reached" &&
      failure.failure !== "tree_not_editable"
    ) {
      return;
    }

    let snapshot: EvidenceAuthSnapshot | null;
    try {
      snapshot = await stores.lifecycle.getEvidenceAuthSnapshot(input.treeId);
    } catch {
      return;
    }
    if (!snapshot || snapshot.planterId !== caller.id) {
      return;
    }

    await emitSafely(deps, {
      id: buildTreeEventId.deleteCloudinary(handle),
      name: "cloudinary/file.delete",
      data: { fileHandle: handle },
    });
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

      const handle = result.handle?.trim();
      const isUploadthing = result.url.includes("ufs.sh/f");
      let deleteEventName: TreeEvent["name"] = isUploadthing
        ? "uploadthing/file.delete"
        : "cloudinary/file.delete";

      if (handle) {
        if (isUploadthing) {
          deleteEventName = "uploadthing/file.delete";
          await emitSafely(deps, {
            id: buildTreeEventId.deleteUploadthing(handle),
            name: "uploadthing/file.delete",
            data: { fileHandle: handle },
          });
        } else {
          deleteEventName = "cloudinary/file.delete";
          await emitSafely(deps, {
            id: buildTreeEventId.deleteCloudinary(handle),
            name: "cloudinary/file.delete",
            data: { fileHandle: handle },
          });
        }
      }

      await revalidateSafely(deps, deleteEventName);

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

  return {
    createTree,
    editTreeInfo,
    authorizeEvidenceUpload,
    addTreeEvidence,
    deleteTreeEvidence,
    submitVerification,
  };
}

export function createTreePolicing(deps: TreeDeps): TreePolicing {
  const { stores, now = () => new Date() } = deps;

  async function createTreeReport(
    caller: TreeCaller,
    input: { treeId: string; report: string },
  ): Promise<TreeResult<{ reportId: string }>> {
    try {
      const result = await stores.policing.createReport(
        {
          callerId: caller.id,
          treeId: input.treeId,
          report: input.report,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.treeReported(result.reportId),
        name: "tree/tree.reported",
        data: {
          treeId: input.treeId,
          report: input.report,
          reporterId: caller.id,
          reportId: result.reportId,
          reporterUsername: result.reporterUsername,
          treeIsAuthentic: result.treeIsAuthentic,
        },
      });
      await revalidateSafely(deps, "tree/tree.reported");

      return { ok: true, reportId: result.reportId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function resolveReport(
    admin: TreeAdminCaller,
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
    },
  ): Promise<TreeResult<{ reportId: string }>> {
    try {
      const result = await stores.policing.resolveReport(
        {
          reportId: input.reportId,
          resolution: input.resolution,
          notes: input.notes,
          adminUsername: admin.username,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.reportResolved(result.reportId),
        name: "tree/report.resolved",
        data: {
          reportId: result.reportId,
          notes: input.notes,
          treeId: result.treeId,
          resolution: result.resolution,
          resolver: result.resolver,
          treeWasAuthentic: result.treeWasAuthentic,
        },
      });
      await revalidateSafely(deps, "tree/report.resolved");

      return { ok: true, reportId: result.reportId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  return { createTreeReport, resolveReport };
}
