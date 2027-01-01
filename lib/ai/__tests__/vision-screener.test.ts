import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import {
  aiVisionScreenSchema,
  decideAiScreenRouting,
  DEFAULT_VISION_MODEL,
} from "@/lib/ai/rules";
import {
  createMockFailingModel,
  createMockStructuredOutputModel,
} from "@/lib/ai/testing";
import type { AiVisionScreenOutput, VisionScreenInput } from "@/lib/ai/types";
import { createTreeVisionScreener } from "@/lib/ai/vision-screener";

const VISION_TRANSFORM = "c_limit,w_1024,h_1024,q_auto:good";
const CURRENT_IMAGE =
  "https://res.cloudinary.com/demo/image/upload/v1/current-tree.jpg";
const CURRENT_IMAGE_OPTIMIZED = `https://res.cloudinary.com/demo/image/upload/${VISION_TRANSFORM}/v1/current-tree.jpg`;
const PRIOR_IMAGE =
  "https://res.cloudinary.com/demo/image/upload/v1/prior-tree.jpg";
const PRIOR_IMAGE_OPTIMIZED = `https://res.cloudinary.com/demo/image/upload/${VISION_TRANSFORM}/v1/prior-tree.jpg`;
const EXTERNAL_IMAGE = "https://example.com/assets/external-tree.jpg";

function makeOutput(
  overrides: Partial<AiVisionScreenOutput> = {},
): AiVisionScreenOutput {
  return {
    verdict: "PASS",
    confidence: 0.95,
    hasSaplingInSoil: true,
    visibleCodeMatches: true,
    matchesPriorLandmark: null,
    suspectedScreenOrStock: false,
    summary: "A young sapling is visible in the soil.",
    ...overrides,
  };
}

function makeInput(
  overrides: Partial<VisionScreenInput> = {},
): VisionScreenInput {
  return {
    imageUrls: [CURRENT_IMAGE],
    stage: "PLANTING",
    exifStatus: "VERIFIED",
    coarseClimateZone: "Tropical",
    ...overrides,
  };
}

function serializePrompt(model: {
  doGenerateCalls: readonly { prompt: unknown }[];
}): string {
  return JSON.stringify(model.doGenerateCalls[0]?.prompt ?? null);
}

describe("decideAiScreenRouting", () => {
  it("returns AI_REJECTED only for REJECT at or above the default 0.85 threshold", () => {
    expect(
      decideAiScreenRouting(makeOutput({ verdict: "REJECT", confidence: 0.85 })),
    ).toBe("AI_REJECTED");
    expect(
      decideAiScreenRouting(makeOutput({ verdict: "REJECT", confidence: 0.84 })),
    ).toBe("OPEN_LOCAL");
    expect(
      decideAiScreenRouting(
        makeOutput({ verdict: "NEEDS_REVIEW", confidence: 0.99 }),
      ),
    ).toBe("OPEN_LOCAL");
    expect(
      decideAiScreenRouting(makeOutput({ verdict: "PASS", confidence: 1 })),
    ).toBe("OPEN_LOCAL");
  });

  it("routes null or undefined results to AI_PENDING_RETRY (fail-closed)", () => {
    expect(decideAiScreenRouting(null)).toBe("AI_PENDING_RETRY");
    expect(
      decideAiScreenRouting(undefined as unknown as AiVisionScreenOutput | null),
    ).toBe("AI_PENDING_RETRY");
    expect(
      decideAiScreenRouting({
        verdict: "REJECT",
        confidence: Number.NaN,
      } as AiVisionScreenOutput),
    ).toBe("OPEN_LOCAL");
  });

  it("routes survival-stage landmark mismatches to OPEN_JURY", () => {
    const mismatch = makeOutput({ matchesPriorLandmark: false });

    expect(decideAiScreenRouting(mismatch, { stage: "SURVIVAL_90D" })).toBe(
      "OPEN_JURY",
    );
    expect(decideAiScreenRouting(mismatch, { stage: "SURVIVAL_365D" })).toBe(
      "OPEN_JURY",
    );
    expect(decideAiScreenRouting(mismatch, { stage: "PLANTING" })).toBe(
      "OPEN_LOCAL",
    );
    expect(decideAiScreenRouting(mismatch)).toBe("OPEN_JURY");
  });

  it("honors an explicit threshold override", () => {
    const result = makeOutput({ verdict: "REJECT", confidence: 0.9 });

    expect(decideAiScreenRouting(result, 0.95)).toBe("OPEN_LOCAL");
    expect(decideAiScreenRouting(result, 0.9)).toBe("AI_REJECTED");
    expect(decideAiScreenRouting(result, { threshold: 0.95 })).toBe(
      "OPEN_LOCAL",
    );
    expect(decideAiScreenRouting(result, { threshold: 0.9 })).toBe(
      "AI_REJECTED",
    );
  });
});

