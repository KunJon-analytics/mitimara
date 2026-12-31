import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildLiveRulesFactSheet,
  loadRepoKnowledgeDocuments,
} from "@/lib/ai/knowledge";

describe("buildLiveRulesFactSheet", () => {
  it("generates a live technical fact sheet from config rules and site config", () => {
    const doc = buildLiveRulesFactSheet();

    expect(doc.source).toBe("/docs/points-and-rewards");
    expect(doc.title).toBe("MitiMara Live Rules Reference");
    expect(doc.layer).toBe("technical");

    expect(doc.content).toContain("live on Pi Mainnet");
    expect(doc.content).not.toContain("29 countries");
    expect(doc.content).toContain("Trust-tier-adjusted stakes");
    expect(doc.content).toContain("Flat operational fees");
    expect(doc.content).toContain("5 base points");
    expect(doc.content).toContain("3 base points");
    expect(doc.content).toContain("2 base points");
    expect(doc.content).toContain("Request an AI Tree Recommendation: 2 points");
    expect(doc.content).toContain("Create a Local Bounty: 5 points");
    expect(doc.content).toContain("500-point balance");
    expect(doc.content).toContain(
      "top-ups pause at 500 points and resume when the balance drops below 500",
    );
    expect(doc.content).toContain("three live inbound Pi flows on Pi Mainnet");
    expect(doc.content).toContain("Donations via /donate");
    expect(doc.content).toContain("1 Pi Supporter subscriptions");
    expect(doc.content).toContain("Local Bounty deposits");
    expect(doc.content).toContain("70% Planter / Verifier Rewards Pot");
    expect(doc.content).toContain("5% Community Policing Rewards Pot");
    expect(doc.content).toContain("5% Referral Rewards Pot");
    expect(doc.content).toContain("20% Platform Development Pot");
    expect(doc.content).toContain("28 days");
  });

  it("renders a live country count only when positive and never prints zero countries", () => {
    expect(buildLiveRulesFactSheet(7).content).toContain(
      "live on Pi Mainnet across 7 countries.",
    );
    expect(buildLiveRulesFactSheet(0).content).toContain(
      "live on Pi Mainnet.",
    );
    expect(buildLiveRulesFactSheet(0).content).not.toContain("0 countries");
    expect(buildLiveRulesFactSheet(0).content).not.toContain(
      "undefined countries",
    );
  });
});

