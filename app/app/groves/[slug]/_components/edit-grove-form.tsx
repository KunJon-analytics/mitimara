"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { getResolution, isValidCell } from "h3-js";
import { Hexagon, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { updateGrove } from "@/actions/grove/update-grove";
import { InfoPopover } from "@/components/app/info-surface";
import { DynamicBountyTerritorySelector } from "@/components/map/dynamic-maps";
import type { BountyTerritorySelection } from "@/components/map/bounty-territory-selector";
import { LoadingAnimation } from "@/components/common/loading-animation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { groveConfig } from "@/config/rules";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import {
  cellsToGeoJsonBoundary,
  computeGeoJsonBoundsSummary,
  getCellsTotalAreaKm2,
} from "@/lib/geo/h3";
import { normalizeGroveCoverageCells } from "@/lib/groves/territory-prefill";
import type { GroveDetail } from "@/lib/groves/types";

type TerritorySelectionState = {
  selectedH3Cells: string[];
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
};

type GroveEditValues = {
  name: string;
  orgName: string;
  description: string;
  plantingTarget: string;
  isPublicExactPin: boolean;
  isPublic: boolean;
  territory: TerritorySelectionState;
};

type FieldErrors = {
  name?: string;
  orgName?: string;
  description?: string;
  plantingTarget?: string;
  territory?: string;
  form?: string;
};

function countLegacyNonRes8Cells(cells: readonly string[]): number {
  let count = 0;
  for (const cell of cells) {
    if (typeof cell !== "string" || !isValidCell(cell)) {
      count += 1;
      continue;
    }
    if (getResolution(cell) !== 8) {
      count += 1;
    }
  }
  return count;
}

function buildInitialTerritory(grove: GroveDetail): TerritorySelectionState {
  const selectedH3Cells = normalizeGroveCoverageCells(grove.h3Coverage);
  let boundaryGeoJson: BountyBoundaryGeoJson | null =
    grove.boundaryGeoJson ?? null;
  if (!boundaryGeoJson && selectedH3Cells.length > 0) {
    try {
      boundaryGeoJson = cellsToGeoJsonBoundary(selectedH3Cells);
    } catch {
      boundaryGeoJson = null;
    }
  }

  let centerLatitude = grove.centerLatitude;
  let centerLongitude = grove.centerLongitude;
  let radius = 0.5;
  if (boundaryGeoJson) {
    try {
      const bounds = computeGeoJsonBoundsSummary(boundaryGeoJson);
      centerLatitude = bounds.centerLatitude;
      centerLongitude = bounds.centerLongitude;
      radius = bounds.radiusKm > 0 ? bounds.radiusKm : 0.5;
    } catch {
      // Keep the stored Grove center when the boundary cannot be summarized.
    }
  }

  return {
    selectedH3Cells,
    boundaryGeoJson,
    centerLatitude,
    centerLongitude,
    radius,
  };
}

function toFormValues(grove: GroveDetail): GroveEditValues {
  return {
    name: grove.name,
    orgName: grove.orgName ?? "",
    description: grove.description ?? "",
    plantingTarget: String(grove.plantingTarget),
    isPublicExactPin: grove.isPublicExactPin,
    isPublic: grove.isPublic,
    territory: buildInitialTerritory(grove),
  };
}

function normalizeValues(values: GroveEditValues): GroveEditValues {
  const parsedTarget = Number.parseInt(values.plantingTarget, 10);
  return {
    ...values,
    name: values.name.trim(),
    orgName: values.orgName.trim(),
    description: values.description.trim(),
    plantingTarget: Number.isFinite(parsedTarget)
      ? String(parsedTarget)
      : values.plantingTarget.trim(),
    territory: {
      ...values.territory,
      selectedH3Cells: normalizeGroveCoverageCells(
        values.territory.selectedH3Cells,
      ),
    },
  };
}

function territorySignature(cells: readonly string[]) {
  return cells.slice().sort().join(",");
}