describe("aiVisionScreenSchema", () => {
  it("validates the structured output and allows null comparison flags", () => {
    const parsed = aiVisionScreenSchema.safeParse(
      makeOutput({
        verdict: "NEEDS_REVIEW",
        visibleCodeMatches: null,
        matchesPriorLandmark: null,
      }),
    );

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.verdict).toBe("NEEDS_REVIEW");
      expect(parsed.data.visibleCodeMatches).toBeNull();
      expect(parsed.data.matchesPriorLandmark).toBeNull();
    }
    expect(DEFAULT_VISION_MODEL).toBe("google/gemini-2.5-flash");
  });

  it("rejects out-of-range confidence, oversized summaries, and invalid verdicts", () => {
    expect(
      aiVisionScreenSchema.safeParse(makeOutput({ confidence: 1.01 })).success,
    ).toBe(false);
    expect(
      aiVisionScreenSchema.safeParse(makeOutput({ confidence: -0.01 })).success,
    ).toBe(false);
    expect(
      aiVisionScreenSchema.safeParse(makeOutput({ summary: "x".repeat(241) }))
        .success,
    ).toBe(false);
    expect(
      aiVisionScreenSchema.safeParse({
        ...makeOutput(),
        verdict: "ERROR",
      }).success,
    ).toBe(false);
  });
});

