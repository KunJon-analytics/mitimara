"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { submitVerification } from "@/actions/tree/submit-verification";
import useCurrentLocation from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import { treeLogicConfig } from "@/config/rules";
import useFindNearbyTree from "@/hooks/queries/use-find-nearby-tree";
import useProfile from "@/hooks/queries/use-profile";
import {
  treeVerificationSchema,
  type VerifyTreeFormState,
} from "@/lib/validations/tree";
import InsufficientPoints from "../../_components/insufficient-points";
import LocationErrorCard from "../../_components/location-error-card";
import { LoadingSkeleton } from "./loading";
import NoNearbyTree from "./no-nearby-tree";
import VerifyTreeForm, {
  type VerifyTreeFieldErrors,
} from "./verify-tree-form";

const defaultFormState: VerifyTreeFormState = {
  additionalInfo: "",
  isAuthentic: null,
  videoUrl: "",
  code: "",
};

export default function VerifyTreeClient() {
  const [formState, setFormState] =
    useState<VerifyTreeFormState>(defaultFormState);
  const [fieldErrors, setFieldErrors] = useState<VerifyTreeFieldErrors>({});
  const [isSubmitting, startTransition] = useTransition();

  const {
    state: { latitude, longitude, error, loading },
  } = useCurrentLocation();

  const queryClient = useQueryClient();

  const {
    accessToken,
    session,
    isPending: isSessionPending,
  } = useCurrentSession();
  const { data: nearbyTree, isLoading: isFetchingData } = useFindNearbyTree({
    accessToken,
    latitude,
    longitude,
  });
  const { data: profile, isLoading: isProfileLoading } = useProfile();

  const userLocated = latitude !== null && longitude !== null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nearbyTree) return;

    const { additionalInfo, isAuthentic, videoUrl, code } = formState;
    const nextErrors: VerifyTreeFieldErrors = {};
    const trimmedCode = code.trim();

    if (!trimmedCode) {
      nextErrors.code = "Enter the Tree Code shown on the Tree Evidence media.";
    }
    if (isAuthentic === null) {
      nextErrors.isAuthentic = "Select Authentic (Real) or Fraudulent (Fake).";
    }

    const validatedFields = treeVerificationSchema.safeParse({
      treeId: nearbyTree.id,
      type: "VIDEO",
      accessToken,
      isAuthentic,
      code: trimmedCode,
      url: videoUrl.trim() ? videoUrl.trim() : undefined,
      additionalInfo: additionalInfo.trim() ? additionalInfo.trim() : undefined,
    });

    if (!validatedFields.success) {
      for (const issue of validatedFields.error.issues) {
        const field = issue.path[0];
        if (field === "code" && !nextErrors.code) {
          nextErrors.code =
            "Enter the Tree Code shown on the Tree Evidence media.";
        } else if (field === "isAuthentic") {
          nextErrors.isAuthentic =
            "Select Authentic (Real) or Fraudulent (Fake).";
        } else if (field === "url") {
          nextErrors.url =
            issue.message === "Invalid YouTube URL"
              ? "Enter a valid YouTube URL, or leave this field blank."
              : "Enter a valid URL, or leave this field blank.";
        } else if (field === "additionalInfo") {
          nextErrors.additionalInfo = issue.message;
        } else if (!nextErrors.form) {
          nextErrors.form = issue.message;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    if (!validatedFields.success) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    const payload = validatedFields.data;

    startTransition(async () => {
      const result = await submitVerification(payload);

      if (result.success) {
        toast.success("Tree Verification submitted", {
          description:
            "Thank you for contributing to the Verification Quorum.",
        });
        setFormState(defaultFormState);
      } else {
        toast.error("Verification not submitted", {
          description: result.error,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["nearby-tree"] });
      queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
      queryClient.invalidateQueries({ queryKey: ["my-trees"] });
      queryClient.invalidateQueries({ queryKey: ["tree-code"] });
    });
  };

  const clearFieldError = (field: keyof VerifyTreeFieldErrors) => {
    setFieldErrors((prevValue) => {
      if (!prevValue[field]) return prevValue;
      const nextValue = { ...prevValue };
      delete nextValue[field];
      return nextValue;
    });
  };

  if (isSessionPending) {
    return <LoadingSkeleton loadingText="Checking your session..." />;
  }

  if (!session.isLoggedIn) {
    return (
      <NoNearbyTree
        title="Sign in to Verify Trees"
        description={`Sign in to inspect nearby Tree Evidence within ${treeLogicConfig.maxVerifierDistance} km and submit Tree Verification.`}
        showAuth={true}
      />
    );
  }

  if (loading) {
    return (
      <LocationErrorCard className="mx-auto w-full max-w-md" />
    );
  }

  if (error) {
    return (
      <LocationErrorCard
        error={error.message}
        className="mx-auto w-full max-w-md"
      />
    );
  }

  if (!userLocated) {
    return <LoadingSkeleton loadingText="Loading your location..." />;
  }

  if (isFetchingData) {
    return <LoadingSkeleton loadingText="Finding nearest Tree..." />;
  }

  if (!nearbyTree) {
    return (
      <NoNearbyTree
        title="No Trees Nearby"
        description={`There are no unverified Trees within ${treeLogicConfig.maxVerifierDistance} km of your location.`}
        showAuth={false}
      />
    );
  }

  if (isProfileLoading) {
    return <LoadingSkeleton loadingText="Checking Ecosystem Points..." />;
  }

  if (!profile || profile.points < treeLogicConfig.minVerifierPoints) {
    return (
      <InsufficientPoints
        bodyText="Verify Trees"
        minPoints={treeLogicConfig.minVerifierPoints}
        pointsBalance={profile?.points || 0}
        title="Insufficient Points"
      />
    );
  }

  return (
    <VerifyTreeForm
      isLoading={isSubmitting}
      handleSubmit={handleSubmit}
      nearbyTree={nearbyTree}
      formState={formState}
      setFormState={setFormState}
      fieldErrors={fieldErrors}
      onClearFieldError={clearFieldError}
    />
  );
}
