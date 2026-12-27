"use client";

import { Camera, Loader2 } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { Button, type ButtonProps } from "@/components/ui/button";
import {
  TREE_EVIDENCE_UPLOAD_PRESET,
  buildTreeEvidenceAssetFolder,
  buildTreeVerificationAssetFolder,
  isSafeTreeIdSegment,
} from "@/lib/media/rules";
import { cn } from "@/lib/utils";

export const MAX_LIVE_CAPTURE_BYTES = 8 * 1024 * 1024;

export type CapturedPhoto = {
  url: string;
  handle: string;
  capturedLat: number;
  capturedLng: number;
  capturedAt: string;
};

type CameraCaptureButtonProps = {
  treeId: string;
  purpose: "evidence" | "verification";
  accessToken: string;
  label?: string;
  workingLabel?: string;
  onUploaded: (photo: CapturedPhoto) => Promise<void> | void;
  disabled?: boolean;
  variant?: ButtonProps["variant"];
  className?: string;
};

type CloudinaryUploadResponse = {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
};

function getShutterPosition(): Promise<{
  latitude: number;
  longitude: number;
}> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(
        new Error(
          "Location access is required to capture the Tree photo on site.",
        ),
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      () => {
        reject(
          new Error(
            "Enable location access so the photo records your on-site GPS.",
          ),
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}

export default function CameraCaptureButton({
  treeId,
  purpose,
  accessToken,
  label = "Capture Photo",
  workingLabel = "Uploading Photo...",
  onUploaded,
  disabled = false,
  variant = "default",
  className,
}: CameraCaptureButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const isBusy = uploading || disabled;

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    if (!file.type.startsWith("image/")) {
      toast.error("Choose an image captured with your camera.");
      return;
    }
    if (file.size > MAX_LIVE_CAPTURE_BYTES) {
      toast.error("Photo must be 8 MB or smaller.");
      return;
    }

    const capturedAt = new Date().toISOString();
    setUploading(true);

    try {
      const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
      const apiKey = process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY;
      if (!cloudName || !apiKey) {
        throw new Error("Photo upload is not configured.");
      }

      const position = await getShutterPosition();

      const assetFolder = isSafeTreeIdSegment(treeId)
        ? purpose === "verification"
          ? buildTreeVerificationAssetFolder(treeId)
          : buildTreeEvidenceAssetFolder(treeId)
        : undefined;

      const timestamp = String(Math.floor(Date.now() / 1000));
      const paramsToSign: Record<string, string> = {
        timestamp,
        source: "uw",
        upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
        ...(assetFolder ? { asset_folder: assetFolder } : {}),
      };

      const signResponse = await fetch(
        `/api/sign-cloudinary-params?treeId=${encodeURIComponent(treeId)}&purpose=${purpose}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ paramsToSign }),
        },
      );
      const signPayload = (await signResponse.json().catch(() => null)) as
        | { signature?: string; error?: string }
        | null;
      if (!signResponse.ok || typeof signPayload?.signature !== "string") {
        throw new Error(signPayload?.error ?? "Failed to sign photo upload.");
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", apiKey);
      formData.append("timestamp", timestamp);
      formData.append("source", "uw");
      formData.append("upload_preset", TREE_EVIDENCE_UPLOAD_PRESET);
      if (assetFolder) {
        formData.append("asset_folder", assetFolder);
      }
      formData.append("signature", signPayload.signature);

      const uploadResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        { method: "POST", body: formData },
      );
      const uploadPayload = (await uploadResponse
        .json()
        .catch(() => null)) as CloudinaryUploadResponse | null;
      if (
        !uploadResponse.ok ||
        typeof uploadPayload?.secure_url !== "string" ||
        typeof uploadPayload.public_id !== "string"
      ) {
        throw new Error(
          uploadPayload?.error?.message ?? "Photo upload failed.",
        );
      }

      await onUploaded({
        url: uploadPayload.secure_url,
        handle: uploadPayload.public_id,
        capturedLat: position.latitude,
        capturedLng: position.longitude,
        capturedAt,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not capture the Tree photo. Try again.",
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Live camera photo capture"
        tabIndex={-1}
        disabled={isBusy}
        onChange={(event) => void handleFileChange(event)}
      />
      <Button
        type="button"
        variant={variant}
        className={cn("min-h-11", className)}
        disabled={isBusy || !accessToken}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? (
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Camera className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{uploading ? workingLabel : label}</span>
      </Button>
    </>
  );
}
