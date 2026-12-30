"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Crosshair,
  LocateFixed,
  MapPinOff,
  XCircle,
} from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { submitLocalVerification } from "@/actions/tree/submit-local-verification";
import CameraCaptureButton from "@/components/app/camera-capture-button";
import { LoadingAnimation } from "@/components/common/loading-animation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  epochEconomyConfig,
  epochShareWeights,
  operationalPointsConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import { useWalkingLocation } from "@/hooks/use-walking-location";
import { formatCaptureServerError } from "@/lib/media/upload-errors";
import { computeEffectiveStake } from "@/lib/trees/rules/trust";
import type { ProfileData } from "@/lib/validations/profile";
import {
  localVerificationSubmissionSchema,
  type NearbyTreeReturnType,
  type VerifyTreePhoto,
} from "@/lib/validations/tree";
import { calculateDistance, cn } from "@/lib/utils";
import TreeModalContainer from "./tree-modal-container";

export type VerifyTreeFieldErrors = Partial<
  Record<"photo" | "isAuthentic" | "url" | "additionalInfo" | "form", string>
>;

type VerifyTreeFormProps = {
  nearbyTree: NonNullable<NearbyTreeReturnType>;
  accessToken: string;
  sessionId: string;
  profile: NonNullable<ProfileData>;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  isRefining?: boolean;
  onRefreshLocation?: (mode?: "balanced" | "precise") => void;
  onRecordPosition?: (coords: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
  }) => void;
};

