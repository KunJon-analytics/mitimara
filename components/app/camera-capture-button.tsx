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
import {
  formatGeolocationError,
  formatSignUploadError,
} from "@/lib/media/upload-errors";
import { cn } from "@/lib/utils";

export const MAX_LIVE_CAPTURE_BYTES = 8 * 1024 * 1024;

export type CapturedPhoto = {
  url: string;
  handle: string;
  capturedLat: number;
  capturedLng: number;
  capturedAt: string;
  gpsAccuracyMeters?: number | null;
  gpsAltitudeMeters?: number | null;
  gpsSpeedMps?: number | null;
};

type CameraCaptureButtonProps = {
  treeId: string;
  purpose: "evidence" | "verification";
  accessToken: string;
  label?: string;
  workingLabel?: string;
  onUploaded: (photo: CapturedPhoto) => Promise<void> | void;
  onError?: (message: string | null) => void;
  disabled?: boolean;
  variant?: ButtonProps["variant"];
  className?: string;
};

type CloudinaryUploadResponse = {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
};

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function getShutterPosition(): Promise<{
  latitude: number;
  longitude: number;
  gpsAccuracyMeters: number | null;
  gpsAltitudeMeters: number | null;
  gpsSpeedMps: number | null;
}> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error(formatGeolocationError(undefined)));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          gpsAccuracyMeters: finiteOrNull(position.coords.accuracy),
          gpsAltitudeMeters: finiteOrNull(position.coords.altitude),
          gpsSpeedMps: finiteOrNull(position.coords.speed),
        });
      },
      (geoError) => {
        reject(new Error(formatGeolocationError(geoError)));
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
  onError,
  disabled = false,
  variant = "default",
  className,
}: CameraCaptureButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const isBusy = uploading || disabled;

  function reportError(message: string) {
    onError?.(message);
    toast.error(message);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    onError?.(null);

    if (!file.type.startsWith("image/")) {
      reportError("Choose an image captured with your camera.");
      return;
    }
    if (file.size > MAX_LIVE_CAPTURE_BYTES) {
      reportError("Photo must be 8 MB or smaller.");
      return;
    }

    setUploading(true);

    try {
      const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
      const apiKey = process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY;
      if (!cloudName || !apiKey) {
        throw new Error("Photo upload is not configured.");
      }

      const capturedAt = new Date().toISOString();
      const position = await getShutterPosition();

      if (!isSafeTreeIdSegment(treeId)) {
        throw new Error("Invalid tree id for photo upload.");
      }
      const assetFolder =
        purpose === "verification"
          ? buildTreeVerificationAssetFolder(treeId)
          : buildTreeEvidenceAssetFolder(treeId);

      const timestamp = String(Math.floor(Date.now() / 1000));
      const paramsToSign: Record<string, string> = {
        timestamp,
        source: "uw",
        upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
        asset_folder: assetFolder,
      };

      const signController = new AbortController();
      const signTimeoutId = setTimeout(() => signController.abort(), 20_000);
      let signResponse: Response;
      try {
        signResponse = await fetch(
          `/api/sign-cloudinary-params?treeId=${encodeURIComponent(treeId)}&purpose=${purpose}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ paramsToSign }),
            signal: signController.signal,
          },
        );
      } catch {
        if (signController.signal.aborted) {
          throw new Error(
            "Upload authorization timed out after 20 seconds. Check your connection and try again.",
          );
        }
        throw new Error(
          "Could not authorize the photo upload. Check your internet connection and try again.",
        );
      } finally {
        clearTimeout(signTimeoutId);
      }
      const signPayload = (await signResponse.json().catch(() => null)) as
        | { signature?: string; error?: string }
        | null;
      if (!signResponse.ok || typeof signPayload?.signature !== "string") {
        throw new Error(
          formatSignUploadError(signResponse.status, signPayload?.error),
        );
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", apiKey);
      formData.append("timestamp", timestamp);
      formData.append("source", "uw");
      formData.append("upload_preset", TREE_EVIDENCE_UPLOAD_PRESET);
      formData.append("asset_folder", assetFolder);
      formData.append("signature", signPayload.signature);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45_000);
      let uploadResponse: Response;
      try {
        uploadResponse = await fetch(
          `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
          { method: "POST", body: formData, signal: controller.signal },
        );
      } catch {
        if (controller.signal.aborted) {
          throw new Error(
            "Photo upload timed out after 45 seconds. Check your connection and try again.",
          );
        }
        throw new Error(
          "Photo upload failed. Check your internet connection and try again.",
        );
      } finally {
        clearTimeout(timeoutId);
      }

      const uploadPayload = (await uploadResponse
        .json()
        .catch(() => null)) as CloudinaryUploadResponse | null;
      if (
        !uploadResponse.ok ||
        typeof uploadPayload?.secure_url !== "string" ||
        typeof uploadPayload.public_id !== "string"
      ) {
        throw new Error(
          uploadPayload?.error?.message ??
            "Photo upload failed. Check your internet connection and try again.",
        );
      }

      onError?.(null);
      await onUploaded({
        url: uploadPayload.secure_url,
        handle: uploadPayload.public_id,
        capturedLat: position.latitude,
        capturedLng: position.longitude,
        capturedAt,
        gpsAccuracyMeters: position.gpsAccuracyMeters,
        gpsAltitudeMeters: position.gpsAltitudeMeters,
        gpsSpeedMps: position.gpsSpeedMps,
      });
    } catch (error) {
      reportError(
        error instanceof Error && error.message.trim().length > 0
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
        className={cn("min-h-11 max-w-full", className)}
        disabled={isBusy || !accessToken}
        aria-busy={uploading || undefined}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Camera className="size-4" aria-hidden="true" />
        )}
        <span>{uploading ? workingLabel : label}</span>
      </Button>
    </>
  );
}
