"use client";

import { CldUploadWidget } from "next-cloudinary";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { type ComponentProps, useEffect, useRef, useState } from "react";

import { addTreeEvidence } from "@/actions/tree/add-evidence";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  TREE_EVIDENCE_UPLOAD_PRESET,
  buildTreeEvidenceAssetFolder,
  isSafeTreeIdSegment,
} from "@/lib/media/rules";

type CloudinaryButtonProps = { treeId: string };

type TreeUploadWidgetOptions = NonNullable<
  ComponentProps<typeof CldUploadWidget>["options"]
> & { asset_folder?: string };

const CloudinaryButton = ({ treeId }: CloudinaryButtonProps) => {
  const router = useRouter();
  const { accessToken, session } = useCurrentSession();
  const accessTokenRef = useRef(accessToken);
  const [savingImage, setSavingImage] = useState(false);

  useEffect(() => {
    accessTokenRef.current = accessToken;
  }, [accessToken]);

  const options: TreeUploadWidgetOptions = {
    sources: ["local", "camera"],
    multiple: false,
    maxFiles: 1,
    resourceType: "image",
    clientAllowedFormats: ["image"],
    maxFileSize: 1000000,
    singleUploadAutoClose: true,
    ...(isSafeTreeIdSegment(treeId)
      ? { asset_folder: buildTreeEvidenceAssetFolder(treeId) }
      : {}),
    uploadSignature: async (
      callback: (signature: string | null, error?: unknown) => void,
      paramsToSign: Record<string, unknown>
    ) => {
      try {
        const response = await fetch(
          `/api/sign-cloudinary-params?treeId=${encodeURIComponent(treeId)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessTokenRef.current}`,
            },
            body: JSON.stringify({ paramsToSign }),
          }
        );
        if (!response.ok) {
          throw new Error("Failed to sign upload parameters");
        }
        const result = await response.json();
        callback(result.signature);
      } catch (error) {
        callback(null, error);
      }
    },
  };

  return (
    <CldUploadWidget
      uploadPreset={TREE_EVIDENCE_UPLOAD_PRESET}
      options={options}
      onError={() => {
        toast.error(
          "Could not add this image. Choose an image under 1 MB and try again."
        );
      }}
      onSuccess={async (results) => {
        try {
          if (
            typeof results?.info === "object" &&
            "secure_url" in results.info
          ) {
            setSavingImage(true);
            const toastId = toast.loading("Saving Tree Evidence");
            const result = await addTreeEvidence({
              accessToken: accessTokenRef.current,
              treeId,
              type: "IMAGE",
              url: results.info.secure_url,
              handle: results.info.public_id,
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
        } catch {
          toast.error("Network error. Please try again.");
        } finally {
          setSavingImage(false);
        }
      }}
    >
      {({ open }) => {
        return (
          <div className="space-y-2">
            <Button
              className="min-h-11 w-full sm:w-auto"
              type="button"
              variant="outline"
              onClick={() => open()}
              disabled={!session.isLoggedIn || !accessToken || savingImage}
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              {savingImage ? "Saving Tree Evidence..." : "Add Photo"}
            </Button>
            <p className="text-xs text-muted-foreground">
              Maximum file size: 1 MB per image.
            </p>
          </div>
        );
      }}
    </CldUploadWidget>
  );
};

export default CloudinaryButton;
