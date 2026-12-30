"use client";

import { MapPin } from "lucide-react";

import { DynamicTreeMap } from "@/components/map/dynamic-maps";
import { Button } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import { formatDistanceKm } from "@/lib/app/status-mappers";
import { calculateDistance } from "@/lib/utils";
import type { NearbyTreeReturnType } from "@/lib/validations/tree";

type MapModalProps = {
  nearbyTree: NearbyTreeReturnType;
  userLocation: { latitude: number; longitude: number };
};

export function MapModal({ nearbyTree, userLocation }: MapModalProps) {
  if (!nearbyTree) {
    return null;
  }

  const { latitude, longitude } = nearbyTree;
  const distance = calculateDistance(
    latitude,
    longitude,
    userLocation.latitude,
    userLocation.longitude
  );
  const distanceLabel = formatDistanceKm(distance);

  return (
    <Credenza>
      <CredenzaTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="min-h-11">
          <MapPin className="size-4" aria-hidden="true" />
          View on Map
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Tree Location</CredenzaTitle>
          <CredenzaDescription>
            This is the GPS location where the Tree was planted.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody className="flex flex-col gap-3">
          <div className="h-72 w-full overflow-hidden rounded-xl border border-border sm:h-80">
            <DynamicTreeMap
              latitude={latitude}
              longitude={longitude}
              userLocation={userLocation}
            />
          </div>
          <div className="flex flex-col text-center text-sm text-muted-foreground gap-1">
            <p>
              Your location is in{" "}
              <span className="font-medium text-pi">pink</span> and the Tree
              location is in{" "}
              <span className="font-medium text-success">green</span>.
            </p>
            {distanceLabel ? (
              <p>
                You are{" "}
                <span className="font-medium tabular-nums text-foreground">
                  {distanceLabel}
                </span>{" "}
                away from this Tree.
              </p>
            ) : null}
          </div>
        </CredenzaBody>
        <CredenzaFooter>
          <CredenzaClose asChild>
            <Button type="button" variant="outline">
              Close
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
}
