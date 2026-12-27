import { createHash } from "node:crypto";

import type { UIMessage } from "ai";
import { z } from "zod";
import { verificationV2Config } from "@/config/rules";
import { isPlainRecord } from "@/lib/shared/guards";

import type {
  AiVisionScreenOutput,
  MaraFailureCode,
  MaraParseResult,
  MaraPolicy,
  TreeRecommendationFields,
  VectorMatch,
} from "./types";

export const DEFAULT_CHAT_MODEL = "nvidia/nemotron-3.5-super-vl:free";
export const DEFAULT_RECOMMENDATION_MODEL = "z-ai/glm-5.3:free";
export const DEFAULT_VISION_MODEL = "google/gemini-2.5-flash";
export const DEFAULT_PINECONE_NAMESPACE = "mitimura-testnet";

export const DEFAULT_MARA_POLICY: MaraPolicy = Object.freeze({
  maxPayloadBytes: 65_536,
  maxMessages: 40,
  maxMessageChars: 4_000,
  maxTotalChars: 16_000,
  retrievalUserTurns: 3,
  retrievalQueryMaxChars: 1_000,
  retrievalTopK: 5,
  retrievalScoreThreshold: 0.4,
  maxContextChars: 3_000,
});

export const DEFAULT_REINDEX_CHUNK_SIZE = 600;
export const DEFAULT_REINDEX_CHUNK_OVERLAP = 20;
export const DEFAULT_REINDEX_BATCH_SIZE = 90;

export const SAFE_RECOMMENDATION_FAILURE_MESSAGE =
  "We couldn't generate a tree recommendation right now. Please try again later.";

export const recommendationSchema: z.ZodType<TreeRecommendationFields> =
  z.object({
    commonName: z.string().describe("Name of the tree"),
    scientificName: z.string().describe("Scientific name"),
    description: z.string().describe("Brief description of the tree"),
    plantingSeason: z.string().describe("Best season to plant"),
    plantingDepth: z.string().describe("How deep to plant"),
    spacing: z.string().describe("How far from other trees/structures"),
    wateringNeeds: z.string().describe("Watering requirements"),
    sunlightNeeds: z.string().describe("Sunlight requirements"),
    soilRequirements: z.string().describe("Soil preferences"),
    growthRate: z.string().describe("How fast it grows"),
    matureHeight: z.string().describe("Height at maturity"),
    matureWidth: z.string().describe("Width at maturity"),
    recommendedClimate: z.string().describe("Ideal climate"),
    nativeToRegion: z.boolean().describe("true or false"),
    indigenousUses: z.string().describe("Traditional uses if any"),
    carbonSequestration: z.string().describe("Carbon capture ability"),
    wildlifeValue: z.string().describe("Benefits to wildlife"),
    otherBenefits: z.string().describe("Additional benefits"),
    recommendationReason: z
      .string()
      .describe("Why this tree is recommended for this location"),
  });

export const aiVisionScreenSchema: z.ZodType<AiVisionScreenOutput> = z.object({
  verdict: z
    .enum(["PASS", "NEEDS_REVIEW", "REJECT"])
    .describe("Overall AI pre-screen verdict"),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe("Confidence in the verdict, from 0 to 1"),
  hasSaplingInSoil: z
    .boolean()
    .describe("Whether a real sapling is visible in soil"),
  visibleCodeMatches: z
    .boolean()
    .nullable()
    .describe("Whether the visible tree code matches, or null if not shown"),
  matchesPriorLandmark: z
    .boolean()
    .nullable()
    .describe("Whether the landmark matches the prior image, or null"),
  suspectedScreenOrStock: z
    .boolean()
    .describe("Whether the image looks like a screenshot or stock photo"),
  summary: z
    .string()
    .max(240)
    .describe("Short explanation of the verdict, at most 240 characters"),
});

export function decideAiScreenRouting(
  result: AiVisionScreenOutput | null,
  threshold: number = verificationV2Config.aiRejectConfidenceThreshold,
): "OPEN_LOCAL" | "AI_REJECTED" {
  if (
    result?.verdict === "REJECT" &&
    typeof result.confidence === "number" &&
    Number.isFinite(result.confidence) &&
    result.confidence >= threshold
  ) {
    return "AI_REJECTED";
  }
  return "OPEN_LOCAL";
}

const UTF8_ENCODER = new TextEncoder();

