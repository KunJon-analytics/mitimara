"use client";

import { Marker } from "react-map-gl/maplibre";
import { TreePalm, User } from "lucide-react";

import type { MapCoordinate } from "@/config/map";
import { cn } from "@/lib/utils";

type MapPinProps = {
  latitude: number;
  longitude: number;
  color?: string;
  colorClassName?: string;
  tipClassName?: string;
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
};

export function MapPin({
  latitude,
  longitude,
  color,
  colorClassName,
  tipClassName,
  label,
  onClick,
  children,
}: MapPinProps) {
  const inner = (
    <span className="flex flex-col items-center">
      <span
        className={cn(
          "flex items-center justify-center rounded-full p-2 text-primary-foreground ring-2 ring-background",
          colorClassName,
        )}
        style={color ? { backgroundColor: color } : undefined}
      >
        {children}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "size-0 border-l-2 border-r-2 border-t-4 border-transparent",
          tipClassName,
        )}
        style={color ? { borderTopColor: color } : undefined}
      />
    </span>
  );

  return (
    <Marker
      latitude={latitude}
      longitude={longitude}
      anchor="bottom"
      onClick={
        onClick
          ? (e) => {
              e.originalEvent?.stopPropagation();
              onClick();
            }
          : undefined
      }
    >
      {onClick ? (
        <button
          type="button"
          aria-label={label}
          className="flex min-h-11 min-w-11 cursor-pointer items-end justify-center rounded-full motion-safe:transition-transform motion-safe:hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {inner}
        </button>
      ) : (
        <div
          role="img"
          aria-label={label}
          className="flex min-h-11 min-w-11 items-end justify-center"
        >
          {inner}
        </div>
      )}
    </Marker>
  );
}

type TreeMarkerProps = {
  tree: MapCoordinate;
  color?: string;
  label?: string;
};

export function TreeMarker({
  tree,
  color,
  label = "Tree location",
}: TreeMarkerProps) {
  return (
    <MapPin
      latitude={tree.latitude}
      longitude={tree.longitude}
      color={color}
      colorClassName={color ? undefined : "bg-primary"}
      tipClassName={color ? undefined : "border-t-primary"}
      label={label}
    >
      <TreePalm className="size-4" aria-hidden="true" />
    </MapPin>
  );
}

type UserMarkerProps = {
  userLocation: MapCoordinate;
  label?: string;
};

export function UserMarker({
  userLocation,
  label = "Your Location",
}: UserMarkerProps) {
  return (
    <MapPin
      latitude={userLocation.latitude}
      longitude={userLocation.longitude}
      colorClassName="bg-pi"
      tipClassName="border-t-pi"
      label={label}
    >
      <User className="size-4" aria-hidden="true" />
    </MapPin>
  );
}
