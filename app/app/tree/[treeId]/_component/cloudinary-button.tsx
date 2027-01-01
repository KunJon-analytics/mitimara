"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { addTreeEvidence } from "@/actions/tree/add-evidence";
import { submitMilestoneEvidence } from "@/actions/tree/submit-milestone-evidence";
import CameraCaptureButton from "@/components/app/camera-capture-button";
import useCurrentSession from "@/components/providers/session-provider";
import { formatCaptureServerError } from "@/lib/media/upload-errors";

type CloudinaryButtonProps = {
  treeId: string;
  milestoneId?: string;
  isLandmarkPhoto?: boolean;
  label?: string;
};

const CloudinaryButton = ({
  treeId,
  milestoneId,
  isLandmarkPhoto = false,
  label = "Add Photo",
}: CloudinaryButtonProps) => {
  const router = useRouter();
  const { accessToken, session } = useCurrentSession();
  const [savingImage, setSavingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2">
      <CameraCaptureButton
        treeId={treeId}
        purpose="evidence"
        accessToken={accessToken}
        label={savingImage ? "Saving Tree Evidence..." : label}
        workingLabel="Uploading Photo..."
        variant="outline"
        className="w-full sm:w-auto"
        disabled={!session.isLoggedIn || savingImage}
        onError={setUploadError}
        onUploaded={async (photo) => {
          setSavingImage(true);
          try {
            const toastId = toast.loading("Saving Tree Evidence");
            if (milestoneId) {
              const result = await submitMilestoneEvidence({
                accessToken,
                milestoneId,
                type: "IMAGE",
                url: photo.url,
                handle: photo.handle,
                capturedLat: photo.capturedLat,
                capturedLng: photo.capturedLng,
                capturedAt: photo.capturedAt,
                gpsAccuracyMeters: photo.gpsAccuracyMeters ?? null,
                gpsAltitudeMeters: photo.gpsAltitudeMeters ?? null,
                gpsSpeedMps: photo.gpsSpeedMps ?? null,
                isLandmarkPhoto: isLandmarkPhoto === true,
              });
              if (result.success) {
                setUploadError(null);
                toast.success("Milestone evidence sent for screening", {
                  id: toastId,
                });
                router.refresh();
              } else {
                const failure = "failure" in result ? result.failure : undefined;
                const message = formatCaptureServerError({
                  failure,
                  message: result.error,
                });
                setUploadError(message);
                toast.error(message, { id: toastId });
              }
            } else {
              const result = await addTreeEvidence({
                accessToken,
                treeId,
                type: "IMAGE",
                url: photo.url,
                handle: photo.handle,
              });
              if (result.success) {
                setUploadError(null);
                toast.success("Tree Evidence added", { id: toastId });
                router.refresh();
              } else {
                const message = formatCaptureServerError({
                  message: result.error,
                });
                setUploadError(message);
                toast.error(message, { id: toastId });
              }
            }
          } finally {
            setSavingImage(false);
          }
        }}
      />
      {uploadError ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive"
        >
          {uploadError}
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Live camera capture only. Maximum file size: 8 MB per image.
      </p>
    </div>
  );
};

export default CloudinaryButton;
