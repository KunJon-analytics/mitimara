import {
  planTreeEvidenceDeletion,
  validateTreeEvidenceMedia,
  validateUploadSignParams,
} from "./rules";
import type { MediaDeps, MediaStorage, UploadSignResult } from "./types";

export function createMediaStorage(deps: MediaDeps): MediaStorage {
  return {
    async signTreeEvidenceUpload({
      treeId,
      paramsToSign,
    }): Promise<UploadSignResult> {
      const now = (deps.now ?? (() => new Date()))();
      const validated = validateUploadSignParams(
        { treeId, paramsToSign },
        {
          now,
          uploadPreset: deps.config.uploadPreset,
          folderBase: deps.config.folderBase,
          maxPastSkewSeconds: deps.config.maxPastSkewSeconds,
          maxFutureSkewSeconds: deps.config.maxFutureSkewSeconds,
        },
      );

      if (!validated.ok) {
        return validated;
      }

      try {
        const signature = await deps.signer.sign(validated.params);
        return { ok: true, signature };
      } catch {
        return {
          ok: false,
          failure: "signing_unavailable",
          status: 503,
          message: "Upload signing service unavailable",
        };
      }
    },
    validateTreeEvidence(input) {
      return validateTreeEvidenceMedia(input, deps.config.cloudinaryCloudName);
    },
    planEvidenceDeletion(input) {
      return planTreeEvidenceDeletion(input, deps.config.cloudinaryCloudName);
    },
  };
}
