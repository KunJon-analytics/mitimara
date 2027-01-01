"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { submitLocalVerification } from "@/actions/tree/submit-local-verification";
import CameraCaptureButton, { type CapturedPhoto } from "@/components/app/camera-capture-button";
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
} from "@/config/rules";
import { useWalkingLocation } from "@/hooks/use-walking-location";
import { formatCaptureServerError } from "@/lib/media/upload-errors";
import { resolveMaxPhysicalVerifyMeters } from "@/lib/trees/rules/gps-telemetry";
import { computeEffectiveStake } from "@/lib/trees/rules/trust";
import type { ProfileData } from "@/lib/validations/profile";
import {
  localVerificationSubmissionSchema,
  type NearbyTreeReturnType,
  type VerifyTreePhoto,
} from "@/lib/validations/tree";
import { calculateDistance, cn } from "@/lib/utils";
import TreeModalContainer from "./tree-modal-container";
import { VerifyDistanceBanner } from "./verify-distance-banner";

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
    altitude?: number | null;
    speed?: number | null;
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
  const [liveAltitude, setLiveAltitude] = useState<number | null>(null);
  const [liveSpeed, setLiveSpeed] = useState<number | null>(null);

  const appliedAccuracy = photo?.gpsAccuracyMeters ?? accuracy ?? null;
  const maxMeters = resolveMaxPhysicalVerifyMeters(appliedAccuracy);
  const distanceMeters =
    calculateDistance(latitude, longitude, nearbyTree.latitude, nearbyTree.longitude) * 1000;
  const withinRadius = distanceMeters <= maxMeters;
  const milestone = nearbyTree.milestones?.[0] ?? null;
  const stake = computeEffectiveStake(trustTierConfig.baseStakes.LOCAL_VERIFY, profile.trustTier);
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
      setLiveAltitude(coords.altitude);
      setLiveSpeed(coords.speed);
      onRecordPosition?.(coords);
    },
    onAutoStop: () => setLiveDistanceEnabled(false),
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

  async function handlePhotoUploaded(uploaded: CapturedPhoto) {
    onRecordPosition?.({
      latitude: uploaded.capturedLat,
      longitude: uploaded.capturedLng,
      accuracy: uploaded.gpsAccuracyMeters ?? null,
      altitude: uploaded.gpsAltitudeMeters ?? null,
      speed: uploaded.gpsSpeedMps ?? null,
    });
    setPhoto(uploaded);
    clearError("photo");
    toast.success("Verification photo captured");
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: VerifyTreeFieldErrors = {};
    if (!photo) nextErrors.photo = "Take a fresh photo of the tree.";
    if (isAuthentic === null) {
      nextErrors.isAuthentic = "Choose Real tree or Fake or wrong spot.";
    }
    if (!milestone) {
      nextErrors.form = "This tree has no check open right now.";
    } else if (!withinRadius) {
      nextErrors.form = `Move within ${maxMeters} m of the tree before submitting. You are ${Math.round(distanceMeters)} m away.`;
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
      gpsAccuracyMeters: photo?.gpsAccuracyMeters ?? accuracy ?? undefined,
      gpsAltitudeMeters: photo?.gpsAltitudeMeters ?? liveAltitude ?? undefined,
      gpsSpeedMps: photo?.gpsSpeedMps ?? liveSpeed ?? undefined,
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
          (field === "mediaUrl" || field === "mediaHandle" || field === "capturedAt") &&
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
        const message = formatCaptureServerError({ failure, message: result.error });
        setFieldErrors((previous) => ({ ...previous, form: message }));
        toast.error("Check not submitted", { description: message });
      }
      queryClient.invalidateQueries({ queryKey: ["nearby-tree"] });
      queryClient.invalidateQueries({ queryKey: ["profile", sessionId] });
      queryClient.invalidateQueries({ queryKey: ["my-trees"] });
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <TreeModalContainer nearbyTree={nearbyTree} accessToken={accessToken} />

      <section
        aria-labelledby="tree-verification-form-heading"
        className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5"
      >
        <div className="flex flex-col gap-1.5">
          <h2
            id="tree-verification-form-heading"
            className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground"
          >
            Submit Local Check
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Set aside{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {stake} operational points
            </span>{" "}
            (your trust level sets the exact amount). If your check agrees with other neighbors,
            you get your points back,{" "}
            <span className="font-semibold tabular-nums text-foreground">
              +{operationalPointsConfig.verifyRefill} point
            </span>
            , and{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {isLocalBounty
                ? "a share of the Local Bounty pool"
                : `${epochShareWeights.localVerifyPlanting} check shares (${epochShareWeights.localVerifySurvival} on survival checks)`}
            </span>
            {isLocalBounty
              ? "."
              : ` for the ${epochEconomyConfig.epochDurationDays}-day payout cycle.`}
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col mt-5 gap-4">
          <VerifyDistanceBanner
            withinRadius={withinRadius} maxMeters={maxMeters} accuracy={accuracy}
            distanceMeters={distanceMeters} isRefining={isRefining}
            onRefreshLocation={onRefreshLocation} liveDistanceEnabled={liveDistanceEnabled}
            onToggleLiveDistance={() => setLiveDistanceEnabled((previous) => !previous)}
            isWalkingPaused={isWalkingPaused} walkingStopReason={walkingStopReason}
            walkingError={walkingError}
          />

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium leading-none">Is this a real tree?</legend>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={isAuthentic === true ? "success" : "outline"}
                aria-pressed={isAuthentic === true}
                disabled={isSubmitting}
                className={cn("min-h-11 w-full", isAuthentic === true ? "border-success" : "border-border")}
                onClick={() => {
                  setIsAuthentic(true);
                  clearError("isAuthentic");
                }}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Real tree
              </Button>
              <Button
                type="button"
                variant={isAuthentic === false ? "destructive" : "outline"}
                aria-pressed={isAuthentic === false}
                disabled={isSubmitting}
                className={cn(
                  "min-h-11 w-full",
                  isAuthentic === false ? "border-destructive" : "border-border",
                )}
                onClick={() => {
                  setIsAuthentic(false);
                  clearError("isAuthentic");
                }}
              >
                <XCircle className="size-4" aria-hidden="true" />
                Fake or wrong spot
              </Button>
            </div>
            {fieldErrors?.isAuthentic ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {fieldErrors.isAuthentic}
              </p>
            ) : null}
          </fieldset>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium leading-none text-foreground">Fresh Photo</p>
            {photo ? (
              <div className="flex flex-col gap-2">
                <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt="Fresh photo of the tree"
                    className="max-h-64 w-full bg-muted/40 object-contain"
                  />
                </div>
                <CameraCaptureButton
                  treeId={nearbyTree.id} purpose="verification" accessToken={accessToken}
                  label="Retake Photo" workingLabel="Uploading Photo..." variant="outline"
                  className="w-full sm:w-auto" disabled={isSubmitting}
                  onError={handlePhotoError} onUploaded={handlePhotoUploaded}
                />
              </div>
            ) : (
              <CameraCaptureButton
                treeId={nearbyTree.id} purpose="verification" accessToken={accessToken}
                label="Take Fresh Photo" workingLabel="Uploading Photo..." variant="outline"
                className="w-full sm:w-auto" disabled={isSubmitting}
                onError={handlePhotoError} onUploaded={handlePhotoUploaded}
              />
            )}
            {fieldErrors?.photo ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {fieldErrors.photo}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Use your camera on site, within {maxMeters} m of the tree. Photos up to 8 MB work.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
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
              <p id="url-error" role="alert" className="text-xs font-medium text-destructive">
                {fieldErrors.url}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Add a YouTube link if you took a video of the tree.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="additionalInfo">Additional Notes (Optional)</Label>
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
              aria-describedby={fieldErrors?.additionalInfo ? "additional-info-error" : undefined}
              onChange={(e) => {
                setAdditionalInfo(e.target.value);
                clearError("additionalInfo");
              }}
            />
            {fieldErrors?.additionalInfo ? (
              <p id="additional-info-error" role="alert" className="text-xs font-medium text-destructive">
                {fieldErrors.additionalInfo}
              </p>
            ) : null}
          </div>

          {fieldErrors?.form ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive"
            >
              {fieldErrors.form}
            </div>
          ) : null}

          <Button className="min-h-11 w-full" type="submit" disabled={isSubmitting}>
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