function groveSyncKey(grove: GroveDetail) {
  return [
    grove.id,
    grove.name,
    grove.orgName ?? "",
    grove.description ?? "",
    grove.plantingTarget,
    grove.isPublicExactPin ? "1" : "0",
    grove.isPublic ? "1" : "0",
    grove.centerLatitude,
    grove.centerLongitude,
    territorySignature(grove.h3Coverage),
    grove.boundaryGeoJson ? JSON.stringify(grove.boundaryGeoJson) : "",
  ].join("|");
}

function valuesEqual(current: GroveEditValues, baseline: GroveEditValues) {
  return (
    current.name === baseline.name &&
    current.orgName === baseline.orgName &&
    current.description === baseline.description &&
    current.plantingTarget === baseline.plantingTarget &&
    current.isPublicExactPin === baseline.isPublicExactPin &&
    current.isPublic === baseline.isPublic &&
    territorySignature(current.territory.selectedH3Cells) ===
      territorySignature(baseline.territory.selectedH3Cells)
  );
}

export function EditGroveForm({
  grove,
  accessToken,
  onSaved,
}: {
  grove: GroveDetail;
  accessToken: string;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<GroveEditValues>(() =>
    toFormValues(grove),
  );
  const [baseline, setBaseline] = useState<GroveEditValues>(() =>
    toFormValues(grove),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isPending, startTransition] = useTransition();

  const normalizedValues = normalizeValues(values);
  const normalizedBaseline = normalizeValues(baseline);
  const isDirty = !valuesEqual(normalizedValues, normalizedBaseline);
  const isTerritoryDirty =
    territorySignature(values.territory.selectedH3Cells) !==
    territorySignature(baseline.territory.selectedH3Cells);

  const currentGroveKey = groveSyncKey(grove);
  const syncedGroveKeyRef = useRef(currentGroveKey);

  useEffect(() => {
    if (currentGroveKey === syncedGroveKeyRef.current) return;
    if (isDirty) return;
    const nextValues = toFormValues(grove);
    syncedGroveKeyRef.current = currentGroveKey;
    queueMicrotask(() => {
      setValues(nextValues);
      setBaseline(nextValues);
      setErrors({});
    });
  }, [currentGroveKey, grove, isDirty]);

  const territoryCellCount = values.territory.selectedH3Cells.length;
  const legacyNonRes8CellCount = countLegacyNonRes8Cells(grove.h3Coverage);
  const territoryAreaKm2 = getCellsTotalAreaKm2(
    values.territory.selectedH3Cells,
  );
  const pickerCenter = {
    lat: grove.centerLatitude,
    lng: grove.centerLongitude,
  };

  const handleTerritoryChange = useCallback(
    (selection: BountyTerritorySelection) => {
      setValues((previous) => ({
        ...previous,
        territory: {
          selectedH3Cells: selection.selectedH3Cells,
          boundaryGeoJson: selection.boundaryGeoJson,
          centerLatitude: selection.centerLatitude,
          centerLongitude: selection.centerLongitude,
          radius: selection.radius,
        },
      }));
      setErrors((previous) => ({ ...previous, territory: undefined }));
    },
    [],
  );

  function handleReset() {
    setValues(baseline);
    setErrors({});
  }

  function validate(): FieldErrors {
    const nextErrors: FieldErrors = {};
    if (values.name.trim().length === 0) {
      nextErrors.name = "Grove name is required.";
    }
    if (values.territory.selectedH3Cells.length === 0) {
      nextErrors.territory =
        "Select at least one hex for the Grove territory.";
    }
    const target = Number.parseInt(values.plantingTarget, 10);
    if (
      !Number.isFinite(target) ||
      !Number.isInteger(target) ||
      target < groveConfig.minPlantingTarget ||
      target > groveConfig.maxPlantingTarget
    ) {
      nextErrors.plantingTarget = `Planting target must be a whole number between ${groveConfig.minPlantingTarget} and ${groveConfig.maxPlantingTarget}.`;
    }
    return nextErrors;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const normalized = normalizeValues(values);
    const target = Number.parseInt(normalized.plantingTarget, 10);
    startTransition(async () => {
      try {
        const result = await updateGrove({
          accessToken,
          slug: grove.slug,
          name: normalized.name,
          orgName:
            normalized.orgName.length > 0 ? normalized.orgName : null,
          description:
            normalized.description.length > 0
              ? normalized.description
              : null,
          plantingTarget: target,
          isPublicExactPin: normalized.isPublicExactPin,
          isPublic: normalized.isPublic,
          ...(isTerritoryDirty
            ? {
                h3Coverage: normalized.territory.selectedH3Cells,
                boundaryGeoJson: normalized.territory.boundaryGeoJson,
                centerLatitude: normalized.territory.centerLatitude,
                centerLongitude: normalized.territory.centerLongitude,
              }
            : {}),
        });
        if (result.success) {
          const savedValues = isTerritoryDirty
            ? normalized
            : { ...normalized, territory: values.territory };
          setValues(savedValues);
          setBaseline(savedValues);
          setErrors({});
          toast.success("Grove details saved");
          onSaved();
        } else {
          setErrors({ form: result.error });
          toast.error(result.error);
        }
      } catch {
        setErrors({ form: "Network error. Please try again." });
        toast.error("Network error. Please try again.");
      }
    });
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            Grove settings
          </h2>
          <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
            Update public metadata, territory hexes, planting target, and
            visibility. Private Trees always keep an approximate privacy zone
            regardless of these settings.
          </p>
        </div>
        {isDirty ? (
          <span className="text-xs font-medium text-warning">
            Unsaved changes
          </span>
        ) : null}
      </div>

      {errors.form ? (
        <Alert variant="destructive">
          <AlertTitle>Could not save Grove details</AlertTitle>
          <AlertDescription>{errors.form}</AlertDescription>
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor="edit-grove-name">Grove name</FieldLabel>
              <Input
                id="edit-grove-name"
                value={values.name}
                aria-invalid={Boolean(errors.name)}
                onChange={(event) => {
                  const nextName = event.target.value;
                  setValues((previous) => ({ ...previous, name: nextName }));
                  setErrors((previous) => ({
                    ...previous,
                    name: undefined,
                    form: undefined,
                  }));
                }}
                maxLength={120}
                className="min-h-11"
                disabled={isPending}
              />
              <FieldError>{errors.name}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.orgName)}>
              <FieldLabel htmlFor="edit-grove-org">
                Organization name
              </FieldLabel>
              <Input
                id="edit-grove-org"
                value={values.orgName}
                aria-invalid={Boolean(errors.orgName)}
                onChange={(event) => {
                  const nextOrgName = event.target.value;
                  setValues((previous) => ({
                    ...previous,
                    orgName: nextOrgName,
                  }));
                  setErrors((previous) => ({
                    ...previous,
                    orgName: undefined,
                    form: undefined,
                  }));
                }}
                maxLength={120}
                className="min-h-11"
                placeholder="Optional"
                disabled={isPending}
              />
              <FieldError>{errors.orgName}</FieldError>
            </Field>
          </div>

          <Field data-invalid={Boolean(errors.description)}>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="edit-grove-description">
                Description
              </FieldLabel>
              <span className="text-xs text-muted-foreground tabular-nums">
                {values.description.length}/2000
              </span>
            </div>
            <Textarea
              id="edit-grove-description"
              value={values.description}
              aria-invalid={Boolean(errors.description)}
              onChange={(event) => {
                const nextDescription = event.target.value;
                setValues((previous) => ({
                  ...previous,
                  description: nextDescription,
                }));
                setErrors((previous) => ({
                  ...previous,
                  description: undefined,
                  form: undefined,
                }));
              }}
              maxLength={2000}
              className="min-h-24"
              disabled={isPending}
            />
            <FieldError>{errors.description}</FieldError>
          </Field>

          <Field data-invalid={Boolean(errors.plantingTarget)}>
            <FieldLabel htmlFor="edit-grove-target">
              Planting target
            </FieldLabel>
            <Input
              id="edit-grove-target"
              type="number"
              min={groveConfig.minPlantingTarget}
              max={groveConfig.maxPlantingTarget}
              step={1}
              value={values.plantingTarget}
              aria-invalid={Boolean(errors.plantingTarget)}
              onChange={(event) => {
                const nextTarget = event.target.value;
                setValues((previous) => ({
                  ...previous,
                  plantingTarget: nextTarget,
                }));
                setErrors((previous) => ({
                  ...previous,
                  plantingTarget: undefined,
                  form: undefined,
                }));
              }}
              className="min-h-11 tabular-nums sm:max-w-xs"
              disabled={isPending}
            />
            <FieldDescription>
              Whole number between {groveConfig.minPlantingTarget} and{" "}
              {groveConfig.maxPlantingTarget}.
            </FieldDescription>
            <FieldError>{errors.plantingTarget}</FieldError>
          </Field>

          <Field data-invalid={Boolean(errors.territory)}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <FieldTitle>Territory hexes</FieldTitle>
                <InfoPopover
                  label="About Grove territory hexes"
                  title="Territory hexes"
                  align="start"
                >
                  <p>
                    Zoom and select the neighborhood map hexes that define this
                    Grove. Changes only apply after you save.
                  </p>
                </InfoPopover>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                <Hexagon className="size-3.5" aria-hidden="true" />
                {territoryCellCount}{" "}
                {territoryCellCount === 1 ? "hex" : "hexes"} ·{" "}
                {territoryAreaKm2.toFixed(2)} km²
              </span>
            </div>
            <FieldDescription>
              Click hexes on the map to add or remove them from the Grove.
            </FieldDescription>
            {legacyNonRes8CellCount > 0 ? (
              <FieldDescription>
                {legacyNonRes8CellCount}{" "}
                {legacyNonRes8CellCount === 1 ? "stored cell uses" : "stored cells use"}{" "}
                an older resolution and{" "}
                {legacyNonRes8CellCount === 1 ? "was" : "were"} left out. Select
                neighborhood hexes to update this territory.
              </FieldDescription>
            ) : null}
            <DynamicBountyTerritorySelector
              center={pickerCenter}
              selectedCells={values.territory.selectedH3Cells}
              onSelectionChange={handleTerritoryChange}
              autoSeed={legacyNonRes8CellCount === 0}
            />
            <FieldError>{errors.territory}</FieldError>
          </Field>

          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2 rounded-lg border border-border bg-background p-3 text-sm">
              <input
                id="edit-grove-public-exact-pin"
                type="checkbox"
                checked={values.isPublicExactPin}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setValues((previous) => ({
                    ...previous,
                    isPublicExactPin: checked,
                  }));
                }}
                disabled={isPending}
                className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
              <Label
                htmlFor="edit-grove-public-exact-pin"
                className="flex cursor-pointer flex-col items-start gap-1 font-normal"
              >
                <span className="font-medium leading-snug text-foreground">
                  Show the Grove center as a public exact pin
                </span>
                <span className="text-xs leading-relaxed text-muted-foreground">
                  Planters&apos; private Trees always keep their approximate
                  privacy zone.
                </span>
              </Label>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-border bg-background p-3 text-sm">
              <input
                id="edit-grove-public-listing"
                type="checkbox"
                checked={values.isPublic}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setValues((previous) => ({
                    ...previous,
                    isPublic: checked,
                  }));
                }}
                disabled={isPending}
                className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
              <Label
                htmlFor="edit-grove-public-listing"
                className="flex cursor-pointer flex-col items-start gap-1 font-normal"
              >
                <span className="font-medium leading-snug text-foreground">
                  List this Grove publicly
                </span>
                <span className="text-xs leading-relaxed text-muted-foreground">
                  When off, only you and Admins can view the Grove dashboard,
                  audit pack, and embed widget.
                </span>
              </Label>
            </div>
          </div>
        </FieldGroup>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={handleReset}
            disabled={!isDirty || isPending}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Reset changes
          </Button>
          <Button
            type="submit"
            disabled={isPending || !isDirty}
            className="min-h-11"
          >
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