function maraFailure(
  code: MaraFailureCode,
  message: string,
): MaraParseResult {
  return { ok: false, code, message };
}

function resolvePolicy(policy?: Partial<MaraPolicy>): MaraPolicy {
  return policy ? { ...DEFAULT_MARA_POLICY, ...policy } : DEFAULT_MARA_POLICY;
}

export function parseAndNormalizeMaraBody(
  rawText: string,
  policyOverrides?: Partial<MaraPolicy>,
): MaraParseResult {
  const policy = resolvePolicy(policyOverrides);
  if (UTF8_ENCODER.encode(rawText).length > policy.maxPayloadBytes) {
    return maraFailure("payload_too_large", "Request body is too large");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return maraFailure("invalid_json", "Invalid JSON body");
  }

  if (!isPlainRecord(parsed)) {
    return maraFailure("invalid_body", "Invalid request body");
  }

  const rawMessages = parsed.messages;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return maraFailure("invalid_messages", "Messages are required");
  }
  if (rawMessages.length > policy.maxMessages) {
    return maraFailure("too_many_messages", "Too many messages");
  }

  const normalized: Array<Omit<UIMessage, "id">> = [];
  const normalizedTexts: string[] = [];
  let totalChars = 0;

  for (const rawMessage of rawMessages) {
    if (!isPlainRecord(rawMessage)) {
      return maraFailure("invalid_messages", "Invalid message entry");
    }

    const role = rawMessage.role;
    if (role !== "user" && role !== "assistant") {
      return maraFailure("invalid_role", "Invalid message role");
    }

    const rawParts = rawMessage.parts;
    if (!Array.isArray(rawParts)) {
      return maraFailure("invalid_messages", "Message parts are required");
    }

    const textParts: string[] = [];
    for (const rawPart of rawParts) {
      if (!isPlainRecord(rawPart)) {
        return maraFailure("invalid_messages", "Invalid message part");
      }
      if (rawPart.type === "text") {
        if (typeof rawPart.text !== "string") {
          return maraFailure("invalid_messages", "Invalid text part");
        }
        textParts.push(rawPart.text);
      }
    }

    const text = textParts.join("\n");
    if (text.length > policy.maxMessageChars) {
      return maraFailure("message_too_long", "Message is too long");
    }
    totalChars += text.length;
    if (totalChars > policy.maxTotalChars) {
      return maraFailure("total_too_long", "Conversation is too long");
    }

    normalized.push({
      role,
      parts: [{ type: "text", text }],
    });
    normalizedTexts.push(text);
  }

  const finalMessage = normalized[normalized.length - 1];
  if (!finalMessage || finalMessage.role !== "user") {
    return maraFailure(
      "invalid_final_turn",
      "The last message must be from the user",
    );
  }
  const finalText = normalizedTexts[normalizedTexts.length - 1] ?? "";
  if (finalText.trim().length === 0) {
    return maraFailure("empty_final_turn", "The last user message is empty");
  }

  return { ok: true, messages: normalized };
}

function extractTextFromParts(parts: UIMessage["parts"]): string {
  const texts: string[] = [];
  for (const part of parts) {
    if (part.type === "text") {
      texts.push(part.text);
    }
  }
  return texts.join("\n");
}

export function buildRetrievalQuery(
  messages: readonly Omit<UIMessage, "id">[],
  policyOverrides?: Partial<MaraPolicy>,
): string {
  const policy = resolvePolicy(policyOverrides);
  const userTexts: string[] = [];
  for (const message of messages) {
    if (message.role !== "user") continue;
    const text = extractTextFromParts(message.parts);
    if (text.trim().length > 0) {
      userTexts.push(text);
    }
  }

  const recent = userTexts.slice(-policy.retrievalUserTurns);
  return recent
    .map((text) => text.slice(0, policy.retrievalQueryMaxChars))
    .join("\n");
}

export function assembleRetrievedContext(
  matches: readonly VectorMatch[],
  policyOverrides?: Partial<MaraPolicy>,
): string {
  const policy = resolvePolicy(policyOverrides);
  const texts: string[] = [];
  for (const match of matches) {
    if (!(match.score > policy.retrievalScoreThreshold)) continue;
    const text = typeof match.text === "string" ? match.text.trim() : "";
    if (text.length === 0) continue;
    texts.push(text);
  }
  if (texts.length === 0) return "";
  return texts.join("\n").slice(0, policy.maxContextChars);
}