describe("createTreeVisionScreener", () => {
  it("returns AI_PENDING_RETRY without calling the model when no valid HTTPS image URL remains", async () => {
    const model = createMockStructuredOutputModel(makeOutput());
    const screener = createTreeVisionScreener({ model });

    const result = await screener.screenMilestone(
      makeInput({
        imageUrls: [
          "http://insecure.example/image.jpg",
          "javascript:alert(1)",
          "data:image/png;base64,AAAA",
          "ftp://example.com/image.jpg",
          "",
          "not a url",
        ],
      }),
    );

    expect(result).toMatchObject({
      verdict: "ERROR",
      routeTo: "AI_PENDING_RETRY",
    });
    expect(typeof result.summary).toBe("string");
    expect(result.summary.length).toBeGreaterThan(0);
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("forwards only sanitized anonymous fields and filters non-HTTPS URLs", async () => {
    const model = createMockStructuredOutputModel(makeOutput());
    const screener = createTreeVisionScreener({ model });
    const inputWithIdentity = {
      ...makeInput({ expectedTreeCode: "ABC123" }),
      uid: "pi-uid-secret",
      username: "alice-secret",
      userId: "user-id-secret",
    } as unknown as VisionScreenInput;

    const result = await screener.screenMilestone(inputWithIdentity);

    expect(result).toMatchObject({
      verdict: "PASS",
      routeTo: "OPEN_LOCAL",
      confidence: 0.95,
      summary: "A young sapling is visible in the soil.",
    });
    expect(model.doGenerateCalls).toHaveLength(1);
    const prompt = serializePrompt(model);
    expect(prompt).toContain(CURRENT_IMAGE_OPTIMIZED);
    expect(prompt).not.toContain(CURRENT_IMAGE);
    expect(prompt).toContain("PLANTING");
    expect(prompt).toContain("VERIFIED");
    expect(prompt).toContain("Tropical");
    expect(prompt).toContain("ABC123");
    expect(prompt).not.toContain("pi-uid-secret");
    expect(prompt).not.toContain("alice-secret");
    expect(prompt).not.toContain("user-id-secret");
    expect(prompt).not.toMatch(/\busername\b/i);
    expect(prompt).not.toMatch(/\buid\b/i);

    const filteredModel = createMockStructuredOutputModel(makeOutput());
    const filteredScreener = createTreeVisionScreener({
      model: filteredModel,
    });
    await filteredScreener.screenMilestone(
      makeInput({
        imageUrls: [
          "http://insecure.example/image.jpg",
          "https://user:pass@example.com/private.jpg",
          "javascript:alert(1)",
          "data:image/png;base64,AAAA",
          CURRENT_IMAGE,
          EXTERNAL_IMAGE,
        ],
      }),
    );

    const filteredPrompt = serializePrompt(filteredModel);
    expect(filteredPrompt).toContain(CURRENT_IMAGE_OPTIMIZED);
    expect(filteredPrompt).toContain(EXTERNAL_IMAGE);
    expect(filteredPrompt).not.toContain(CURRENT_IMAGE);
    expect(filteredPrompt).not.toContain("insecure.example");
    expect(filteredPrompt).not.toContain("user:pass");
    expect(filteredPrompt).not.toContain("javascript:");
    expect(filteredPrompt).not.toContain("base64");
  });

  it("includes expectedTreeCode only for PLANTING and priorImageUrls only for survival stages", async () => {
    const plantingModel = createMockStructuredOutputModel(makeOutput());
    const plantingScreener = createTreeVisionScreener({
      model: plantingModel,
    });
    await plantingScreener.screenMilestone(
      makeInput({
        stage: "PLANTING",
        expectedTreeCode: "ABC123",
        priorImageUrls: [PRIOR_IMAGE],
      }),
    );
    const plantingPrompt = serializePrompt(plantingModel);
    expect(plantingPrompt).toContain("ABC123");
    expect(plantingPrompt).not.toContain(PRIOR_IMAGE);
    expect(plantingPrompt).not.toContain(PRIOR_IMAGE_OPTIMIZED);
    expect(plantingPrompt).not.toContain("prior-tree.jpg");

    for (const stage of ["SURVIVAL_90D", "SURVIVAL_365D"] as const) {
      const survivalModel = createMockStructuredOutputModel(
        makeOutput({ matchesPriorLandmark: true }),
      );
      const survivalScreener = createTreeVisionScreener({
        model: survivalModel,
      });
      const result = await survivalScreener.screenMilestone(
        makeInput({
          stage,
          expectedTreeCode: "ABC123",
          priorImageUrls: [
            PRIOR_IMAGE,
            "http://insecure.example/prior.jpg",
          ],
        }),
      );

      expect(result.routeTo).toBe("OPEN_LOCAL");
      const survivalPrompt = serializePrompt(survivalModel);
      expect(survivalPrompt).toContain(stage);
      expect(survivalPrompt).toContain(PRIOR_IMAGE_OPTIMIZED);
      expect(survivalPrompt).not.toContain(PRIOR_IMAGE);
      expect(survivalPrompt).toContain(CURRENT_IMAGE_OPTIMIZED);
      expect(survivalPrompt).not.toContain("ABC123");
      expect(survivalPrompt).not.toContain("insecure.example");
    }
  });

  it("routes REJECT with confidence >= 0.85 to AI_REJECTED and preserves signals", async () => {
    const output = makeOutput({
      verdict: "REJECT",
      confidence: 0.85,
      hasSaplingInSoil: false,
      visibleCodeMatches: false,
      suspectedScreenOrStock: true,
      summary: "Image appears to be a stock photo screenshot.",
    });
    const model = createMockStructuredOutputModel(output);
    const screener = createTreeVisionScreener({ model });

    const result = await screener.screenMilestone(makeInput());

    expect(result).toEqual({
      verdict: "REJECT",
      routeTo: "AI_REJECTED",
      confidence: 0.85,
      summary: "Image appears to be a stock photo screenshot.",
      hasSaplingInSoil: false,
      visibleCodeMatches: false,
      matchesPriorLandmark: null,
      suspectedScreenOrStock: true,
    });
  });

  it("fails open to OPEN_LOCAL for REJECT below threshold and for NEEDS_REVIEW", async () => {
    const lowConfidenceModel = createMockStructuredOutputModel(
      makeOutput({ verdict: "REJECT", confidence: 0.84 }),
    );
    const lowConfidenceScreener = createTreeVisionScreener({
      model: lowConfidenceModel,
    });
    const lowConfidence = await lowConfidenceScreener.screenMilestone(
      makeInput(),
    );
    expect(lowConfidence).toMatchObject({
      verdict: "REJECT",
      routeTo: "OPEN_LOCAL",
      confidence: 0.84,
    });

    const reviewModel = createMockStructuredOutputModel(
      makeOutput({ verdict: "NEEDS_REVIEW", confidence: 0.99 }),
    );
    const reviewScreener = createTreeVisionScreener({ model: reviewModel });
    const review = await reviewScreener.screenMilestone(makeInput());
    expect(review).toMatchObject({
      verdict: "NEEDS_REVIEW",
      routeTo: "OPEN_LOCAL",
      confidence: 0.99,
    });
  });

  it("returns ERROR with AI_PENDING_RETRY instead of throwing when the model errors", async () => {
    const model = createMockFailingModel(new Error("network request failed"));
    const screener = createTreeVisionScreener({ model });

    const result = await screener.screenMilestone(makeInput());

    expect(result).toMatchObject({
      verdict: "ERROR",
      routeTo: "AI_PENDING_RETRY",
    });
    expect(typeof result.summary).toBe("string");
    expect(result.summary.length).toBeGreaterThan(0);
    expect(result.confidence).toBeUndefined();
  });

  it("falls back to fallbackModel when the primary model throws 429", async () => {
    const primary = createMockFailingModel(new Error("429 rate limited"));
    const fallback = createMockStructuredOutputModel(
      makeOutput({ summary: "Fallback confirmed a real sapling." }),
    );
    const screener = createTreeVisionScreener({
      model: primary,
      fallbackModel: fallback,
    });

    const result = await screener.screenMilestone(makeInput());

    expect(result).toMatchObject({
      verdict: "PASS",
      routeTo: "OPEN_LOCAL",
      summary: "Fallback confirmed a real sapling.",
    });
    expect(primary.doGenerateCalls.length).toBeGreaterThanOrEqual(1);
    expect(fallback.doGenerateCalls).toHaveLength(1);
  });

  it("passes an AbortSignal timeout and falls back when the primary times out", async () => {
    let observedSignal: AbortSignal | undefined;
    const primary = new MockLanguageModelV4({
      doGenerate: async ({ abortSignal }) => {
        observedSignal = abortSignal;
        return await new Promise<never>((_, reject) => {
          if (abortSignal?.aborted) {
            reject(new Error("aborted"));
            return;
          }
          abortSignal?.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            { once: true },
          );
        });
      },
    });
    const fallback = createMockStructuredOutputModel(
      makeOutput({ summary: "Fallback answered after timeout." }),
    );
    const screener = createTreeVisionScreener({
      model: primary,
      fallbackModel: fallback,
      timeoutMs: 20,
    });

    const result = await screener.screenMilestone(makeInput());

    expect(observedSignal).toBeInstanceOf(AbortSignal);
    expect(result).toMatchObject({
      verdict: "PASS",
      routeTo: "OPEN_LOCAL",
      summary: "Fallback answered after timeout.",
    });
    expect(fallback.doGenerateCalls).toHaveLength(1);
  });

  it("returns ERROR with AI_PENDING_RETRY when both primary and fallback fail", async () => {
    const primary = createMockFailingModel(new Error("429 rate limited"));
    const fallback = createMockFailingModel(new Error("fallback timeout"));
    const screener = createTreeVisionScreener({
      model: primary,
      fallbackModel: fallback,
    });

    const result = await screener.screenMilestone(makeInput());

    expect(result).toMatchObject({
      verdict: "ERROR",
      routeTo: "AI_PENDING_RETRY",
    });
    expect(result.confidence).toBeUndefined();
  });

  it("routes survival landmark mismatch to OPEN_JURY", async () => {
    const model = createMockStructuredOutputModel(
      makeOutput({ matchesPriorLandmark: false }),
    );
    const screener = createTreeVisionScreener({ model });

    const result = await screener.screenMilestone(
      makeInput({
        stage: "SURVIVAL_90D",
        priorImageUrls: [PRIOR_IMAGE],
      }),
    );

    expect(result).toMatchObject({
      verdict: "PASS",
      routeTo: "OPEN_JURY",
      matchesPriorLandmark: false,
    });
  });

  it("emits concrete image/* media types inferred from URL extensions", async () => {
    const model = createMockStructuredOutputModel(makeOutput());
    const screener = createTreeVisionScreener({ model });
    const result = await screener.screenMilestone(
      makeInput({
        imageUrls: [
          "https://res.cloudinary.com/demo/image/upload/v1/photo.jpg",
          "https://res.cloudinary.com/demo/image/upload/v1/photo.png",
          "https://res.cloudinary.com/demo/image/upload/v1/photo.webp",
          "https://res.cloudinary.com/demo/image/upload/v1/photo",
        ],
      }),
    );
    expect(result.routeTo).toBe("OPEN_LOCAL");
    const promptText = serializePrompt(model);
    for (const extension of [".jpg", ".png", ".webp", ""]) {
      expect(promptText).toContain(
        `https://res.cloudinary.com/demo/image/upload/${VISION_TRANSFORM}/v1/photo${extension}`,
      );
    }
    const mediaTypes = [...promptText.matchAll(/"mediaType":"([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(mediaTypes).toEqual([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/jpeg",
    ]);
    for (const mediaType of mediaTypes) {
      expect(mediaType?.startsWith("image/")).toBe(true);
    }
  });

  it("returns AI_PENDING_RETRY when the model returns schema-invalid structured output", async () => {
    const model = createMockStructuredOutputModel({
      verdict: "REJECT",
      confidence: 7,
      summary: "",
    });
    const screener = createTreeVisionScreener({ model });

    const result = await screener.screenMilestone(makeInput());

    expect(result).toMatchObject({
      verdict: "ERROR",
      routeTo: "AI_PENDING_RETRY",
    });
  });

  it("checks verifier continuity anonymously and returns matched true on match", async () => {
    const model = createMockStructuredOutputModel({
      sameTree: true,
      summary: "Same sapling and fence in both photos.",
    });
    const screener = createTreeVisionScreener({ model });
    const continuityInput = {
      planterImageUrls: [PRIOR_IMAGE],
      verifierImageUrl: CURRENT_IMAGE,
      uid: "pi-uid-secret",
      username: "alice-secret",
    } as unknown as Parameters<typeof screener.checkVerifierContinuity>[0];

    const result = await screener.checkVerifierContinuity(continuityInput);

    expect(result).toEqual({ ok: true, matched: true });
    expect(model.doGenerateCalls).toHaveLength(1);
    const prompt = serializePrompt(model);
    expect(prompt).toContain(PRIOR_IMAGE_OPTIMIZED);
    expect(prompt).toContain(CURRENT_IMAGE_OPTIMIZED);
    expect(prompt).not.toContain("pi-uid-secret");
    expect(prompt).not.toContain("alice-secret");
    expect(prompt).toMatch(/same tree/i);
  });

  it("returns matched false when continuity comparison finds a mismatch", async () => {
    const model = createMockStructuredOutputModel({
      sameTree: false,
      summary: "Different ground landmarks.",
    });
    const screener = createTreeVisionScreener({ model });

    const result = await screener.checkVerifierContinuity({
      planterImageUrls: [PRIOR_IMAGE],
      verifierImageUrl: CURRENT_IMAGE,
    });

    expect(result).toEqual({ ok: true, matched: false });
  });

  it("falls back for continuity and fails closed when both models fail", async () => {
    const fallback = createMockStructuredOutputModel({
      sameTree: true,
      summary: "Fallback matched.",
    });
    const withFallback = createTreeVisionScreener({
      model: createMockFailingModel(new Error("429")),
      fallbackModel: fallback,
    });
    await expect(
      withFallback.checkVerifierContinuity({
        planterImageUrls: [PRIOR_IMAGE],
        verifierImageUrl: CURRENT_IMAGE,
      }),
    ).resolves.toEqual({ ok: true, matched: true });

    const bothFail = createTreeVisionScreener({
      model: createMockFailingModel(new Error("429")),
      fallbackModel: createMockFailingModel(new Error("503")),
    });
    await expect(
      bothFail.checkVerifierContinuity({
        planterImageUrls: [PRIOR_IMAGE],
        verifierImageUrl: CURRENT_IMAGE,
      }),
    ).resolves.toEqual({ ok: false, matched: null });
  });

  it("fails closed for continuity without calling models when image URLs are invalid", async () => {
    const model = createMockStructuredOutputModel({
      sameTree: true,
      summary: "Should not be called.",
    });
    const screener = createTreeVisionScreener({ model });

    await expect(
      screener.checkVerifierContinuity({
        planterImageUrls: ["http://insecure.example/prior.jpg"],
        verifierImageUrl: CURRENT_IMAGE,
      }),
    ).resolves.toEqual({ ok: false, matched: null });
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});
