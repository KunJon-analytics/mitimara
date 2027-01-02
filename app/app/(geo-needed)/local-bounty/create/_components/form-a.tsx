"use client";

import { useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Circle, Hexagon, LocateFixed, MapPin, RotateCcw } from "lucide-react";

import {
  DynamicBountyTerritorySelector,
  DynamicMapWithRadius,
} from "@/components/map/dynamic-maps";
import type { BountyTerritorySelection } from "@/components/map/bounty-territory-selector";
import useCurrentLocation from "@/components/providers/location-provider";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { GroveSummary } from "@/lib/groves/types";
import {
  buildGroveTerritoryPrefill,
  normalizeGroveCoverageCells,
} from "@/lib/groves/territory-prefill";
import { formASchema } from "@/lib/validations/local-bounty/create";
import { zodFormResolver } from "@/lib/zod-form-resolver";
import useBountyForm, {
  applyGroveSelectionToFormState,
  type BountyTerritoryMode,
} from "./bounty-form-context";

type FormAProps = {
  groves?: GroveSummary[];
  isGrovesLoading?: boolean;
  grovesError?: boolean;
};

export function FormA({
  groves = [],
  isGrovesLoading = false,
  grovesError = false,
}: FormAProps) {
  const {
    formState,
    setFormState,
    setFormStep,
    hasLocation,
    refreshCenterFromGps,
    isRefining,
  } = useBountyForm();
  const {
    accessToken,
    centerLatitude,
    centerLongitude,
    radius,
    territoryMode,
    selectedH3Cells,
    selectedGroveId,
  } = formState;
  const {
    state: { latitude: gpsLatitude, longitude: gpsLongitude },
  } = useCurrentLocation();
  const isHexMode = territoryMode === "h3";
  const selectedGrove = useMemo(
    () => groves.find((grove) => grove.id === selectedGroveId) ?? null,
    [groves, selectedGroveId],
  );
  const selectedGrovePrefill = useMemo(
    () => (selectedGrove ? buildGroveTerritoryPrefill(selectedGrove) : null),
    [selectedGrove],
  );
  const groveCells = useMemo(
    () =>
      selectedGrove ? normalizeGroveCoverageCells(selectedGrove.h3Coverage) : [],
    [selectedGrove],
  );
  const groveCellSet = useMemo(() => new Set(groveCells), [groveCells]);
  const selectedCellSet = useMemo(
    () => new Set(selectedH3Cells),
    [selectedH3Cells],
  );
  const hasGroveCoverage = groveCells.length > 0;
  const hasAllGroveCells =
    hasGroveCoverage && groveCells.every((cell) => selectedCellSet.has(cell));
  const selectedGroveCellCount = hasGroveCoverage
    ? groveCells.filter((cell) => selectedCellSet.has(cell)).length
    : 0;
  const outsideGroveCells =
    hasGroveCoverage && isHexMode
      ? selectedH3Cells.filter((cell) => !groveCellSet.has(cell))
      : [];
  const showUseAllGroveCells = hasGroveCoverage && isHexMode && !hasAllGroveCells;
  const selectorCenter =
    selectedGrovePrefill && isHexMode
      ? {
          lat: selectedGrovePrefill.centerLatitude,
          lng: selectedGrovePrefill.centerLongitude,
        }
      : {
          lat: gpsLatitude ?? centerLatitude,
          lng: gpsLongitude ?? centerLongitude,
        };

  const form = useForm<z.infer<typeof formASchema>>({
    resolver: zodFormResolver(formASchema),
    defaultValues: {
      accessToken,
      centerLatitude,
      centerLongitude,
      radius,
    },
  });

  useEffect(() => {
    if (accessToken) {
      form.setValue("accessToken", accessToken);
    }
  }, [accessToken, form]);

  useEffect(() => {
    if (!hasLocation) return;
    form.setValue("centerLatitude", centerLatitude);
    form.setValue("centerLongitude", centerLongitude);
  }, [hasLocation, centerLatitude, centerLongitude, form]);

  useEffect(() => {
    form.setValue("radius", radius);
  }, [radius, form]);

  const handleTerritoryModeChange = useCallback(
    (value: string) => {
      if (value !== "circle" && value !== "h3") return;
      const nextMode: BountyTerritoryMode = value;
      setFormState((prevState) => ({
        ...prevState,
        territoryMode: nextMode,
        ...(nextMode === "circle"
          ? {
              selectedH3Cells: [],
              boundaryGeoJson: null,
              centerLatitude: gpsLatitude ?? prevState.centerLatitude,
              centerLongitude: gpsLongitude ?? prevState.centerLongitude,
            }
          : {}),
      }));
    },
    [gpsLatitude, gpsLongitude, setFormState],
  );

  const handleGroveChange = useCallback(
    (value: string) => {
      const nextGrove =
        value === "none"
          ? null
          : (groves.find((grove) => grove.id === value) ?? null);
      const prefill = nextGrove
        ? buildGroveTerritoryPrefill(nextGrove)
        : null;
      setFormState((prevState) =>
        applyGroveSelectionToFormState(prevState, nextGrove),
      );
      if (prefill) {
        form.setValue("centerLatitude", prefill.centerLatitude);
        form.setValue("centerLongitude", prefill.centerLongitude);
        form.setValue("radius", prefill.radius);
      }
    },
    [form, groves, setFormState],
  );

  const handleUseAllGroveCells = useCallback(() => {
    if (!selectedGrove) return;
    const prefill = buildGroveTerritoryPrefill(selectedGrove);
    if (!prefill) return;
    setFormState((prevState) =>
      applyGroveSelectionToFormState(prevState, selectedGrove),
    );
    form.setValue("centerLatitude", prefill.centerLatitude);
    form.setValue("centerLongitude", prefill.centerLongitude);
    form.setValue("radius", prefill.radius);
  }, [form, selectedGrove, setFormState]);

  const handleTerritorySelection = useCallback(
    (selection: BountyTerritorySelection) => {
      setFormState((prevState) => ({
        ...prevState,
        selectedH3Cells: selection.selectedH3Cells,
        boundaryGeoJson: selection.boundaryGeoJson,
        centerLatitude: selection.centerLatitude,
        centerLongitude: selection.centerLongitude,
        radius: selection.radius,
      }));
      form.setValue("centerLatitude", selection.centerLatitude);
      form.setValue("centerLongitude", selection.centerLongitude);
      form.setValue("radius", selection.radius);
    },
    [form, setFormState],
  );

  function onSubmit(values: z.infer<typeof formASchema>) {
    if (isHexMode && selectedH3Cells.length < 1) {
      form.setError("radius", {
        message: "Select at least one hex for the territory boundary.",
      });
      return;
    }
    if (isHexMode && outsideGroveCells.length > 0) {
      form.setError("radius", {
        message: "All selected hexes must fall within your Grove's territory.",
      });
      return;
    }
    setFormState((prevState) => ({
      ...prevState,
      ...values,
      territoryMode,
      ...(isHexMode
        ? {
            selectedH3Cells,
            boundaryGeoJson: prevState.boundaryGeoJson,
            centerLatitude: prevState.centerLatitude,
            centerLongitude: prevState.centerLongitude,
            radius: prevState.radius,
          }
        : { selectedH3Cells: [], boundaryGeoJson: null }),
    }));
    setFormStep("information");
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
        <Field>
          <FieldLabel htmlFor="bounty-grove-select">
            Link to a Grove (optional)
          </FieldLabel>
          <Select
            value={selectedGroveId ?? "none"}
            onValueChange={handleGroveChange}
            disabled={isGrovesLoading}
          >
            <SelectTrigger id="bounty-grove-select" className="min-h-11">
              <SelectValue
                placeholder={
                  isGrovesLoading ? "Loading your Groves..." : "No linked Grove"
                }
              />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="none">No linked Grove</SelectItem>
                {groves.map((grove) => {
                  const cellCount = grove.h3Coverage.length;
                  return (
                    <SelectItem key={grove.id} value={grove.id}>
                      {grove.name} · {cellCount}{" "}
                      {cellCount === 1 ? "coverage cell" : "coverage cells"}
                    </SelectItem>
                  );
                })}
              </SelectGroup>
            </SelectContent>
          </Select>
          {grovesError ? (
            <p role="alert" className="text-xs text-destructive">
              Could not load your Groves. You can still create a Local Bounty
              without linking one.
            </p>
          ) : !isGrovesLoading && groves.length === 0 ? (
            <FieldDescription>
              You do not own any Groves yet.{" "}
              <Link
                href="/app/groves/create"
                className="font-medium text-foreground underline underline-offset-2"
              >
                Create a Grove
              </Link>{" "}
              or leave this Local Bounty unlinked.
            </FieldDescription>
          ) : selectedGrove ? (
            <FieldDescription>
              Linked to{" "}
              <span className="font-medium text-foreground">
                {selectedGrove.name}
              </span>{" "}
              ({selectedGrove.h3Coverage.length}{" "}
              {selectedGrove.h3Coverage.length === 1
                ? "grid cell"
                : "grid cells"}
              ). Bounty grid cells must stay inside this Grove&apos;s territory.
            </FieldDescription>
          ) : (
            <FieldDescription>
              Link this Local Bounty to one of your Groves to keep it in the
              Grove&apos;s ledger and prefill its territory.
            </FieldDescription>
          )}
        </Field>

        <div className="flex flex-col gap-2">
          <p
            id="territory-mode-label"
            className="text-sm font-medium text-foreground"
          >
            Territory shape
          </p>
          <SegmentedControl
            aria-labelledby="territory-mode-label"
            value={territoryMode}
            onValueChange={handleTerritoryModeChange}
            className="w-full sm:w-auto"
          >
            <SegmentedControlItem value="circle" className="min-h-11">
              <Circle className="size-4" aria-hidden="true" />
              Circle radius
            </SegmentedControlItem>
            <SegmentedControlItem value="h3" className="min-h-11">
              <Hexagon className="size-4" aria-hidden="true" />
              Grid-cell territory
            </SegmentedControlItem>
          </SegmentedControl>
        </div>

        {hasLocation ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <MapPin
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="font-medium leading-snug text-foreground">
                  Local Bounty Center
                </p>
                <p className="font-mono text-xs tabular-nums text-muted-foreground">
                  {centerLatitude.toFixed(6)}, {centerLongitude.toFixed(6)}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {isHexMode
                    ? "Your selected grid cells define this Local Bounty's territory around your current GPS location."
                    : "Your current GPS location is the center of this Local Bounty. It cannot be changed after creation."}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 shrink-0 gap-1.5"
                onClick={refreshCenterFromGps}
                disabled={isRefining}
              >
                <LocateFixed className="size-4" aria-hidden="true" />
                Refresh GPS
              </Button>
            </div>
            {isHexMode ? (
              <>
                <DynamicBountyTerritorySelector
                  center={selectorCenter}
                  selectedCells={selectedH3Cells}
                  onSelectionChange={handleTerritorySelection}
                />
                {hasGroveCoverage ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      {selectedGroveCellCount} of {groveCells.length} Grove{" "}
                      {groveCells.length === 1 ? "cell" : "cells"} selected
                      {selectedH3Cells.length > selectedGroveCellCount
                        ? ` · ${selectedH3Cells.length - selectedGroveCellCount} outside Grove`
                        : ""}
                    </span>
                    {showUseAllGroveCells ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 shrink-0 gap-1.5"
                        onClick={handleUseAllGroveCells}
                      >
                        <RotateCcw className="size-4" aria-hidden="true" />
                        Use all Grove cells
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {selectedH3Cells.length < 1 ? (
                  <p role="alert" className="text-xs text-destructive">
                    Select at least one grid cell to continue.
                  </p>
                ) : null}
                {outsideGroveCells.length > 0 ? (
                  <p role="alert" className="text-xs text-destructive">
                    All selected grid cells must fall within{" "}
                    {selectedGrove?.name ?? "your Grove"}&apos;s territory.
                  </p>
                ) : null}
              </>
            ) : (
              <DynamicMapWithRadius
                center={{ lat: centerLatitude, lng: centerLongitude }}
                radius={radius}
              />
            )}
          </div>
        ) : (
          <div
            role="status"
            className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground"
          >
            Waiting for your GPS location to set the Local Bounty center.
          </div>
        )}

        {!isHexMode ? (
          <FormField
            control={form.control}
            name="radius"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Radius (km)</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min={0.1}
                    step="0.1"
                    className="min-h-11"
                    {...field}
                    onChange={(e) => {
                      const parsedValue = Number.parseFloat(e.target.value);
                      const value = Number.isNaN(parsedValue) ? 0 : parsedValue;

                      field.onChange(value);
                      setFormState((prevForm) => ({
                        ...prevForm,
                        radius: value,
                      }));
                    }}
                  />
                </FormControl>
                <FormDescription>
                  Trees planted within this distance of the Local Bounty center
                  count toward this Local Bounty.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="submit"
            className="min-h-11 w-full sm:w-auto"
            disabled={
              !hasLocation ||
              (isHexMode && selectedH3Cells.length < 1) ||
              (isHexMode && outsideGroveCells.length > 0)
            }
          >
            Next
          </Button>
        </div>
      </form>
    </Form>
  );
}
