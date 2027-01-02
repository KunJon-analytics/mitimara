"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useGroveHref } from "@/components/groves/use-grove-href";

type GroveBackButtonProps = {
  grove: {
    id: string;
    name: string;
    slug: string;
    isPublic: boolean;
  } | null;
};

export function GroveBackButton({ grove }: GroveBackButtonProps) {
  const href = useGroveHref(grove);

  if (!grove || !href) return null;

  return (
    <Button asChild variant="outline" className="min-h-11">
      <Link href={href}>Back to {grove.name}</Link>
    </Button>
  );
}
