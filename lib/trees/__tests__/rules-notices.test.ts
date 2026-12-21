
import { describe, expect, it } from "vitest";

import {
  buildTreeEventId,
  formatReportResolvedNotice,
  formatTreeMaturedNotice,
} from "@/lib/trees/rules";

describe("buildTreeEventId", () => {
  const t1 = new Date("2026-12-21T10:00:00.000Z");
  const t2 = new Date("2026-12-21T10:00:01.000Z");

  it("changes infoUpdated IDs for distinct updatedAt timestamps", () => {
    expect(buildTreeEventId.infoUpdated("tree-1", t1)).not.toBe(
      buildTreeEventId.infoUpdated("tree-1", t2),
    );
    expect(buildTreeEventId.infoUpdated("tree-1", t1)).toBe(
      buildTreeEventId.infoUpdated("tree-1", new Date(t1.getTime())),
    );
  });

  it("is deterministic across all event and Telegram IDs", () => {
    const ids = {
      treePlanted: () => buildTreeEventId.treePlanted("tree-1"),
      infoUpdated: () => buildTreeEventId.infoUpdated("tree-1", t1),
      evidenceAdded: () => buildTreeEventId.evidenceAdded("evidence-1"),
      verificationAdded: () =>
        buildTreeEventId.verificationAdded("verification-1"),
      verificationCompleted: () =>
        buildTreeEventId.verificationCompleted("tree-1"),
      treeReported: () => buildTreeEventId.treeReported("report-1"),
      reportResolved: () => buildTreeEventId.reportResolved("report-1"),
      tgTreePlanted: () => buildTreeEventId.tgTreePlanted("tree-1"),
      tgTreeInfoUpdated: () => buildTreeEventId.tgTreeInfoUpdated("tree-1", t1),
      tgEvidenceAdded: () => buildTreeEventId.tgEvidenceAdded("evidence-1"),
      tgVerificationAdded: () =>
        buildTreeEventId.tgVerificationAdded("verification-1"),
      tgTreeMatured: () => buildTreeEventId.tgTreeMatured("tree-1"),
      tgTreeReported: () => buildTreeEventId.tgTreeReported("report-1"),
      tgReportResolved: () => buildTreeEventId.tgReportResolved("report-1"),
    };

    for (const buildId of Object.values(ids)) {
      const first = buildId();
      expect(typeof first).toBe("string");
      expect(first.length).toBeGreaterThan(0);
      expect(buildId()).toBe(first);
    }
  });
});

describe("Telegram HTML formatters", () => {
  const config = { appUrl: "https://example.com/", siteName: "MitiMara" };

  it("renders formatReportResolvedNotice with the pre-resolution verdict for all 4 combinations", () => {
    const base = {
      reportId: "report-123456",
      treeId: "tree-abcdef",
      resolver: "admin-1",
      notes: "Checked all evidence carefully.",
    };

    const agreedReal = formatReportResolvedNotice(
      { ...base, resolution: "AGREED", treeWasAuthentic: true },
      config,
    );
    expect(agreedReal).toContain("❌");
    expect(agreedReal).toContain("REPORT RESOLUTION");
    expect(agreedReal).toContain(
      "Tree marked as FAKE. Reporter +2 policing points. Planter -30.00 points. Verifiers adjusted.",
    );
    expect(agreedReal).toContain("https://example.com/app/reports/report-123456");
    expect(agreedReal).toContain("https://example.com/app/tree/tree-abcdef");
    expect(agreedReal).toContain("AGREED");
    expect(agreedReal).toContain("admin-1");

    const agreedFake = formatReportResolvedNotice(
      { ...base, resolution: "AGREED", treeWasAuthentic: false },
      config,
    );
    expect(agreedFake).toContain("✅");
    expect(agreedFake).toContain(
      "Tree restored as REAL. Planter +30.00 points. Verifiers adjusted.",
    );

    const declinedReal = formatReportResolvedNotice(
      { ...base, resolution: "DECLINED", treeWasAuthentic: true },
      config,
    );
    expect(declinedReal).toContain("✅");
    expect(declinedReal).toContain("Tree remains REAL. No point changes.");
    expect(declinedReal).toContain("DECLINED");

    const declinedFake = formatReportResolvedNotice(
      { ...base, resolution: "DECLINED", treeWasAuthentic: false },
      config,
    );
    expect(declinedFake).toContain("🗑️");
    expect(declinedFake).toContain("Fake tree archived. No point changes.");
  });

  it("truncates long report resolution notes to 100 characters", () => {
    const notes = "x".repeat(120);
    const message = formatReportResolvedNotice(
      {
        reportId: "report-123456",
        treeId: "tree-abcdef",
        resolution: "DECLINED",
        resolver: "admin-1",
        notes,
        treeWasAuthentic: true,
      },
      config,
    );
    expect(message).toContain(`${"x".repeat(100)}...`);
    expect(message).not.toContain("x".repeat(101));
  });

  it("renders formatTreeMaturedNotice with evidence links and report URL only for authentic trees", () => {
    const authentic = formatTreeMaturedNotice(
      {
        treeId: "tree-1",
        isAuthentic: true,
        mediaEvidence: [
          { url: "https://cdn.example.com/one.jpg", type: "IMAGE" },
          { url: "https://cdn.example.com/two.jpg", type: "IMAGE" },
        ],
      },
      config,
    );
    expect(authentic).toContain("https://example.com/app/tree/tree-1");
    expect(authentic).toContain("<i>REAL</i>");
    expect(authentic).toContain(
      "<a href='https://cdn.example.com/one.jpg'>Evidence 1</a>",
    );
    expect(authentic).toContain(
      "<a href='https://cdn.example.com/two.jpg'>Evidence 2</a>",
    );
    expect(authentic).toContain(
      "https://example.com/app/tree/tree-1/report",
    );

    const fake = formatTreeMaturedNotice(
      {
        treeId: "tree-1",
        isAuthentic: false,
        mediaEvidence: [
          { url: "https://cdn.example.com/one.jpg", type: "IMAGE" },
        ],
      },
      config,
    );
    expect(fake).toContain("<i>FAKE</i>");
    expect(fake).not.toContain("https://cdn.example.com/one.jpg");
    expect(fake).not.toContain("/report");
  });
});
