import { z } from "zod";

import type { TreeRecommendationFields } from "../types";

export const MAX_PENDING_TREE_RECOMMENDATIONS = 3;
export const STALE_TREE_RECOMMENDATION_MINUTES = 15;
export const RECOMMENDATION_GENERATION_TIMEOUT_MS = 35_000;
export const RECOMMENDATION_MAX_OUTPUT_TOKENS = 2_000;
export const RECOMMENDATION_MAX_RETRIES = 0;

export const SAFE_RECOMMENDATION_FAILURE_MESSAGE =
  "We couldn't generate a tree recommendation right now. Please try again later.";

function shortRecommendationText(description: string) {
  return z.string().trim().min(1).max(120).describe(description);
}

function mediumRecommendationText(description: string) {
  return z.string().trim().min(1).max(300).describe(description);
}

function longRecommendationText(description: string) {
  return z.string().trim().min(1).max(1000).describe(description);
}

export const recommendationSchema: z.ZodType<TreeRecommendationFields> =
  z.object({
    commonName: shortRecommendationText("Name of the tree"),
    scientificName: shortRecommendationText("Scientific name"),
    description: longRecommendationText("Brief description of the tree"),
    plantingSeason: shortRecommendationText("Best season to plant"),
    plantingDepth: shortRecommendationText("How deep to plant"),
    spacing: shortRecommendationText("How far from other trees/structures"),
    wateringNeeds: mediumRecommendationText("Watering requirements"),
    sunlightNeeds: mediumRecommendationText("Sunlight requirements"),
    soilRequirements: mediumRecommendationText("Soil preferences"),
    growthRate: shortRecommendationText("How fast it grows"),
    matureHeight: shortRecommendationText("Height at maturity"),
    matureWidth: shortRecommendationText("Width at maturity"),
    recommendedClimate: shortRecommendationText("Ideal climate"),
    nativeToRegion: z.boolean().describe("true or false"),
    indigenousUses: z
      .string()
      .trim()
      .max(1000)
      .describe("Traditional uses if any"),
    carbonSequestration: mediumRecommendationText("Carbon capture ability"),
    wildlifeValue: mediumRecommendationText("Benefits to wildlife"),
    otherBenefits: longRecommendationText("Additional benefits"),
    recommendationReason: longRecommendationText(
      "Why this tree is recommended for this location",
    ),
  });

export function buildRecommendationPrompt(
  input: Readonly<{
    latitude: number;
    longitude: number;
    climateZone: string;
  }>,
): string {
  const { latitude, longitude, climateZone } = input;
  return `As a tree expert, recommend a tree species to plant at this location:
- Latitude: ${latitude}
- Longitude: ${longitude}
- Climate Zone: ${climateZone}

Choose a species that is:
1. Native or well-adapted to this region
2. Suitable for the climate
3. Beneficial for the local ecosystem
4. Relatively easy to grow and maintain`;
}

export function climateZoneFallback(latitude: number): string {
  if (latitude > 66.5) return "Arctic";
  if (latitude > 50) return "Boreal";
  if (latitude > 40) return "Temperate";
  if (latitude > 23.5) return "Subtropical";
  if (latitude > -23.5) return "Tropical";
  if (latitude > -40) return "Subtropical";
  if (latitude > -50) return "Temperate";
  return "Subpolar";
}

export function buildTreeRecommendationEventId(requestId: string): string {
  return `ai:tree-recommendation:${requestId}`;
}
