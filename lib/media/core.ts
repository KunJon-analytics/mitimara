import {
  planTreeEvidenceDeletion,
  validateCaptureIntegrity,
  validateTreeEvidenceMedia,
  validateUploadSignParams,
} from "./rules";
import type {
  CaptureValidationResult,
  InspectAndValidateUploadInput,
  MediaDeps,
  MediaStorage,
  UploadSignResult,
} from "./types";

export function createMediaStorage(deps: MediaDeps): MediaStorage {
  const now = deps.now ?? (() => new Date());

  return {
    async signTreeEvidenceUpload({
      treeId,
      paramsToSign,
      purpose,
    }): Promise<UploadSignResult> {
      const currentTime = now();
      const validated = validateUploadSignParams(
        { treeId, paramsToSign, purpose },
        {
          now: currentTime,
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
    async inspectAndValidateUpload(
      input: InspectAndValidateUploadInput,
    ): Promise<CaptureValidationResult> {
      const inspection = await deps.cloudinaryInspector.inspectImage(
        input.handle,
      );
      if (!inspection) {
        return {
          ok: false,
          failure: "asset_not_found",
          status: 404,
          message: "Uploaded asset not found",
        };
      }

      return validateCaptureIntegrity({
        purpose: input.purpose,
        treeLatitude: input.treeLatitude,
        treeLongitude: input.treeLongitude,
        capturedLat: input.capturedLat,
        capturedLng: input.capturedLng,
        capturedAt: input.capturedAt,
        imageMetadata: inspection.imageMetadata,
        phash: inspection.phash,
        existingPhashes: input.existingPhashes,
        planterPhashes: input.planterPhashes,
        now: now(),
      });
    },
    validateTreeEvidence(input) {
      return validateTreeEvidenceMedia(input, deps.config.cloudinaryCloudName);
    },
    planEvidenceDeletion(input) {
      return planTreeEvidenceDeletion(input, deps.config.cloudinaryCloudName);
    },
  };
}
