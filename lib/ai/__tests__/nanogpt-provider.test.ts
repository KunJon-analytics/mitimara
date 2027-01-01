import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, Output, streamText } from "ai";
import { describe, expect, it, vi } from "vitest";

import {
  buildRecommendationPrompt,
  recommendationSchema,
} from "@/lib/ai/rules";
import { DEFAULT_TEST_RECOMMENDATION } from "@/lib/ai/testing";
import { createTreeVisionScreener } from "@/lib/ai/vision-screener";

const BASE_URL = "https://api.nano-gpt.com/api/v1";
const API_KEY = "nano-test-key";

type RecordedRequest = Readonly<{
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}>;

function createMockFetch(respond: (request: RecordedRequest) => Response) {
  const requests: RecordedRequest[] = [];

  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const method =
        init?.method ?? (input instanceof Request ? input.method : "GET");
      const headers = new Headers(
        init?.headers ??
          (input instanceof Request ? input.headers : undefined),
      );
      let body: unknown;
      if (typeof init?.body === "string") {
        try {
          body = JSON.parse(init.body);
        } catch {
          body = init.body;
        }
      }
      const request: RecordedRequest = { url, method, headers, body };
      requests.push(request);
      return respond(request);
    },
  );

  return { fetchMock, requests };
}

function jsonResponse(content: string, model: string): Response {
  return new Response(
    JSON.stringify({
      id: "chatcmpl-test",
      object: "chat.completion",
      created: 1,
      model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
    }),
    {
      status: 200,
      headers: { "content-type": "application/json" },
    },
  );
}

