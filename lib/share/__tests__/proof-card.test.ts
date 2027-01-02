import { afterEach, describe, expect, it, vi } from "vitest";

import { formatH3ZoneCode, indexTreeLocation } from "@/lib/geo/h3";
import {
  buildAdoptionProofCard,
  buildMilestoneProofCard,
  buildPayoutProofCard,
  shareViaPiOrFallback,
} from "@/lib/share/proof-card";

const ORIGIN = "https://mitimara.com";
const TREE_ID = "tree_abc123456";
const PRIVATE_LAT = -1.292134;
const PRIVATE_LNG = 36.821945;
const PRIVATE_H3 = indexTreeLocation(PRIVATE_LAT, PRIVATE_LNG).h3Res9;
const PRIVATE_ZONE = formatH3ZoneCode(PRIVATE_H3);

const RAW_COORDINATE_SUBSTRINGS = [
  PRIVATE_LAT.toFixed(6),
  PRIVATE_LNG.toFixed(6),
  PRIVATE_LAT.toFixed(4),
  PRIVATE_LNG.toFixed(4),
  "1.2921",
  "36.8219",
  "1.292134",
  "36.821945",
];

function expectNoPrivateCoordinates(value: string) {
  for (const raw of RAW_COORDINATE_SUBSTRINGS) {
    expect(value).not.toContain(raw);
  }
}

describe("buildMilestoneProofCard", () => {
  it("never leaks raw coordinates for privacy-shielded milestones (Review Focus #5)", () => {
    const card = buildMilestoneProofCard({
      origin: ORIGIN,
      treeId: TREE_ID,
      stage: "SURVIVAL_90D",
      speciesName: "Oak",
      verifiedAt: "2026-12-20T09:30:00.000Z",
      isPublicExactPin: false,
      latitude: PRIVATE_LAT,
      longitude: PRIVATE_LNG,
      h3Res9: PRIVATE_H3,
      countryCode: "ke",
    });

    expect(card.locationLabel).toContain("Approximate zone");
    expect(card.locationLabel).toContain(PRIVATE_ZONE);
    expect(card.locationLabel).toContain("KE");
    expect(card.title).toContain("90-Day Survival Verified");
    expect(card.text).toContain("90-Day Survival Verified");

    const combined = [
      card.title,
      card.text,
      card.shareUrl,
      card.ogImageUrl,
      card.locationLabel,
      decodeURIComponent(card.ogImageUrl),
    ].join("\n");
    expectNoPrivateCoordinates(combined);
    expect(combined).not.toMatch(/[?&](lat|lng|latitude|longitude)=/i);
    expect(card.ogImageUrl).toContain("kind=milestone");
    expect(card.ogImageUrl).toContain("stage=SURVIVAL_90D");
    expect(card.ogImageUrl).toContain("location=");
    expect(card.ogImageUrl).toContain("verifiedAt=");
  });

  it("falls back to a privacy-shielded label when h3Res9 is missing", () => {
    const card = buildMilestoneProofCard({
      origin: ORIGIN,
      treeId: TREE_ID,
      stage: "PLANTING",
      isPublicExactPin: false,
      latitude: PRIVATE_LAT,
      longitude: PRIVATE_LNG,
      h3Res9: null,
    });

    expect(card.locationLabel).toBe("Privacy-shielded zone");
    expect(card.title).toContain("Day-0 Planting Verified");
    expectNoPrivateCoordinates(card.text);
  });

  it("includes a public pin label for opt-in exact-pin trees", () => {
    const card = buildMilestoneProofCard({
      origin: ORIGIN,
      treeId: TREE_ID,
      stage: "SURVIVAL_365D",
      speciesName: "Acacia",
      verifiedAt: new Date("2027-01-01T00:00:00.000Z"),
      isPublicExactPin: true,
      latitude: 6.524379,
      longitude: 3.379206,
      h3Res9: "8928308280fffff",
      countryCode: "NG",
    });

    expect(card.locationLabel).toBe("NG · Public pin 6.5244, 3.3792");
    expect(card.title).toContain("1-Year Survival Verified");
    expect(card.ogImageUrl).toContain("exact=1");
    expect(card.ogImageUrl).not.toMatch(/[?&](lat|lng|latitude|longitude)=/i);
  });

  it("attaches ?ref=<username> only when a referrer username is present", () => {
    const signedIn = buildMilestoneProofCard({
      origin: `${ORIGIN}/`,
      treeId: TREE_ID,
      stage: "PLANTING",
      isPublicExactPin: false,
      h3Res9: PRIVATE_H3,
      referrerUsername: " @alice ",
    });
    expect(signedIn.shareUrl).toBe(
      `${ORIGIN}/trees/${encodeURIComponent(TREE_ID)}?ref=alice`,
    );

    const anonymous = buildMilestoneProofCard({
      origin: ORIGIN,
      treeId: TREE_ID,
      stage: "PLANTING",
      isPublicExactPin: false,
      h3Res9: PRIVATE_H3,
      referrerUsername: null,
    });
    expect(anonymous.shareUrl).toBe(
      `${ORIGIN}/trees/${encodeURIComponent(TREE_ID)}`,
    );
    expect(anonymous.shareUrl).not.toContain("ref=");
  });

  it("passes only Cloudinary images to the OG route", () => {
    const cloudinary = buildMilestoneProofCard({
      origin: ORIGIN,
      treeId: TREE_ID,
      stage: "PLANTING",
      isPublicExactPin: false,
      h3Res9: PRIVATE_H3,
      imageUrl: "https://res.cloudinary.com/demo/image/upload/tree.jpg",
    });
    expect(decodeURIComponent(cloudinary.ogImageUrl)).toContain(
      "image=https://res.cloudinary.com/demo/image/upload/tree.jpg",
    );

    const untrusted = buildMilestoneProofCard({
      origin: ORIGIN,
      treeId: TREE_ID,
      stage: "PLANTING",
      isPublicExactPin: false,
      h3Res9: PRIVATE_H3,
      imageUrl: "https://evil.example.com/tree.jpg",
    });
    expect(untrusted.ogImageUrl).not.toContain("image=");
  });
});

