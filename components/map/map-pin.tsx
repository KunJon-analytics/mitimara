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
    <>
      <div
        className={cn(
          "p-2 rounded-full text-white ring-2 ring-background shadow-md",
          colorClassName,
        )}
        style={color ? { backgroundColor: color } : undefined}
      >
        {children}
      </div>
      <div
        className={cn(
          "w-0 h-0 border-l-2 border-r-2 border-t-4 border-transparent",
          tipClassName,
        )}
        style={color ? { borderTopColor: color } : undefined}
      />
    </>
  );

  return (
    <Marker
      latitude={latitude}
      longitude={longitude}
      anchor="bottom"
      onClick={
        onClick
          ? (e) => {
              e.originalEvent.stopPropagation();
              onClick();
            }
          : undefined
      }
    >
      {onClick ? (
        <button
          type="button"
          aria-label={label}
          className="flex flex-col items-center cursor-pointer rounded-full motion-safe:transition-transform motion-safe:hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {inner}
        </button>
      ) : (
        <div
          role="img"
          aria-label={label}
          className="flex flex-col items-center"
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
  color = "#22c55e",
  label = "Tree location",
}: TreeMarkerProps) {
  return (
    <MapPin
      latitude={tree.latitude}
      longitude={tree.longitude}
      color={color}
      label={label}
    >
      <TreePalm className="h-4 w-4" aria-hidden="true" />
    </MapPin>
  );
}

type UserMarkerProps = {
  userLocation: MapCoordinate;
  label?: string;
};

export function UserMarker({
  userLocation,
  label = "Your location",
}: UserMarkerProps) {
  return (
    <MapPin
      latitude={userLocation.latitude}
      longitude={userLocation.longitude}
      colorClassName="bg-pi"
      tipClassName="border-t-pi"
      label={label}
    >
      <User className="h-4 w-4" aria-hidden="true" />
    </MapPin>
  );
}
