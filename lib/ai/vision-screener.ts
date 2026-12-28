import { generateText, Output } from "ai";

import {
  aiVisionScreenSchema,
  decideAiScreenRouting,
  httpsUrlOrNull,
  optimizeCloudinaryVisionUrl,
} from "./rules";
import type {
  TreeVisionScreener,
  TreeVisionScreenerDeps,
  VisionScreenInput,
  VisionScreenResult,
} from "./types";

export const VISION_SCREEN_EMPTY_IMAGES_SUMMARY =
  "No valid HTTPS image URL was available for AI vision screening.";
export const VISION_SCREEN_NO_OUTPUT_SUMMARY =
  "AI vision screening returned no structured output.";
export const VISION_SCREEN_ERROR_SUMMARY =
  "AI vision screening is unavailable; routing to local verification.";

const VISION_SYSTEM_INSTRUCTIONS = `You pre-screen tree milestone evidence for MitiMara using only anonymous visual signals.

You receive a milestone stage, an EXIF status, a coarse climate zone, an optional expected six-character tree code, and HTTPS image links. You never receive personal account details, and you must not ask for or infer them.

Assess the attached milestone images:
- PLANTING: verify that a real sapling is planted in soil. If an expected tree code is supplied, check whether the photographed code matches it. Flag stock photos, screenshots, and re-uploaded images.
- SURVIVAL_90D and SURVIVAL_365D: verify that a living tree is shown at the same landmark as the prior verified milestone images. Flag stock photos, screenshots, or landmark mismatches.

Choose a verdict:
- PASS: clear, authentic evidence.
- NEEDS_REVIEW: ambiguous evidence that a local verifier should inspect.
- REJECT: strong evidence of fake, stock, screenshot, or unrelated evidence.

Return confidence from 0 to 1, the requested boolean signals, and a summary of at most 240 characters.
Prior verified images, when provided, come before the current evidence images.`;

const ALLOWED_PAYLOAD_KEYS = new Set<string>([
  "imageUrls",
  "stage",
  "priorImageUrls",
  "expectedTreeCode",
  "exifStatus",
  "coarseClimateZone",
]);

const IDENTITY_FIELD_PATTERN =
  /^(?:uid|pi[_-]?uid|user[_-]?id|username|user[_-]?name|pi[_-]?username|planter|planter[_-]?id|planter[_-]?username|email|phone|full[_-]?name)$/i;

type SanitizedVisionScreenInput = Readonly<{
  imageUrls: readonly string[];
  stage: VisionScreenInput["stage"];
  priorImageUrls: readonly string[];
  expectedTreeCode: string | null;
  exifStatus: VisionScreenInput["exifStatus"];
  coarseClimateZone: string;
}>;

function filterHttpsUrls(urls: readonly string[] | undefined): string[] {
  if (!Array.isArray(urls)) return [];
  const valid: string[] = [];
  for (const raw of urls) {
    if (typeof raw !== "string") continue;
    const sanitized = httpsUrlOrNull(raw);
    if (sanitized !== null) {
      valid.push(optimizeCloudinaryVisionUrl(sanitized));
    }
  }
  return valid;
}

function assertAnonymousPayloadKeys(
  payload: SanitizedVisionScreenInput,
): void {
  for (const key of Object.keys(payload)) {
    if (!ALLOWED_PAYLOAD_KEYS.has(key) || IDENTITY_FIELD_PATTERN.test(key)) {
      throw new Error(
        "Vision screening payload must contain only anonymous fields",
      );
    }
  }
}

// Runtime privacy boundary: explicitly project the six anonymous fields and
// never spread, serialize, or forward any other caller-supplied property.
function sanitizeVisionScreenInput(
  input: VisionScreenInput,
): SanitizedVisionScreenInput {
  const imageUrls = filterHttpsUrls(input.imageUrls);
  const includePrior =
    input.stage === "SURVIVAL_90D" || input.stage === "SURVIVAL_365D";
  const priorImageUrls = includePrior
    ? filterHttpsUrls(input.priorImageUrls)
    : [];

  const rawCode =
    input.stage === "PLANTING" && typeof input.expectedTreeCode === "string"
      ? input.expectedTreeCode.trim()
      : "";
  const expectedTreeCode = rawCode.length > 0 ? rawCode : null;

  const coarseClimateZone =
    typeof input.coarseClimateZone === "string"
      ? input.coarseClimateZone.trim()
      : "";

  const sanitized: SanitizedVisionScreenInput = Object.freeze({
    imageUrls: Object.freeze(imageUrls),
    stage: input.stage,
    priorImageUrls: Object.freeze(priorImageUrls),
    expectedTreeCode,
    exifStatus: input.exifStatus,
    coarseClimateZone,
  });

  assertAnonymousPayloadKeys(sanitized);
  return sanitized;
}

