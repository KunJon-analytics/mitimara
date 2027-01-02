import { describe, expect, it, vi } from "vitest";

vi.mock("@/env.mjs", () => ({
  env: {
    NEXT_PUBLIC_APP_URL: "https://mitimara.com",
  },
}));

import { GET } from "@/app/api/og/proof/route";
import { parseProofOgParams } from "@/app/api/og/proof/proof-params";

const BASE = "https://mitimara.com/api/og/proof";

describe("parseProofOgParams", () => {
  it("ignores raw lat/lng query params and strips coordinates from non-exact locations", () => {
    const params = new URLSearchParams({
      kind: "milestone",
      stage: "PLANTING",
      title: "Oak · Tree #123456",
      location: "Approximate zone H3-8928308",
      verifiedAt: "2026-12-20",
      lat: "-1.292134",
      lng: "36.821945",
      latitude: "-1.292134",
      longitude: "36.821945",
    });

    const model = parseProofOgParams(params);
    expect(model.kind).toBe("milestone");
    if (model.kind !== "milestone") return;
    expect(model.title).toBe("Oak · Tree #123456");
    expect(model.location).toBe("Approximate zone H3-8928308");
    expect(model.stageLabel).toBe("Day-0 Planting Verified");
    expect(model.verifiedAt).toBe("2026-12-20");
    const serialized = JSON.stringify(model);
    expect(serialized).not.toContain("-1.292134");
    expect(serialized).not.toContain("36.821945");
  });

  it("strips decimal coordinate-like values from location unless exact=1", () => {
    const stripped = parseProofOgParams(
      new URLSearchParams({
        kind: "milestone",
        location: "Tree at 6.524379, 3.379206 in NG",
      }),
    );
    expect(stripped.kind).toBe("milestone");
    if (stripped.kind !== "milestone") return;
    expect(stripped.location).not.toContain("6.524379");
    expect(stripped.location).not.toContain("3.379206");

    const exact = parseProofOgParams(
      new URLSearchParams({
        kind: "milestone",
        location: "NG · Public pin 6.5244, 3.3792",
        exact: "1",
      }),
    );
    expect(exact.kind).toBe("milestone");
    if (exact.kind !== "milestone") return;
    expect(exact.location).toBe("NG · Public pin 6.5244, 3.3792");
  });

  it("strictly omits amount when hideAmount=1 even if amount is supplied", () => {
    const model = parseProofOgParams(
      new URLSearchParams({
        kind: "payout",
        label: "Work pool payout · Cycle #12",
        amount: "42.5",
        hideAmount: "1",
        claimedAt: "2027-01-01",
      }),
    );
    expect(model.kind).toBe("payout");
    if (model.kind !== "payout") return;
    expect(model.amountLabel).toBeNull();
    expect(model.hideAmount).toBe(true);
    const serialized = JSON.stringify(model);
    expect(serialized).not.toContain("42.5");
  });

  it("parses adoption cards without reading or leaking coordinates", () => {
    const model = parseProofOgParams(
      new URLSearchParams({
        kind: "adoption",
        scope: "tree",
        title: "Oak · Tree #123456",
        dedication: "For Mom",
        location: "Approximate zone H3-8928308",
        activatedAt: "2027-01-02",
        lat: "-1.292134",
        lng: "36.821945",
        latitude: "-1.292134",
        longitude: "36.821945",
      }),
    );
    expect(model.kind).toBe("adoption");
    if (model.kind !== "adoption") return;
    expect(model.guardianLabel).toBe("Tree Guardian");
    expect(model.title).toBe("Oak · Tree #123456");
    expect(model.dedication).toBe("For Mom");
    expect(model.location).toBe("Approximate zone H3-8928308");
    expect(model.activatedAt).toBe("2027-01-02");
    const serialized = JSON.stringify(model);
    expect(serialized).not.toContain("-1.292134");
    expect(serialized).not.toContain("36.821945");

    const stripped = parseProofOgParams(
      new URLSearchParams({
        kind: "adoption",
        scope: "hex",
        title: "H3-8928308",
        location: "Tree at -1.292134, 36.821945",
      }),
    );
    expect(stripped.kind).toBe("adoption");
    if (stripped.kind !== "adoption") return;
    expect(stripped.guardianLabel).toBe("Hex Guardian");
    expect(stripped.location).not.toContain("1.292134");
    expect(stripped.location).not.toContain("36.821945");
  });

  it("renders a visible amount only when hideAmount is not set", () => {
    const model = parseProofOgParams(
      new URLSearchParams({
        kind: "payout",
        label: "Work pool payout",
        amount: "42.5",
      }),
    );
    expect(model.kind).toBe("payout");
    if (model.kind !== "payout") return;
    expect(model.amountLabel).toBe("42.5 π");
    expect(model.hideAmount).toBe(false);
  });
});

describe("GET /api/og/proof", () => {
  it("returns a PNG milestone proof card and ignores lat/lng query params", async () => {
    const response = await GET(
      new Request(
        `${BASE}?kind=milestone&stage=SURVIVAL_90D&title=Oak+%C2%B7+Tree+%23123456&location=Approximate+zone+H3-8928308&verifiedAt=2026-12-20&lat=-1.292134&lng=36.821945`,
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/png");
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=3600, s-maxage=86400",
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it("rejects non-Cloudinary remote image URLs safely without fetching them", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const response = await GET(
      new Request(
        `${BASE}?kind=milestone&stage=PLANTING&title=Tree&location=Approximate+zone+H3-8928308&image=${encodeURIComponent(
          "https://evil.example.com/tree.png",
        )}`,
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/png");
    expect(
      fetchSpy.mock.calls.some(([input]) =>
        String(input).includes("evil.example.com"),
      ),
    ).toBe(false);
    fetchSpy.mockRestore();
  });

  it("returns a PNG adoption proof card and ignores lat/lng query params", async () => {
    const response = await GET(
      new Request(
        `${BASE}?kind=adoption&scope=tree&title=Oak+%C2%B7+Tree+%23123456&dedication=For+Mom&location=Approximate+zone+H3-8928308&activatedAt=2027-01-02&lat=-1.292134&lng=36.821945`,
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/png");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it("returns 200 for hidden-amount payout cards and never leaks the amount", async () => {
    const response = await GET(
      new Request(
        `${BASE}?kind=payout&label=Work+pool+payout&amount=42.5&hideAmount=1&claimedAt=2027-01-01`,
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/png");
    const bytes = await response.arrayBuffer();
    const body = Buffer.from(bytes).toString("latin1");
    expect(body.length).toBeGreaterThan(1000);
    expect(body).not.toContain("42.5");
  });
});