export function buildMaraSystemPrompt(context: string): string {
  return `You are Mara, the AI chatbot for MitiMara, a tree-planting platform. Your role is to answer user questions based on the provided retrieved context.

START CONTEXT BLOCK
${context}
END OF CONTEXT BLOCK

Guidelines:
1. Use the retrieved context in the CONTEXT BLOCK to answer questions precisely.
2. If the context does not contain the answer or no context is provided, reply exactly: "I'm sorry, but I don't know the answer to that question."
3. Never invent information or provide answers not supported by the retrieved context.
4. Be friendly, clear, thoughtful, and professional.
5. Return only your final answer without explanations.`;
}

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

export function httpsUrlOrNull(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (value.length === 0) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username !== "" || parsed.password !== "") return null;
  if (parsed.hostname.length === 0) return null;
  return value;
}

export function buildTreeRecommendationEventId(requestId: string): string {
  return `ai:tree-recommendation:${requestId}`;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

export function parseSitemapUrls(xml: string, siteUrl: string): string[] {
  let origin: string;
  try {
    origin = new URL(siteUrl).origin;
  } catch {
    return [];
  }

  const urls: string[] = [];
  const seen = new Set<string>();
  const locPattern = /<loc\b[^>]*>([\s\S]*?)<\/loc\s*>/gi;
  let match: RegExpExecArray | null;

  while ((match = locPattern.exec(xml)) !== null) {
    let raw = (match[1] ?? "").trim();
    raw = raw
      .replace(/^<!\[CDATA\[/, "")
      .replace(/\]\]>$/, "")
      .trim();
    if (raw.length === 0) continue;

    raw = decodeXmlEntities(raw);

    let parsed: URL;
    try {
      parsed = new URL(raw, siteUrl);
    } catch {
      continue;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
    if (parsed.origin !== origin) continue;

    const href = parsed.href;
    if (seen.has(href)) continue;
    seen.add(href);
    urls.push(href);
  }

  return urls;
}

function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entity, body: string) => {
      const lower = body.toLowerCase();
      switch (lower) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
          return "'";
        case "nbsp":
          return " ";
        default:
          break;
      }
      if (lower.startsWith("#x")) {
        const codePoint = Number.parseInt(lower.slice(2), 16);
        if (
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
        ) {
          return String.fromCodePoint(codePoint);
        }
        return entity;
      }
      if (lower.startsWith("#")) {
        const codePoint = Number.parseInt(lower.slice(1), 10);
        if (
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
        ) {
          return String.fromCodePoint(codePoint);
        }
        return entity;
      }
      return entity;
    },
  );
}

export function stripHtmlToText(html: string): string {
  const withoutBlocks = html.replace(
    /<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    " ",
  );
  const withoutComments = withoutBlocks.replace(/<!--[\s\S]*?-->/g, " ");
  const withoutTags = withoutComments.replace(/<[^>]+>/g, " ");
  const decoded = decodeHtmlEntities(withoutTags);
  return decoded.replace(/\s+/g, " ").trim();
}

export function chunkText(
  text: string,
  chunkSize: number = DEFAULT_REINDEX_CHUNK_SIZE,
  chunkOverlap: number = DEFAULT_REINDEX_CHUNK_OVERLAP,
): string[] {
  if (!Number.isInteger(chunkSize) || chunkSize <= 0) {
    throw new RangeError("chunkSize must be a positive integer");
  }
  if (
    !Number.isInteger(chunkOverlap) ||
    chunkOverlap < 0 ||
    chunkOverlap >= chunkSize
  ) {
    throw new RangeError("chunkOverlap must be >= 0 and < chunkSize");
  }
  if (text.trim().length === 0) return [];

  const normalized = text.trim();
  const step = chunkSize - chunkOverlap;
  const chunks: string[] = [];

  for (let start = 0; start < normalized.length; start += step) {
    const end = Math.min(start + chunkSize, normalized.length);
    const chunk = normalized.slice(start, end);
    if (chunk.trim().length > 0) {
      chunks.push(chunk);
    }
    if (end >= normalized.length) break;
  }

  return chunks;
}

export function buildChunkId(
  source: string,
  chunkIndex: number,
  text: string,
): string {
  return createHash("sha256")
    .update(`${source}:${chunkIndex}:${text}`)
    .digest("hex");
}
