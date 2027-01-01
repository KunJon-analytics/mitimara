
import { subMonths } from "date-fns";
import { describe, expect, it } from "vitest";

import { MONTHS_BEFORE_TREES_ARCHIVE } from "@/config/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import { treeStepId } from "@/lib/trees/workers";

import { NOW, makeMilestone, makeReport, makeTree } from "./fixtures";

describe("TreeWorkers.archiveOutdated", () => {
  it("archives stale PLANTED/LISTED trees and stale fake MATURED trees while excluding archived, authentic matured, and PENDING-report fake matured trees", async () => {
    const cutoff = subMonths(NOW, MONTHS_BEFORE_TREES_ARCHIVE);
    const old = new Date(cutoff.getTime() - 24 * 60 * 60 * 1000);
    const fresh = new Date(cutoff.getTime() + 24 * 60 * 60 * 1000);

    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({ id: "planted-old", status: "PLANTED", updatedAt: old }),
          makeTree({ id: "listed-old", status: "LISTED", updatedAt: old }),
          makeTree({ id: "planted-fresh", status: "PLANTED", updatedAt: fresh }),
          makeTree({
            id: "fake-matured-old",
            status: "MATURED",
            isAuthentic: false,
            updatedAt: old,
          }),
          makeTree({
            id: "fake-matured-pending",
            status: "MATURED",
            isAuthentic: false,
            updatedAt: old,
          }),
          makeTree({
            id: "fake-matured-resolved",
            status: "MATURED",
            isAuthentic: false,
            updatedAt: old,
          }),
          makeTree({
            id: "authentic-matured-old",
            status: "MATURED",
            isAuthentic: true,
            updatedAt: old,
          }),
          makeTree({
            id: "already-archived",
            status: "PLANTED",
            updatedAt: old,
            archivedAt: NOW,
          }),
          makeTree({
            id: "verifying-old",
            status: "VERIFYING",
            updatedAt: old,
          }),
        ],
        reports: [
          makeReport({
            id: "report-pending",
            treeId: "fake-matured-pending",
            status: "PENDING",
          }),
          makeReport({
            id: "report-resolved",
            treeId: "fake-matured-resolved",
            status: "AGREED",
            resolver: "admin",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.archiveOutdated(steps);

    expect(result).toEqual({ archivedCount: 4 });
    expect(steps.runCounts[treeStepId.archiveOutdated]).toBe(1);

    const snapshot = harness.stores.snapshot();
    const archivedIds = snapshot.trees
      .filter((tree) => tree.archivedAt !== null)
      .map((tree) => tree.id)
      .sort();
    expect(archivedIds).toEqual(
      [
        "already-archived",
        "fake-matured-old",
        "fake-matured-resolved",
        "listed-old",
        "planted-old",
      ].sort(),
    );
    expect(
      snapshot.trees.find((tree) => tree.id === "fake-matured-pending")
        ?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "authentic-matured-old")
        ?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "planted-fresh")?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "verifying-old")?.archivedAt,
    ).toBeNull();
  });

  it("skips trees with AI_SCREENING, AI_PENDING_RETRY, or OPEN_JURY milestones", async () => {
    const cutoff = subMonths(NOW, MONTHS_BEFORE_TREES_ARCHIVE);
    const old = new Date(cutoff.getTime() - 24 * 60 * 60 * 1000);

    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({ id: "screening-old", status: "LISTED", updatedAt: old }),
          makeTree({ id: "retry-old", status: "LISTED", updatedAt: old }),
          makeTree({ id: "jury-old", status: "PLANTED", updatedAt: old }),
          makeTree({ id: "normal-old", status: "LISTED", updatedAt: old }),
        ],
        milestones: [
          makeMilestone({
            id: "m-screening",
            treeId: "screening-old",
            status: "AI_SCREENING",
          }),
          makeMilestone({
            id: "m-retry",
            treeId: "retry-old",
            status: "AI_PENDING_RETRY",
          }),
          makeMilestone({
            id: "m-jury",
            treeId: "jury-old",
            status: "OPEN_JURY",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.archiveOutdated(steps);

    expect(result).toEqual({ archivedCount: 1 });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.trees.find((tree) => tree.id === "screening-old")?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "retry-old")?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "jury-old")?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "normal-old")?.archivedAt,
    ).toEqual(NOW);
  });

  it("does not archive editable trees that have a PENDING report", async () => {
    const cutoff = subMonths(NOW, MONTHS_BEFORE_TREES_ARCHIVE);
    const old = new Date(cutoff.getTime() - 24 * 60 * 60 * 1000);

    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({ id: "planted-pending", status: "PLANTED", updatedAt: old }),
          makeTree({ id: "listed-pending", status: "LISTED", updatedAt: old }),
        ],
        reports: [
          makeReport({
            id: "report-planted-pending",
            treeId: "planted-pending",
            status: "PENDING",
          }),
          makeReport({
            id: "report-listed-pending",
            treeId: "listed-pending",
            status: "PENDING",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.archiveOutdated(steps);

    expect(result).toEqual({ archivedCount: 0 });
    expect(harness.stores.trees.get("planted-pending")?.archivedAt).toBeNull();
    expect(harness.stores.trees.get("listed-pending")?.archivedAt).toBeNull();
  });
});
