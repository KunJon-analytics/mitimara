"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";

import { updateGrove } from "@/actions/grove/update-grove";
import { LoadingAnimation } from "@/components/common/loading-animation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { groveConfig } from "@/config/rules";
import type { GroveDetail } from "@/lib/groves/types";

export function EditGroveForm({
  grove,
  accessToken,
  onSaved,
}: {
  grove: GroveDetail;
  accessToken: string;
  onSaved: () => void;
}) {
  const [name, setName] = useState(grove.name);
  const [orgName, setOrgName] = useState(grove.orgName ?? "");
  const [description, setDescription] = useState(grove.description ?? "");
  const [plantingTarget, setPlantingTarget] = useState(
    String(grove.plantingTarget),
  );
  const [isPublicExactPin, setIsPublicExactPin] = useState(
    grove.isPublicExactPin,
  );
  const [isPublic, setIsPublic] = useState(grove.isPublic);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const target = Number.parseInt(plantingTarget, 10);
    if (
      !Number.isFinite(target) ||
      target < groveConfig.minPlantingTarget ||
      target > groveConfig.maxPlantingTarget
    ) {
      setErrorMessage(
        `Planting target must be a whole number between ${groveConfig.minPlantingTarget} and ${groveConfig.maxPlantingTarget}.`,
      );
      return;
    }
    if (name.trim().length === 0) {
      setErrorMessage("Grove name is required.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await updateGrove({
          accessToken,
          slug: grove.slug,
          name: name.trim(),
          orgName: orgName.trim().length > 0 ? orgName.trim() : null,
          description:
            description.trim().length > 0 ? description.trim() : null,
          plantingTarget: target,
          isPublicExactPin,
          isPublic,
        });
        if (result.success) {
          toast.success("Grove details saved");
          onSaved();
        } else {
          setErrorMessage(result.error);
          toast.error(result.error);
        }
      } catch {
        setErrorMessage("Network error. Please try again.");
        toast.error("Network error. Please try again.");
      }
    });
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
          Edit Grove details
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Update public metadata, planting target, and visibility. Private Trees
          always keep H3 Res-9 privacy regardless of these settings.
        </p>
      </div>

      {errorMessage ? (
        <p role="alert" className="text-xs text-destructive">
          {errorMessage}
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-grove-name">Grove name</Label>
            <Input
              id="edit-grove-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              className="min-h-11"
              disabled={isPending}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-grove-org">Organization name</Label>
            <Input
              id="edit-grove-org"
              value={orgName}
              onChange={(event) => setOrgName(event.target.value)}
              maxLength={120}
              className="min-h-11"
              placeholder="Optional"
              disabled={isPending}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="edit-grove-description">Description</Label>
            <span className="text-xs text-muted-foreground tabular-nums">
              {description.length}/2000
            </span>
          </div>
          <Textarea
            id="edit-grove-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
            className="min-h-24"
            disabled={isPending}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-grove-target">Planting target</Label>
            <Input
              id="edit-grove-target"
              type="number"
              min={groveConfig.minPlantingTarget}
              max={groveConfig.maxPlantingTarget}
              step={1}
              value={plantingTarget}
              onChange={(event) => setPlantingTarget(event.target.value)}
              className="min-h-11 tabular-nums"
              disabled={isPending}
            />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3 text-sm">
            <input
              type="checkbox"
              checked={isPublicExactPin}
              onChange={(event) => setIsPublicExactPin(event.target.checked)}
              disabled={isPending}
              className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
            <span className="flex flex-col gap-1">
              <span className="font-medium leading-snug text-foreground">
                Show the Grove center as a public exact pin
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                Planters&apos; private Trees always keep H3 Res-9 privacy.
              </span>
            </span>
          </label>

          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3 text-sm">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(event) => setIsPublic(event.target.checked)}
              disabled={isPending}
              className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
            <span className="flex flex-col gap-1">
              <span className="font-medium leading-snug text-foreground">
                List this Grove publicly
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                When off, only you and Admins can view the Grove dashboard and
                audit pack.
              </span>
            </span>
          </label>
        </div>

        <div>
          <Button type="submit" disabled={isPending} className="min-h-11">
            {isPending ? (
              <>
                <LoadingAnimation />
                <span className="sr-only">Saving Grove...</span>
              </>
            ) : (
              "Save Grove details"
            )}
          </Button>
        </div>
      </form>
    </Card>
  );
}