function buildVisionMetadataText(input: SanitizedVisionScreenInput): string {
  const lines = [
    "Pre-screen this tree milestone evidence.",
    `Milestone stage: ${input.stage}`,
    `EXIF status: ${input.exifStatus}`,
    `Coarse climate zone: ${input.coarseClimateZone || "unknown"}`,
  ];

  if (input.expectedTreeCode !== null) {
    lines.push(`Expected tree code: ${input.expectedTreeCode}`);
  }

  if (input.priorImageUrls.length > 0) {
    lines.push("Prior verified image URLs:");
    for (const url of input.priorImageUrls) {
      lines.push(`- ${url}`);
    }
  }

  lines.push("Current image URLs:");
  for (const url of input.imageUrls) {
    lines.push(`- ${url}`);
  }

  return lines.join("\n");
}

type VisionUserContentPart =
  | Readonly<{ type: "text"; text: string }>
  | Readonly<{
      type: "file";
      mediaType: string;
      data: Readonly<{ type: "url"; url: URL }>;
    }>;

function inferImageMediaType(url: string): string {
  let pathname: string;
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    return "image/jpeg";
  }
  const match = /\.([a-z0-9]+)$/.exec(pathname);
  switch (match?.[1]) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    default:
      return "image/jpeg";
  }
}

function buildVisionMessages(input: SanitizedVisionScreenInput) {
  const content: VisionUserContentPart[] = [
    { type: "text", text: buildVisionMetadataText(input) },
  ];

  for (const url of input.priorImageUrls) {
    content.push({
      type: "file",
      mediaType: inferImageMediaType(url),
      data: { type: "url", url: new URL(url) },
    });
  }
  for (const url of input.imageUrls) {
    content.push({
      type: "file",
      mediaType: inferImageMediaType(url),
      data: { type: "url", url: new URL(url) },
    });
  }

  return [{ role: "user" as const, content }];
}

function errorResult(summary: string): VisionScreenResult {
  return {
    verdict: "ERROR",
    routeTo: "OPEN_LOCAL",
    summary,
  };
}

export function createTreeVisionScreener(
  deps: TreeVisionScreenerDeps,
): TreeVisionScreener {
  return {
    async screenMilestone(
      input: VisionScreenInput,
    ): Promise<VisionScreenResult> {
      let sanitized: SanitizedVisionScreenInput;
      try {
        sanitized = sanitizeVisionScreenInput(input);
      } catch {
        return errorResult(VISION_SCREEN_ERROR_SUMMARY);
      }

      if (sanitized.imageUrls.length === 0) {
        return errorResult(VISION_SCREEN_EMPTY_IMAGES_SUMMARY);
      }

      try {
        const result = await generateText({
          model: deps.model,
          instructions: VISION_SYSTEM_INSTRUCTIONS,
          messages: buildVisionMessages(sanitized),
          output: Output.object({ schema: aiVisionScreenSchema }),
          // OpenRouter and NanoGPT both accept HTTPS image_url values directly;
          // keep the payload limited to anonymous URLs instead of downloading bytes.
          experimental_download: async (downloads) =>
            downloads.map(() => null),
        });

        const output = result.output;
        if (!output) {
          return errorResult(VISION_SCREEN_NO_OUTPUT_SUMMARY);
        }

        return {
          verdict: output.verdict,
          routeTo: decideAiScreenRouting(output),
          confidence: output.confidence,
          summary: output.summary,
          hasSaplingInSoil: output.hasSaplingInSoil,
          visibleCodeMatches: output.visibleCodeMatches,
          matchesPriorLandmark: output.matchesPriorLandmark,
          suspectedScreenOrStock: output.suspectedScreenOrStock,
        };
      } catch {
        return errorResult(VISION_SCREEN_ERROR_SUMMARY);
      }
    },
  };
}
