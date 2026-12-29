import { afterEach, describe, expect, it, vi } from "vitest";

import { HttpJsonError, isHttpJsonError, postJson } from "../post-json";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("postJson", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("posts JSON and returns status plus parsed data", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ ok: true }, 201));
    vi.stubGlobal("fetch", fetchMock);

    const result = await postJson<{ ok: boolean }>(
      "/api/example",
      { hello: "world" },
      {
        headers: { Authorization: "Bearer token-1" },
        timeout: 5000,
        credentials: "include",
      },
    );

    expect(result).toEqual({ status: 201, data: { ok: true } });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/example");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ hello: "world" }));
    expect(init?.credentials).toBe("include");
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("Authorization")).toBe("Bearer token-1");
  });

  it("throws HttpJsonError with parsed error data on non-2xx responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse({ error: "Unauthorized" }, 401)),
    );

    const error = await postJson("/api/protected", {}).catch((caught) => caught);

    expect(error).toBeInstanceOf(HttpJsonError);
    expect(isHttpJsonError(error)).toBe(true);
    expect(isHttpJsonError(new Error("other"))).toBe(false);
    expect((error as HttpJsonError).status).toBe(401);
    expect((error as HttpJsonError).data).toEqual({ error: "Unauthorized" });
  });

  it("throws HttpJsonError with undefined data when the error body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response("Bad Gateway", { status: 502 })),
    );

    const error = await postJson("/api/down", {}).catch((caught) => caught);

    expect(isHttpJsonError(error)).toBe(true);
    expect((error as HttpJsonError).status).toBe(502);
    expect((error as HttpJsonError).data).toBeUndefined();
  });

  it("aborts requests that exceed the configured timeout", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const promise = postJson("/api/slow", {}, { timeout: 50 });
    const expectation = expect(promise).rejects.toThrow(/abort/i);

    await vi.advanceTimersByTimeAsync(50);
    await expectation;
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
