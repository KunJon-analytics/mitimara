import {
  Calendar,
  Droplets,
  EarthIcon as Soil,
  Leaf,
  MapPin,
  Ruler,
  Sun,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getCompletedTreeRecommendation } from "@/lib/queries";
import { LocalNursery } from "@/types/pi";

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Calendar;
  label: string;
  value: string | null;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon
        className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="min-w-0 space-y-0.5">
        <dt className="text-sm font-semibold text-foreground">{label}</dt>
        <dd className="text-sm leading-relaxed text-muted-foreground">
          {value || "Not specified"}
        </dd>
      </div>
    </div>
  );
}

export default async function RecommendedTreePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tree = await getCompletedTreeRecommendation(id);

  if (!tree) {
    notFound();
  }

  const nurseries = Array.isArray(tree.localNurseries)
    ? (tree.localNurseries as LocalNursery[])
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={tree.commonName ?? "Tree Recommendation"}
        description={tree.scientificName ?? undefined}
        backHref="/app/my-recommendations"
        backLabel="Tree Recommendations"
        actions={
          <Button asChild className="min-h-11">
            <Link
              href={
                tree.commonName?.trim()
                  ? `/app/plant-tree?species=${encodeURIComponent(tree.commonName.trim())}`
                  : "/app/plant-tree"
              }
            >
              Plant This Tree
            </Link>
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          {tree.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={tree.imageUrl}
              alt={tree.commonName || "Your Recommended Tree"}
              className="aspect-square w-full rounded-sm border border-border bg-muted object-cover"
            />
          ) : (
            <div
              className="flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-sm border border-border bg-muted text-muted-foreground"
              role="img"
              aria-label="No reference image available"
            >
              <Leaf className="h-16 w-16" aria-hidden="true" />
              <span className="text-xs font-medium uppercase tracking-[0.06em]">
                No reference image
              </span>
            </div>
          )}

          <StatusBadge
            tone={tree.nativeToRegion ? "success" : "info"}
            className="w-full justify-center py-2"
          >
            {tree.nativeToRegion
              ? "Native to Your Region"
              : "Adapted to Your Region"}
          </StatusBadge>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Overview
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed text-foreground">
                {tree.description || "No overview was provided."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Why This Tree Fits Your Location
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {tree.recommendationReason ||
                  "No location rationale was provided."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Planting Guide
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-4">
                <DetailRow
                  icon={Calendar}
                  label="Best Planting Season"
                  value={tree.plantingSeason}
                />
                <DetailRow
                  icon={Ruler}
                  label="Planting Depth & Spacing"
                  value={
                    tree.plantingDepth || tree.spacing
                      ? `Plant ${tree.plantingDepth || "at the recommended depth"} deep with ${tree.spacing || "the recommended spacing"} spacing`
                      : null
                  }
                />
                <DetailRow
                  icon={Droplets}
                  label="Watering Needs"
                  value={tree.wateringNeeds}
                />
                <DetailRow
                  icon={Sun}
                  label="Sunlight Requirements"
                  value={tree.sunlightNeeds}
                />
                <DetailRow
                  icon={Soil}
                  label="Soil Requirements"
                  value={tree.soilRequirements}
                />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Growth &amp; Benefits
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-0.5">
                  <dt className="text-sm font-semibold text-foreground">
                    Growth Rate
                  </dt>
                  <dd className="text-sm text-muted-foreground">
                    {tree.growthRate || "Not specified"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-sm font-semibold text-foreground">
                    Mature Size
                  </dt>
                  <dd className="text-sm text-muted-foreground">
                    {tree.matureHeight || tree.matureWidth
                      ? `${tree.matureHeight || "Not specified"} tall, ${tree.matureWidth || "not specified"} wide`
                      : "Not specified"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-sm font-semibold text-foreground">
                    Carbon Sequestration
                  </dt>
                  <dd className="text-sm text-muted-foreground">
                    {tree.carbonSequestration || "Not specified"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-sm font-semibold text-foreground">
                    Wildlife Value
                  </dt>
                  <dd className="text-sm text-muted-foreground">
                    {tree.wildlifeValue || "Not specified"}
                  </dd>
                </div>
              </dl>

              {tree.indigenousUses ? (
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Indigenous Uses
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {tree.indigenousUses}
                  </p>
                </div>
              ) : null}

              {tree.otherBenefits ? (
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Additional Benefits
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {tree.otherBenefits}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Local Nurseries
              </CardTitle>
            </CardHeader>
            <CardContent>
              {nurseries.length > 0 ? (
                <ul className="space-y-3">
                  {nurseries.map((nursery, index) => (
                    <li
                      key={`${nursery.name}-${index}`}
                      className="flex items-start gap-3"
                    >
                      <MapPin
                        className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-foreground">
                          {nursery.name}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {nursery.address}
                          {nursery.distance ? ` (${nursery.distance})` : ""}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No local nurseries were listed for this Tree Recommendation.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
