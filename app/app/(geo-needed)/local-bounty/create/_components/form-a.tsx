"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { LocateFixed, MapPin } from "lucide-react";

import { DynamicMapWithRadius } from "@/components/map/dynamic-maps";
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
import { formASchema } from "@/lib/validations/local-bounty/create";
import { zodFormResolver } from "@/lib/zod-form-resolver";
import useBountyForm from "./bounty-form-context";

export function FormA() {
  const {
    formState,
    setFormState,
    setFormStep,
    hasLocation,
    refreshCenterFromGps,
    isRefining,
  } = useBountyForm();
  const { accessToken, centerLatitude, centerLongitude, radius } = formState;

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

  function onSubmit(values: z.infer<typeof formASchema>) {
    setFormState((prevState) => {
      return { ...prevState, ...values };
    });
    setFormStep("information");
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
        {hasLocation ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <MapPin
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="flex flex-col min-w-0 flex-1 gap-1">
                <p className="font-medium leading-snug text-foreground">
                  Local Bounty Center
                </p>
                <p className="font-mono text-xs tabular-nums text-muted-foreground">
                  {centerLatitude.toFixed(6)}, {centerLongitude.toFixed(6)}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Your current GPS location is the center of this Local Bounty.
                  It cannot be changed after creation.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 shrink-0 gap-1.5"
                onClick={refreshCenterFromGps}
                disabled={isRefining}
              >
                <LocateFixed className="size-4" aria-hidden="true" />
                Refresh GPS
              </Button>
            </div>
            <DynamicMapWithRadius
              center={{ lat: centerLatitude, lng: centerLongitude }}
              radius={radius}
            />
          </div>
        ) : (
          <div
            role="status"
            className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground"
          >
            Waiting for your GPS location to set the Local Bounty center.
          </div>
        )}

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

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="submit"
            className="min-h-11 w-full sm:w-auto"
            disabled={!hasLocation}
          >
            Next
          </Button>
        </div>
      </form>
    </Form>
  );
}