const VerifyTreeForm = ({
  nearbyTree,
  accessToken,
  sessionId,
  profile,
  latitude,
  longitude,
  accuracy,
  isRefining = false,
  onRefreshLocation,
  onRecordPosition,
}: VerifyTreeFormProps) => {
  const queryClient = useQueryClient();
  const [isAuthentic, setIsAuthentic] = useState<boolean | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [photo, setPhoto] = useState<VerifyTreePhoto | null>(null);
  const [fieldErrors, setFieldErrors] = useState<VerifyTreeFieldErrors>({});
  const [isSubmitting, startTransition] = useTransition();
  const [liveDistanceEnabled, setLiveDistanceEnabled] = useState(false);

  const maxMeters = verificationV2Config.maxPhysicalVerifyMeters;
  const distanceMeters =
    calculateDistance(
      latitude,
      longitude,
      nearbyTree.latitude,
      nearbyTree.longitude,
    ) * 1000;
  const withinRadius = distanceMeters <= maxMeters;
  const milestone = nearbyTree.milestones?.[0] ?? null;
  const stake = computeEffectiveStake(
    trustTierConfig.baseStakes.LOCAL_VERIFY,
    profile.trustTier,
  );
  const isLocalBounty = nearbyTree.localBounty !== null;

  const {
    isPausedInBackground: isWalkingPaused,
    stopReason: walkingStopReason,
    error: walkingError,
  } = useWalkingLocation({
    enabled: liveDistanceEnabled && !withinRadius,
    targetLatitude: nearbyTree.latitude,
    targetLongitude: nearbyTree.longitude,
    onPosition: (coords) => {
      onRecordPosition?.(coords);
    },
    onAutoStop: () => {
      setLiveDistanceEnabled(false);
    },
  });

  function clearError(field: keyof VerifyTreeFieldErrors) {
    setFieldErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }

  function handlePhotoError(message: string | null) {
    if (message) {
      setFieldErrors((previous) => ({ ...previous, photo: message }));
      return;
    }
    clearError("photo");
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const nextErrors: VerifyTreeFieldErrors = {};
    if (!photo) {
      nextErrors.photo = "Take a fresh photo of the tree.";
    }
    if (isAuthentic === null) {
      nextErrors.isAuthentic = "Choose Real tree or Fake or wrong spot.";
    }
    if (!withinRadius) {
      nextErrors.form = `Move within ${maxMeters} m of the tree before submitting. You are ${Math.round(distanceMeters)} m away.`;
    }
    if (!milestone) {
      nextErrors.form = "This tree has no check open right now.";
    }

    const validatedFields = localVerificationSubmissionSchema.safeParse({
      accessToken,
      milestoneId: milestone?.id ?? "",
      latitude,
      longitude,
      isAuthentic,
      mediaUrl: photo?.url ?? "",
      mediaHandle: photo?.handle ?? "",
      capturedLat: photo?.capturedLat ?? 0,
      capturedLng: photo?.capturedLng ?? 0,
      capturedAt: photo?.capturedAt ?? "",
      additionalInfo: additionalInfo.trim() ? additionalInfo.trim() : undefined,
      videoUrl: videoUrl.trim() ? videoUrl.trim() : undefined,
    });

    if (!validatedFields.success) {
      for (const issue of validatedFields.error.issues) {
        const field = issue.path[0];
        if (field === "isAuthentic" && !nextErrors.isAuthentic) {
          nextErrors.isAuthentic = "Choose Real tree or Fake or wrong spot.";
        } else if (field === "videoUrl" && !nextErrors.url) {
          nextErrors.url =
            issue.message === "Invalid YouTube URL"
              ? "Enter a valid YouTube URL, or leave this field blank."
              : "Enter a valid URL, or leave this field blank.";
        } else if (field === "additionalInfo" && !nextErrors.additionalInfo) {
          nextErrors.additionalInfo = issue.message;
        } else if (
          (field === "mediaUrl" ||
            field === "mediaHandle" ||
            field === "capturedAt") &&
          !nextErrors.photo
        ) {
          nextErrors.photo = "Take a fresh photo of the tree.";
        } else if (!nextErrors.form && field !== "videoUrl") {
          nextErrors.form = issue.message;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0 || !validatedFields.success) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    const payload = validatedFields.data;

    startTransition(async () => {
      const result = await submitLocalVerification(payload);

      if (result.success) {
        toast.success("Check submitted", {
          description: result.settled
            ? "Enough neighbors agreed, so this check is complete."
            : "Thank you for helping confirm this tree.",
        });
        setIsAuthentic(null);
        setVideoUrl("");
        setAdditionalInfo("");
        setPhoto(null);
      } else {
        const failure = "failure" in result ? result.failure : undefined;
        const message = formatCaptureServerError({
          failure,
          message: result.error,
        });
        setFieldErrors((previous) => ({ ...previous, form: message }));
        toast.error("Check not submitted", {
          description: message,
        });
      }

      queryClient.invalidateQueries({ queryKey: ["nearby-tree"] });
      queryClient.invalidateQueries({ queryKey: ["profile", sessionId] });
      queryClient.invalidateQueries({ queryKey: ["my-trees"] });
    });
  };

  return (
    <div className="space-y-4">
      <TreeModalContainer nearbyTree={nearbyTree} />

      <section
        aria-labelledby="tree-verification-form-heading"
        className="rounded-sm border border-border bg-card p-4 text-card-foreground sm:p-5"
      >
        <div className="space-y-1.5">
          <h2
            id="tree-verification-form-heading"
            className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground"
          >
            Submit Local Check
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Set aside{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {stake} operational points
            </span>{" "}
            (your trust level sets the exact amount). If your check agrees with
            other neighbors, you get your points back,{" "}
            <span className="font-semibold tabular-nums text-foreground">
              +{operationalPointsConfig.verifyRefill} point
            </span>
            , and{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {isLocalBounty
                ? "a share of the Local Bounty pool"
                : `${epochShareWeights.localVerify} check shares`}
            </span>
            {isLocalBounty
              ? "."
              : ` for the ${epochEconomyConfig.epochDurationDays}-day payout cycle.`}
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-sm border px-3 py-2.5 text-sm",
              withinRadius
                ? "border-success/40 bg-success/10 text-success"
                : "border-destructive/40 bg-destructive/10 text-destructive",
            )}
          >
            <span className="flex min-w-0 items-center gap-2 font-medium">
              {withinRadius ? (
                <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <MapPinOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="tabular-nums">
                {withinRadius
                  ? `You are within ${maxMeters} m of the tree`
                  : `Too far away. Move within ${maxMeters} m`}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {accuracy !== null &&
              accuracy !== undefined &&
              Number.isFinite(accuracy) ? (
                <span className="whitespace-nowrap font-mono text-xs tabular-nums">
                  ±{Math.round(accuracy)} m
                </span>
              ) : null}
              <span className="whitespace-nowrap font-mono text-xs tabular-nums">
                {Math.round(distanceMeters)} m away
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 gap-1.5 text-foreground"
                onClick={() => onRefreshLocation?.("precise")}
                disabled={isRefining}
              >
                <LocateFixed className="h-4 w-4" aria-hidden="true" />
                Refresh GPS
              </Button>
            </div>
          </div>

          {!withinRadius ||
          isWalkingPaused ||
          walkingStopReason !== null ||
          walkingError ? (
            <div className="flex flex-wrap items-center gap-2">
              {!withinRadius ? (
                <Button
                  type="button"
                  variant={liveDistanceEnabled ? "default" : "outline"}
                  size="sm"
                  aria-pressed={liveDistanceEnabled}
                  className="min-h-9 gap-1.5"
                  onClick={() => {
                    setLiveDistanceEnabled((previous) => !previous);
                  }}
                >
                  <Crosshair className="h-4 w-4" aria-hidden="true" />
                  Live distance
                </Button>
              ) : null}
              {isWalkingPaused ? (
                <span role="status" className="text-xs text-muted-foreground">
                  Paused in background
                </span>
              ) : null}
              {walkingStopReason === "arrived" ? (
                <span role="status" className="text-xs text-muted-foreground">
                  Auto-stopped within 120 m
                </span>
              ) : null}
              {walkingStopReason === "timeout" ? (
                <span role="status" className="text-xs text-muted-foreground">
                  Auto-stopped after 3 min
                </span>
              ) : null}
              {walkingError ? (
                <span role="alert" className="text-xs text-destructive">
                  {walkingError}
                </span>
              ) : null}
            </div>
          ) : null}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium leading-none">
              Is this a real tree?
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={isAuthentic === true ? "success" : "outline"}
                aria-pressed={isAuthentic === true}
                disabled={isSubmitting}
                className={cn(
                  "min-h-11 w-full",
                  isAuthentic === true ? "border-success" : "border-border",
                )}
                onClick={() => {
                  setIsAuthentic(true);
                  clearError("isAuthentic");
                }}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Real tree
              </Button>
              <Button
                type="button"
                variant={isAuthentic === false ? "destructive" : "outline"}
                aria-pressed={isAuthentic === false}
                disabled={isSubmitting}
                className={cn(
                  "min-h-11 w-full",
                  isAuthentic === false
                    ? "border-destructive"
                    : "border-border",
                )}
                onClick={() => {
                  setIsAuthentic(false);
                  clearError("isAuthentic");
                }}
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                Fake or wrong spot
              </Button>
            </div>
            {fieldErrors?.isAuthentic ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {fieldErrors.isAuthentic}
              </p>
            ) : null}
          </fieldset>

          <div className="space-y-2">
            <p className="text-sm font-medium leading-none text-foreground">
              Fresh Photo
            </p>
            {photo ? (
              <div className="space-y-2">
                <div className="overflow-hidden rounded-sm border border-border bg-muted/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt="Fresh photo of the tree"
                    className="max-h-64 w-full bg-muted/40 object-contain"
                  />
                </div>
                <CameraCaptureButton
                  treeId={nearbyTree.id}
                  purpose="verification"
                  accessToken={accessToken}
                  label="Retake Photo"
                  workingLabel="Uploading Photo..."
                  variant="outline"
                  className="w-full sm:w-auto"
                  disabled={isSubmitting}
                  onError={handlePhotoError}
                  onUploaded={async (uploaded) => {
                    onRecordPosition?.({
                      latitude: uploaded.capturedLat,
                      longitude: uploaded.capturedLng,
                    });
                    setPhoto(uploaded);
                    clearError("photo");
                    toast.success("Verification photo captured");
                  }}
                />
              </div>
            ) : (
              <CameraCaptureButton
                treeId={nearbyTree.id}
                purpose="verification"
                accessToken={accessToken}
                label="Take Fresh Photo"
                workingLabel="Uploading Photo..."
                variant="outline"
                className="w-full sm:w-auto"
                disabled={isSubmitting}
                onError={handlePhotoError}
                onUploaded={async (uploaded) => {
                  onRecordPosition?.({
                    latitude: uploaded.capturedLat,
                    longitude: uploaded.capturedLng,
                  });
                  setPhoto(uploaded);
                  clearError("photo");
                  toast.success("Verification photo captured");
                }}
              />
            )}
            {fieldErrors?.photo ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {fieldErrors.photo}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Use your camera on site, within {maxMeters} m of the tree.
                Photos up to 8 MB work.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="videoUrl">YouTube Video Link (Optional)</Label>
            <Input
              id="videoUrl"
              disabled={isSubmitting}
              type="url"
              inputMode="url"
              placeholder="https://www.youtube.com/watch?v=..."
              value={videoUrl}
              aria-invalid={fieldErrors?.url ? true : undefined}
              aria-describedby={fieldErrors?.url ? "url-error" : undefined}
              onChange={(e) => {
                setVideoUrl(e.target.value);
                clearError("url");
              }}
            />
            {fieldErrors?.url ? (
              <p
                id="url-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {fieldErrors.url}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Add a YouTube link if you took a video of the tree.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="additionalInfo">
                Additional Notes (Optional)
              </Label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {additionalInfo.length}/200
              </span>
            </div>
            <Textarea
              id="additionalInfo"
              placeholder="Share anything else you noticed about the tree..."
              value={additionalInfo}
              maxLength={200}
              disabled={isSubmitting}
              aria-invalid={fieldErrors?.additionalInfo ? true : undefined}
              aria-describedby={
                fieldErrors?.additionalInfo ? "additional-info-error" : undefined
              }
              onChange={(e) => {
                setAdditionalInfo(e.target.value);
                clearError("additionalInfo");
              }}
            />
            {fieldErrors?.additionalInfo ? (
              <p
                id="additional-info-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {fieldErrors.additionalInfo}
              </p>
            ) : null}
          </div>

          {fieldErrors?.form ? (
            <div
              role="alert"
              className="rounded-sm border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive"
            >
              {fieldErrors.form}
            </div>
          ) : null}

          <Button
            className="min-h-11 w-full"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <LoadingAnimation />
                Submitting your check...
              </>
            ) : (
              "Submit Tree Check"
            )}
          </Button>
        </form>
      </section>
    </div>
  );
};

export default VerifyTreeForm;
