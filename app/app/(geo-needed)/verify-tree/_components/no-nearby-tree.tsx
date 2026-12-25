"use client";

import Link from "next/link";
import { TreePine } from "lucide-react";

import {
  AuthGateCard,
  EmptyState,
} from "@/components/app/operate-primitives";
import useCurrentLocation from "@/components/providers/location-provider";
import { Button } from "@/components/ui/button";
import NearestTreesButton from "./nearest-trees-button";

type NoNearbyTreeProps = {
  title: string;
  description: string;
  showAuth: boolean;
};

const NoNearbyTree = ({ title, description, showAuth }: NoNearbyTreeProps) => {
  const {
    state: { latitude, longitude },
  } = useCurrentLocation();

  if (showAuth) {
    return (
      <AuthGateCard
        title={title}
        description={description}
        redirect="/app/verify-tree"
        className="w-full max-w-md"
      />
    );
  }

  return (
    <EmptyState
      icon={<TreePine />}
      title={title}
      description={description}
      className="mx-auto w-full max-w-xl"
      action={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
          <NearestTreesButton
            buttontext="Find Trees Near You"
            searchParams={{
              latitude,
              longitude,
              sortBy: latitude && longitude ? "distance" : "newest",
              status: "VERIFYING",
            }}
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
          />
          <Button asChild className="min-h-11 w-full sm:w-auto">
            <Link href="/app/plant-tree">
              <TreePine className="h-4 w-4" aria-hidden="true" />
              Plant a Tree
            </Link>
          </Button>
        </div>
      }
    />
  );
};

export default NoNearbyTree;
