"use client";

import { useCallback, useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Circle, Hexagon, LocateFixed, MapPin } from "lucide-react";

import {
  DynamicBountyTerritorySelector,
  DynamicMapWithRadius,
} from "@/components/map/dynamic-maps";
import type { BountyTerritorySelection } from "@/components/map/bounty-territory-selector";
import useCurrentLocation from "@/components/providers/location-provider";
import { Button } from "@/components/ui/button";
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
import { formASchema } from "@/lib/validations/local-bounty/create";
import { zodFormResolver } from "@/lib/zod-form-resolver";
import useBountyForm, { type BountyTerritoryMode } from "./bounty-form-context";

export function FormA() {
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
  } = formState;
  const {
    state: { latitude: gpsLatitude, longitude: gpsLongitude },
  } = useCurrentLocation();
  const isHexMode = territoryMode === "h3";
  const selectorCenter = {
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
              Hex territory (H3)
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
                    ? "Your selected hexes define this Local Bounty's territory around your current GPS location."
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
                {selectedH3Cells.length < 1 ? (
                  <p role="alert" className="text-xs text-destructive">
                    Select at least one hex to continue.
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
              !hasLocation || (isHexMode && selectedH3Cells.length < 1)
            }
          >
            Next
          </Button>
        </div>
      </form>
    </Form>
  );
}