describe("buildAdoptionProofCard", () => {
  it("never leaks raw coordinates for privacy-shielded adoption cards", () => {
    const card = buildAdoptionProofCard({
      origin: ORIGIN,
      scope: "tree",
      treeId: TREE_ID,
      label: "Oak · Tree #123456",
      guardianName: "@alice",
      dedication: "For Mom",
      activatedAt: "2027-01-02T00:00:00.000Z",
      isPublicExactPin: false,
      latitude: PRIVATE_LAT,
      longitude: PRIVATE_LNG,
      zoneCode: PRIVATE_H3,
      countryCode: "ke",
      referrerUsername: "alice",
    });

    expect(card.guardianLabel).toBe("Tree Guardian");
    expect(card.title).toContain("Tree Guardian");
    expect(card.title).toContain("Oak · Tree #123456");
    expect(card.text).toContain("For Mom");
    expect(card.text).toContain("does not confer legal land or tree ownership");
    expect(card.locationLabel).toContain("Approximate zone");
    expect(card.locationLabel).toContain(PRIVATE_ZONE);
    expect(card.shareUrl).toBe(
      `${ORIGIN}/trees/${encodeURIComponent(TREE_ID)}?ref=alice`,
    );
    expect(card.ogImageUrl).toContain("kind=adoption");
    expect(card.ogImageUrl).toContain("scope=tree");
    expect(card.ogImageUrl).toContain("dedication=For%20Mom");

    const combined = [
      card.title,
      card.text,
      card.shareUrl,
      card.ogImageUrl,
      card.locationLabel,
      decodeURIComponent(card.ogImageUrl),
    ].join("\n");
    expectNoPrivateCoordinates(combined);
    expect(combined).not.toMatch(/[?&](lat|lng|latitude|longitude)=/i);
  });

  it("builds a privacy-safe Hex Guardian card without coordinates", () => {
    const card = buildAdoptionProofCard({
      origin: `${ORIGIN}/`,
      scope: "hex",
      h3Res8: PRIVATE_H3,
      label: "H3-8928308 neighborhood hex",
      dedication: "For the block",
      isPublicExactPin: false,
      latitude: PRIVATE_LAT,
      longitude: PRIVATE_LNG,
      zoneCode: "H3-8928308",
      countryCode: "KE",
    });

    expect(card.guardianLabel).toBe("Hex Guardian");
    expect(card.title).toBe("Hex Guardian · H3-8928308 neighborhood hex");
    expect(card.locationLabel).toBe("KE · Approximate zone H3-8928308");
    expect(card.shareUrl).toBe(`${ORIGIN}/trees`);
    expect(card.ogImageUrl).toContain("kind=adoption");
    expect(card.ogImageUrl).toContain("scope=hex");
    expectNoPrivateCoordinates(
      [
        card.title,
        card.text,
        card.shareUrl,
        card.ogImageUrl,
        decodeURIComponent(card.ogImageUrl),
      ].join("\n"),
    );
  });

  it("only includes public pin coordinates when the tree opts in", () => {
    const card = buildAdoptionProofCard({
      origin: ORIGIN,
      scope: "tree",
      treeId: TREE_ID,
      label: "Acacia · Tree #123456",
      isPublicExactPin: true,
      latitude: 6.524379,
      longitude: 3.379206,
      zoneCode: "H3-8928308",
      countryCode: "NG",
    });

    expect(card.locationLabel).toBe("NG · Public pin 6.5244, 3.3792");
    expect(card.ogImageUrl).toContain("exact=1");
    expect(card.ogImageUrl).not.toMatch(/[?&](lat|lng|latitude|longitude)=/i);
  });
});

