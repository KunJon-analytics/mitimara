"use client";

import Link from "next/link";
import {
  HeartHandshake,
  Hexagon,
  MessageCircle,
  TreePine,
} from "lucide-react";

import {
  AuthGateCard,
  EmptyState,
} from "@/components/app/operate-primitives";
import { OPEN_MARA_EVENT } from "@/components/chat/events";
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
        <div className="grid w-full gap-2 sm:flex sm:flex-wrap sm:justify-center">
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
              <TreePine className="size-4" aria-hidden="true" />
              Plant a Tree
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
          >
            <Link href="/donate#adopt">
              <HeartHandshake className="size-4" aria-hidden="true" />
              Adopt a Tree
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
          >
            <Link href="/app/trees?view=map&mode=adopt-hex">
              <Hexagon className="size-4" aria-hidden="true" />
              Claim a Grid Cell
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            onClick={() =>
              window.dispatchEvent(new Event(OPEN_MARA_EVENT))
            }
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            Ask Mara
          </Button>
        </div>
      }
    />
  );
};

export default NoNearbyTree;
