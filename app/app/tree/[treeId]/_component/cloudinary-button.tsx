"use client";

import { CldUploadWidget } from "next-cloudinary";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { type ComponentProps, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import useCurrentSession from "@/components/providers/session-provider";
import { addTreeEvidence } from "@/actions/tree/add-evidence";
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
      onSuccess={async (results) => {
        try {
          if (
            typeof results?.info === "object" &&
            "secure_url" in results.info
          ) {
            console.log("Public ID", results.info.public_id);
            setSavingImage(true);
            const toastId = toast.loading("Saving tree evidence");
            const result = await addTreeEvidence({
              accessToken: accessTokenRef.current,
              treeId,
              type: "IMAGE",
              url: results.info.secure_url,
              handle: results.info.public_id,
            });
            if (result.success) {
              toast.success("Evidence added successfully", { id: toastId });
              // invalidate trees here too (probably nearby tree route too)

              router.refresh();
            } else {
              // TODO: Handle error (e.g., show error message to user)
              toast.error(result.error, { id: toastId });
              console.log(result.error);
            }
          }
        } catch (error) {
          console.log(error);
          toast.error("Network error");
        } finally {
          setSavingImage(false);
        }
      }}
    >
      {({ open }) => {
        return (
          <Button
            className="w-full"
            type="button"
            onClick={() => open()}
            disabled={!session.isLoggedIn || savingImage}
          >
            {savingImage ? "Saving Image..." : "Upload an Image"}
          </Button>
        );
      }}
    </CldUploadWidget>
  );
};

export default CloudinaryButton;