describe("loadRepoKnowledgeDocuments", () => {
  it("loads docs, blogs, about, roadmap, mara help, and the live rules fact sheet", async () => {
    const docs = await loadRepoKnowledgeDocuments();
    const byLayer = {
      plain: docs.filter((doc) => doc.layer === "plain").length,
      technical: docs.filter((doc) => doc.layer === "technical").length,
      app: docs.filter((doc) => doc.layer === "app").length,
    };

    expect(byLayer).toEqual({ plain: 14, technical: 6, app: 3 });
    expect(docs).toHaveLength(23);

    const sources = docs.map((doc) => doc.source);
    expect(sources).toEqual(
      expect.arrayContaining([
        "/docs/verification-and-survival",
        "/docs/points-and-rewards",
        "/docs/local-bounties-and-escrow",
        "/docs/policing-and-disputes",
        "/docs/pi-signin-and-payments",
        "/about",
        "/roadmap",
        "/app",
        "/blog/how-to-plant-a-tree",
        "/blog/how-to-verify-a-tree",
        "/blog/introducing-mitimara",
        "/blog/introducing-mitimara-community-policing",
        "/blog/mitimara-ai-tree-recommendation-system",
        "/blog/mitimara-city-bounty-contests",
        "/blog/mitimara-dual-point-system",
        "/blog/mitimara-economic-model",
        "/blog/mitimara-v2-dmrv-and-reward-epochs",
        "/blog/planting-trees-on-your-farm-or-yard",
        "/blog/earn-pi-checking-nearby-trees",
        "/blog/sponsor-a-local-tree-drive-with-pi",
      ]),
    );

    const docsSources = docs
      .filter((doc) => doc.layer === "technical")
      .map((doc) => doc.source);
    expect(docsSources).toEqual([
      "/docs/local-bounties-and-escrow",
      "/docs/pi-signin-and-payments",
      "/docs/points-and-rewards",
      "/docs/points-and-rewards",
      "/docs/policing-and-disputes",
      "/docs/verification-and-survival",
    ]);
    expect(docs.some((doc) => doc.title === "MitiMara Live Rules Reference")).toBe(
      true,
    );
    expect(
      docs.some((doc) => doc.layer === "app" && doc.source === "/app"),
    ).toBe(true);

    const maraTitles = [
      "MitiMara Quick Help Guide",
      "MitiMara App Screens Walkthrough",
      "MitiMara Troubleshooting and Recovery Guide",
    ];
    for (const title of maraTitles) {
      expect(
        docs.some(
          (doc) =>
            doc.layer === "app" && doc.source === "/app" && doc.title === title,
        ),
        title,
      ).toBe(true);
    }
    expect(docs.filter((doc) => doc.layer === "app")).toHaveLength(3);
  });

  it("strips frontmatter and JSX, interpolates placeholders, and never leaks siteName or tree detail URLs", async () => {
    const docs = await loadRepoKnowledgeDocuments();
    const combined = docs.map((doc) => doc.content).join("\n");

    expect(combined).not.toContain("{siteName}");
    expect(combined).not.toContain("{CUTOFF_VERIFICATIONS}");
    expect(combined).not.toMatch(/\{\{?[A-Za-z_][A-Za-z0-9_]*\}?\}/);
    expect(combined).not.toContain("<ContactUs");
    expect(combined).not.toMatch(/\/trees\/[^/\s)]+/i);
    expect(combined).not.toMatch(/^title:\s/m);
    expect(combined).toContain("About MitiMara");

    const verification = docs.find(
      (doc) => doc.source === "/docs/verification-and-survival",
    );
    expect(verification?.content).toContain("2-of-3");
    expect(verification?.content).toContain("2 Tree Evidence items per Tree");
  });

  it("is deterministic and sorted by layer then source", async () => {
    const first = await loadRepoKnowledgeDocuments();
    const second = await loadRepoKnowledgeDocuments();

    expect(first.map((doc) => `${doc.layer}:${doc.source}:${doc.title}`)).toEqual(
      second.map((doc) => `${doc.layer}:${doc.source}:${doc.title}`),
    );

    const sorted = [...first].sort(
      (a, b) =>
        a.layer.localeCompare(b.layer) ||
        a.source.localeCompare(b.source) ||
        a.title.localeCompare(b.title),
    );
    expect(first).toEqual(sorted);
  });

  it("supports an explicit rootDir with CRLF and unresolved-looking placeholders", async () => {
    const root = await mkdtemp(join(tmpdir(), "mitimara-knowledge-"));
    try {
      await mkdir(join(root, "content", "docs"), { recursive: true });
      await mkdir(join(root, "content", "blog"), { recursive: true });
      await mkdir(join(root, "content", "mara"), { recursive: true });
      await writeFile(
        join(root, "content", "docs", "sample.mdx"),
        [
          "---",
          'title: "Sample Rules"',
          "---",
          "",
          "# Sample Rules",
          "",
          "## Quorum",
          "",
          "Need {CUTOFF_VERIFICATIONS}-of-{maxNoOfTreeVerifications} checks on {siteName}.",
          "",
          "<ContactUs />",
          "",
        ].join("\r\n"),
        "utf8",
      );
      await writeFile(
        join(root, "content", "blog", "sample-post.mdx"),
        "---\r\ntitle: \"Sample Post\"\r\n---\r\n\r\n# Sample Post\r\n\r\nPlain words on {siteName}.\r\n",
        "utf8",
      );
      await writeFile(
        join(root, "content", "mara", "help.md"),
        "## Help\n\nOpen {siteName} in Pi Browser.\n",
        "utf8",
      );

      const docs = await loadRepoKnowledgeDocuments(root);
      const sample = docs.find((doc) => doc.source === "/docs/sample");
      expect(sample?.title).toBe("Sample Rules");
      expect(sample?.content).toContain("Need 2-of-3 checks on MitiMara.");
      expect(sample?.content).not.toContain("title:");
      expect(sample?.content).not.toContain("<ContactUs");
      expect(sample?.content).not.toContain("---");

      const post = docs.find((doc) => doc.source === "/blog/sample-post");
      expect(post?.layer).toBe("plain");
      expect(post?.title).toBe("Sample Post");
      expect(post?.content).toContain("Plain words on MitiMara.");

      const help = docs.find((doc) => doc.source === "/app");
      expect(help?.layer).toBe("app");
      expect(help?.title).toBe("help");
      expect(help?.content).toContain("Open MitiMara in Pi Browser.");
      expect(docs.some((doc) => doc.source === "/docs/points-and-rewards")).toBe(
        true,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
