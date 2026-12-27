"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { addTreeEvidence } from "@/actions/tree/add-evidence";
import { submitMilestoneEvidence } from "@/actions/tree/submit-milestone-evidence";
import CameraCaptureButton from "@/components/app/camera-capture-button";
import useCurrentSession from "@/components/providers/session-provider";

type CloudinaryButtonProps = {
  treeId: string;
  milestoneId?: string;
};

const CloudinaryButton = ({ treeId, milestoneId }: CloudinaryButtonProps) => {
  const router = useRouter();
  const { accessToken, session } = useCurrentSession();
  const [savingImage, setSavingImage] = useState(false);

  return (
    <div className="space-y-2">
      <CameraCaptureButton
        treeId={treeId}
        purpose="evidence"
        accessToken={accessToken}
        label={savingImage ? "Saving Tree Evidence..." : "Add Photo"}
        workingLabel="Uploading Photo..."
        variant="outline"
        className="w-full sm:w-auto"
        disabled={!session.isLoggedIn || savingImage}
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
              });
              if (result.success) {
                toast.success("Milestone evidence sent for screening", {
                  id: toastId,
                });
                router.refresh();
              } else {
                toast.error(
                  result.error || "Unable to submit milestone evidence",
                  { id: toastId },
                );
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
                toast.success("Tree Evidence added", { id: toastId });
                router.refresh();
              } else {
                toast.error(result.error || "Unable to add Tree Evidence", {
                  id: toastId,
                });
              }
            }
          } finally {
            setSavingImage(false);
          }
        }}
      />
      <p className="text-xs text-muted-foreground">
        Live camera capture only. Maximum file size: 8 MB per image.
      </p>
    </div>
  );
};

export default CloudinaryButton;