function sseResponse(chunks: readonly unknown[]): Response {
  const payload =
    chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") +
    "data: [DONE]\n\n";
  return new Response(payload, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

describe("NanoGPT OpenAI-compatible provider requests", () => {
  it("streams chat completions with reasoning_effort none and bearer auth", async () => {
    const { fetchMock, requests } = createMockFetch(() =>
      sseResponse([
        {
          id: "chatcmpl-stream",
          object: "chat.completion.chunk",
          created: 1,
          model: "deepseek/deepseek-v4.1-flash-1214",
          choices: [
            {
              index: 0,
              delta: { role: "assistant", content: "Plant " },
              finish_reason: null,
            },
          ],
        },
        {
          id: "chatcmpl-stream",
          object: "chat.completion.chunk",
          created: 1,
          model: "deepseek/deepseek-v4.1-flash-1214",
          choices: [
            {
              index: 0,
              delta: { content: "native trees." },
              finish_reason: null,
            },
          ],
        },
        {
          id: "chatcmpl-stream",
          object: "chat.completion.chunk",
          created: 1,
          model: "deepseek/deepseek-v4.1-flash-1214",
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
        },
      ]),
    );

    const provider = createOpenAICompatible({
      name: "nanogpt",
      baseURL: BASE_URL,
      apiKey: API_KEY,
      supportsStructuredOutputs: true,
      transformRequestBody: (args) => ({ ...args, reasoning_effort: "none" }),
      fetch: fetchMock,
    });

    const result = streamText({
      model: provider.chatModel("deepseek/deepseek-v4.1-flash-1214"),
      prompt: "Say hello",
      maxOutputTokens: 450,
    });

    await expect(result.text).resolves.toBe("Plant native trees.");
    expect(requests).toHaveLength(1);
    const request = requests[0]!;
    expect(request.url).toBe(`${BASE_URL}/chat/completions`);
    expect(request.method).toBe("POST");
    expect(request.headers.get("authorization")).toBe(`Bearer ${API_KEY}`);
    expect(request.body).toMatchObject({
      model: "deepseek/deepseek-v4.1-flash-1214",
      stream: true,
      reasoning_effort: "none",
    });
  });

  it("sends strict json_schema structured output requests for recommendations", async () => {
    const { fetchMock, requests } = createMockFetch(() =>
      jsonResponse(
        JSON.stringify(DEFAULT_TEST_RECOMMENDATION),
        "openai/gpt-6-luna",
      ),
    );

    const provider = createOpenAICompatible({
      name: "nanogpt",
      baseURL: BASE_URL,
      apiKey: API_KEY,
      supportsStructuredOutputs: true,
      fetch: fetchMock,
    });

    const result = await generateText({
      model: provider.chatModel("openai/gpt-6-luna"),
      prompt: buildRecommendationPrompt({
        latitude: 6.5244,
        longitude: 3.3792,
        climateZone: "Tropical",
      }),
      output: Output.object({ schema: recommendationSchema }),
    });

    expect(result.output).toEqual(DEFAULT_TEST_RECOMMENDATION);
    expect(requests).toHaveLength(1);
    const request = requests[0]!;
    expect(request.url).toBe(`${BASE_URL}/chat/completions`);
    expect(request.method).toBe("POST");
    expect(request.headers.get("authorization")).toBe(`Bearer ${API_KEY}`);

    const body = request.body as Record<string, unknown>;
    expect(body.model).toBe("openai/gpt-6-luna");
    expect(body.stream).not.toBe(true);
    const responseFormat = body.response_format as {
      type?: string;
      json_schema?: { name?: string; strict?: boolean; schema?: unknown };
    };
    expect(responseFormat?.type).toBe("json_schema");
    expect(responseFormat?.json_schema?.strict).toBe(true);
    expect(responseFormat?.json_schema?.schema).toBeDefined();
    expect(body.reasoning_effort).toBeUndefined();
  });

  it("sends transformed Cloudinary image URLs and json_schema for vision without downloading images", async () => {
    const visionOutput = {
      verdict: "PASS",
      confidence: 0.92,
      hasSaplingInSoil: true,
      visibleCodeMatches: null,
      matchesPriorLandmark: null,
      suspectedScreenOrStock: false,
      summary: "A real sapling is planted in soil.",
    };
    const { fetchMock, requests } = createMockFetch((request) => {
      if (
        request.method !== "POST" ||
        request.url !== `${BASE_URL}/chat/completions`
      ) {
        throw new Error(
          `Unexpected provider request: ${request.method} ${request.url}`,
        );
      }
      return jsonResponse(
        JSON.stringify(visionOutput),
        "google/gemini-3.5-flash-lite",
      );
    });

    const provider = createOpenAICompatible({
      name: "nanogpt",
      baseURL: BASE_URL,
      apiKey: API_KEY,
      supportsStructuredOutputs: true,
      fetch: fetchMock,
    });
    const screener = createTreeVisionScreener({
      model: provider.chatModel("google/gemini-3.5-flash-lite"),
    });

    const result = await screener.screenMilestone({
      imageUrls: [
        "https://res.cloudinary.com/demo/image/upload/v1/evidence.jpg",
        "https://example.com/evidence.png",
      ],
      stage: "PLANTING",
      exifStatus: "VERIFIED",
      coarseClimateZone: "Tropical",
      expectedTreeCode: "ABC123",
    });

    expect(result).toMatchObject({
      verdict: "PASS",
      routeTo: "OPEN_LOCAL",
      confidence: 0.92,
      summary: "A real sapling is planted in soil.",
    });
    expect(requests).toHaveLength(1);
    expect(
      requests.filter(
        (entry) =>
          entry.method === "GET" ||
          entry.url.includes("res.cloudinary.com") ||
          entry.url.includes("example.com"),
      ),
    ).toEqual([]);

    const request = requests[0]!;
    expect(request.url).toBe(`${BASE_URL}/chat/completions`);
    expect(request.headers.get("authorization")).toBe(`Bearer ${API_KEY}`);

    const body = request.body as Record<string, unknown>;
    expect(body.model).toBe("google/gemini-3.5-flash-lite");
    const responseFormat = body.response_format as { type?: string };
    expect(responseFormat?.type).toBe("json_schema");

    const messages = body.messages as Array<{
      role?: string;
      content?: unknown;
    }>;
    const userMessage = messages.find((message) => message.role === "user");
    expect(Array.isArray(userMessage?.content)).toBe(true);
    const imageParts = (
      userMessage?.content as Array<Record<string, unknown>>
    ).filter((part) => part.type === "image_url");
    expect(imageParts).toHaveLength(2);
    expect(
      imageParts.map((part) => {
        const imageUrl = part.image_url as { url?: string } | undefined;
        return imageUrl?.url;
      }),
    ).toEqual([
      "https://res.cloudinary.com/demo/image/upload/c_limit,w_1024,h_1024,q_auto:good/v1/evidence.jpg",
      "https://example.com/evidence.png",
    ]);
  });

  it("falls back to the configured secondary vision model when the primary returns 429", async () => {
    const fallbackOutput = {
      verdict: "PASS",
      confidence: 0.91,
      hasSaplingInSoil: true,
      visibleCodeMatches: null,
      matchesPriorLandmark: null,
      suspectedScreenOrStock: false,
      summary: "Fallback model confirmed the sapling.",
    };
    let primaryCalls = 0;
    const { fetchMock, requests } = createMockFetch((request) => {
      const body = request.body as { model?: string } | undefined;
      if (body?.model === "google/gemini-3.5-flash-lite") {
        primaryCalls += 1;
        return new Response(
          JSON.stringify({ error: { message: "rate limited", code: 429 } }),
          {
            status: 429,
            headers: { "content-type": "application/json" },
          },
        );
      }
      return jsonResponse(JSON.stringify(fallbackOutput), "qwen/qwen3.8-flash");
    });

    const provider = createOpenAICompatible({
      name: "nanogpt",
      baseURL: BASE_URL,
      apiKey: API_KEY,
      supportsStructuredOutputs: true,
      fetch: fetchMock,
    });
    const screener = createTreeVisionScreener({
      model: provider.chatModel("google/gemini-3.5-flash-lite"),
      fallbackModel: provider.chatModel("qwen/qwen3.8-flash"),
    });

    const result = await screener.screenMilestone({
      imageUrls: [
        "https://res.cloudinary.com/demo/image/upload/v1/evidence.jpg",
      ],
      stage: "PLANTING",
      exifStatus: "VERIFIED",
      coarseClimateZone: "Tropical",
    });

    expect(result).toMatchObject({
      verdict: "PASS",
      routeTo: "OPEN_LOCAL",
      confidence: 0.91,
      summary: "Fallback model confirmed the sapling.",
    });
    expect(primaryCalls).toBe(1);
    expect(requests.map((entry) => (entry.body as { model?: string })?.model)).toEqual([
      "google/gemini-3.5-flash-lite",
      "qwen/qwen3.8-flash",
    ]);
  });
});
