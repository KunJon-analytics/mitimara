"use client";

import { LocateFixed, MapPin, MapPinOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useCurrentLocation from "@/components/providers/location-provider";
import { getGeolocationStatus } from "@/lib/location/status";
import { cn } from "@/lib/utils";

type LocationErrorCardProps = Omit<
  React.ComponentProps<"section">,
  "children"
> & {
  error?: string;
};

const LocationErrorCard = ({
  className,
  error,
  ...props
}: LocationErrorCardProps) => {
  const { state, retry } = useCurrentLocation();
  const status = getGeolocationStatus({
    loading: state.loading,
    latitude: state.latitude,
    longitude: state.longitude,
    error: state.error,
  });
  const errorDetail = error?.trim();

  if (status.status === "loading") {
    return (
      <section
        role="status"
        aria-label={status.title}
        className={cn(
          "flex w-full max-w-md flex-col gap-4 rounded-sm border border-border bg-card p-5 text-card-foreground",
          className,
        )}
        {...props}
      >
        <div className="flex items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-muted text-info"
            aria-hidden="true"
          >
            <MapPin className="h-5 w-5 animate-pulse motion-reduce:animate-none" />
          </span>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
              {status.title}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {status.description}
            </p>
          </div>
        </div>
        <div className="space-y-2" aria-hidden="true">
          <Skeleton className="h-3 w-full rounded-sm" />
          <Skeleton className="h-3 w-2/3 rounded-sm" />
        </div>
      </section>
    );
  }

  if (status.status === "ready") {
    return null;
  }

  const showErrorDetail =
    Boolean(errorDetail) && errorDetail !== state.error?.message;

  return (
    <section
      role="alert"
      className={cn(
        "flex w-full max-w-md flex-col gap-4 rounded-sm border border-destructive/40 bg-card p-5 text-card-foreground",
        className,
      )}
      {...props}
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-destructive/40 bg-destructive/10 text-destructive"
          aria-hidden="true"
        >
          <MapPinOff className="h-5 w-5" />
        </span>
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
            {status.title}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {status.description}
          </p>
          {showErrorDetail ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {errorDetail}
            </p>
          ) : null}
        </div>
      </div>
      {status.retryable ? (
        <Button
          type="button"
          variant="outline"
          onClick={retry}
          className="w-full sm:w-auto sm:self-start"
        >
          <LocateFixed className="h-4 w-4" aria-hidden="true" />
          Retry Location
        </Button>
      ) : null}
    </section>
  );
};

export default LocationErrorCard;