describe("buildPayoutProofCard", () => {
  it("omits exact Pi amounts and sets hideAmount=1 when hidden or missing", () => {
    const hidden = buildPayoutProofCard({
      origin: ORIGIN,
      kind: "epoch",
      label: "Work pool payout · Cycle #12",
      amountPi: 42.5,
      hideAmount: true,
      claimedAt: "2027-01-01T00:00:00.000Z",
    });

    expect(hidden.title).toContain("Verified Pi Mainnet Payout");
    expect(hidden.title).not.toContain("42.5");
    expect(hidden.text).not.toContain("42.5");
    expect(hidden.ogImageUrl).not.toContain("42.5");
    expect(decodeURIComponent(hidden.ogImageUrl)).not.toContain("42.5");
    expect(hidden.ogImageUrl).toContain("hideAmount=1");
    expect(hidden.ogImageUrl).not.toContain("amount=");
    expect(hidden.ogImageUrl).toContain("kind=payout");

    const missing = buildPayoutProofCard({
      origin: ORIGIN,
      kind: "bounty",
      label: "Riverside bounty · 90-Day",
      amountPi: null,
      hideAmount: false,
    });
    expect(missing.title).toContain("Verified Pi Mainnet Payout");
    expect(missing.ogImageUrl).toContain("hideAmount=1");
    expect(missing.ogImageUrl).not.toContain("amount=");
  });

  it("formats visible Pi amounts cleanly", () => {
    const card = buildPayoutProofCard({
      origin: ORIGIN,
      kind: "epoch",
      label: "Work pool payout · Cycle #12",
      amountPi: 42.50001,
      hideAmount: false,
      claimedAt: "2027-01-01T00:00:00.000Z",
    });

    expect(card.title).toContain("42.5 π");
    expect(card.text).toContain("42.5 π");
    expect(decodeURIComponent(card.ogImageUrl)).toContain("amount=42.5");
    expect(card.ogImageUrl).not.toContain("hideAmount=1");
  });

  it("preserves referral attribution on the public proof page", () => {
    const signedIn = buildPayoutProofCard({
      origin: ORIGIN,
      kind: "bounty",
      label: "Riverside bounty",
      amountPi: 10,
      referrerUsername: "bob",
    });
    expect(signedIn.shareUrl).toBe(`${ORIGIN}/revenue-pots?ref=bob`);

    const anonymous = buildPayoutProofCard({
      origin: ORIGIN,
      kind: "bounty",
      label: "Riverside bounty",
      amountPi: 10,
      referrerUsername: null,
    });
    expect(anonymous.shareUrl).toBe(`${ORIGIN}/revenue-pots`);
    expect(anonymous.shareUrl).not.toContain("ref=");
  });
});

describe("shareViaPiOrFallback", () => {
  const payload = {
    title: "MitiMara proof",
    text: "Day-0 Planting Verified · Tree #123456",
    url: "https://mitimara.com/trees/tree_1",
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("prefers Pi.openShareDialog inside Pi Browser", async () => {
    const openShareDialog = vi.fn().mockResolvedValue(undefined);
    const webShare = vi.fn();
    vi.stubGlobal("window", { Pi: { openShareDialog } });
    vi.stubGlobal("document", { referrer: "" });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 PiBrowser/2.1",
      share: webShare,
      clipboard: { writeText: vi.fn() },
    });

    const result = await shareViaPiOrFallback(payload);

    expect(result).toEqual({ method: "pi" });
    expect(openShareDialog).toHaveBeenCalledWith(
      payload.title,
      `${payload.text}\n${payload.url}`,
    );
    expect(webShare).not.toHaveBeenCalled();
  });

  it("falls back to navigator.share outside Pi Browser", async () => {
    const webShare = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", { referrer: "" });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 Chrome/120",
      share: webShare,
      clipboard: { writeText: vi.fn() },
    });

    const result = await shareViaPiOrFallback(payload);

    expect(result).toEqual({ method: "web_share" });
    expect(webShare).toHaveBeenCalledWith({
      title: payload.title,
      text: payload.text,
      url: payload.url,
    });
  });

  it("treats an AbortError from navigator.share as a clean cancellation", async () => {
    const abortError = new Error("Share canceled");
    abortError.name = "AbortError";
    const webShare = vi.fn().mockRejectedValue(abortError);
    const writeText = vi.fn();
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", { referrer: "" });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 Chrome/120",
      share: webShare,
      clipboard: { writeText },
    });

    const result = await shareViaPiOrFallback(payload);

    expect(result.method).toBe("web_share");
    expect(result.cancelled).toBe(true);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the proof text and URL to the clipboard when no native share exists", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", { referrer: "" });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 Chrome/120",
      clipboard: { writeText },
    });

    const result = await shareViaPiOrFallback(payload);

    expect(result).toEqual({ method: "clipboard" });
    expect(writeText).toHaveBeenCalledWith(`${payload.text}\n${payload.url}`);
  });
});
