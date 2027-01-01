import {
  buildTreeEventId,
  formatDisputePanelEscalatedNotice,
} from "../rules";
import type {
  DisputePanelAssignmentDto,
  DisputePanelVoteResult,
  TreeAdminCaller,
  TreeCaller,
  TreeDeps,
  TreePolicing,
  TreeResult,
} from "../types";
import {
  emitSafely,
  revalidateSafely,
  reportError,
  storeUnavailable,
} from "./shared";

export function createTreePolicing(deps: TreeDeps): TreePolicing {
  const { stores, now = () => new Date() } = deps;

  async function createTreeReport(
    caller: TreeCaller,
    input: { treeId: string; report: string; milestoneId?: string },
  ): Promise<TreeResult<{ reportId: string }>> {
    try {
      const result = await stores.policing.createReport(
        {
          callerId: caller.id,
          treeId: input.treeId,
          report: input.report,
          milestoneId: input.milestoneId,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.treeReported(result.reportId),
        name: "tree/tree.reported",
        data: {
          treeId: input.treeId,
          report: input.report,
          reporterId: caller.id,
          reportId: result.reportId,
          reporterUsername: result.reporterUsername,
          treeIsAuthentic: result.treeIsAuthentic,
        },
      });
      await revalidateSafely(deps, "tree/tree.reported");

      return { ok: true, reportId: result.reportId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function resolveReport(
    admin: TreeAdminCaller,
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
    },
  ): Promise<TreeResult<{ reportId: string }>> {
    try {
      const result = await stores.policing.resolveReport(
        {
          reportId: input.reportId,
          resolution: input.resolution,
          notes: input.notes,
          adminUsername: admin.username,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.reportResolved(result.reportId),
        name: "tree/report.resolved",
        data: {
          reportId: result.reportId,
          notes: input.notes,
          treeId: result.treeId,
          resolution: result.resolution,
          resolver: result.resolver,
          treeWasAuthentic: result.treeWasAuthentic,
          reporterId: result.reporterId,
          planterId: result.planterId,
        },
      });
      await revalidateSafely(deps, "tree/report.resolved");

      return { ok: true, reportId: result.reportId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function claimNextDisputePanelAssignment(
    caller: TreeCaller,
  ): Promise<TreeResult<DisputePanelAssignmentDto>> {
    try {
      return await stores.policing.claimNextDisputePanelAssignment(
        { panelistId: caller.id },
        now(),
      );
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function submitDisputePanelVote(
    caller: TreeCaller,
    input: {
      reportId: string;
      vote: "AGREED" | "DECLINED";
      notes: string;
    },
  ): Promise<TreeResult<DisputePanelVoteResult>> {
    if (input.vote !== "AGREED" && input.vote !== "DECLINED") {
      return {
        ok: false,
        failure: "invalid_vote",
        status: 400,
        message: "Dispute panel votes must be AGREED or DECLINED",
      };
    }
    try {
      const result = await stores.policing.submitDisputePanelVote(
        {
          panelistId: caller.id,
          reportId: input.reportId,
          vote: input.vote,
          notes: input.notes,
        },
        now(),
      );
      if (!result.ok) {
        return result;
      }

      if (result.autoResolved) {
        let context: Awaited<
          ReturnType<TreeDeps["stores"]["workers"]["getReportResolutionContext"]>
        > = null;
        try {
          context = await stores.workers.getReportResolutionContext(
            result.reportId,
          );
        } catch (error) {
          reportError(deps, error, "tree/report.resolved");
        }
        if (context) {
          const postResolutionTargetAuthentic =
            context.milestoneStatus != null
              ? context.milestoneStatus === "VERIFIED_AUTHENTIC"
              : context.treeIsAuthentic;
          const treeWasAuthentic =
            result.treeWasAuthentic ??
            (context.resolution === "AGREED"
              ? !postResolutionTargetAuthentic
              : postResolutionTargetAuthentic);
          const payload = {
            reportId: result.reportId,
            notes: context.notes || input.notes,
            treeId: context.treeId,
            resolution: context.resolution,
            resolver: context.resolver,
            treeWasAuthentic,
            ...(context.reporterId ? { reporterId: context.reporterId } : {}),
            ...(context.planterId ? { planterId: context.planterId } : {}),
          };
          await emitSafely(deps, {
            id: buildTreeEventId.reportResolved(result.reportId),
            name: "tree/report.resolved",
            data: payload,
          });
        }
      } else if (result.escalatedToAdmin) {
        await emitSafely(deps, {
          id: buildTreeEventId.tgDisputePanelEscalated(result.reportId),
          name: "notifications/telegram.post",
          data: {
            message: formatDisputePanelEscalatedNotice(
              { reportId: result.reportId },
              deps.config,
            ),
            type: "BUG_REPORT",
          },
        });
      }

      await revalidateSafely(deps, "tree/report.resolved");
      return result;
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function releaseDisputePanelAssignment(
    caller: TreeCaller,
    input: { reportId: string },
  ): Promise<TreeResult<{ reportId: string }>> {
    try {
      return await stores.policing.releaseDisputePanelAssignment(
        { panelistId: caller.id, reportId: input.reportId },
        now(),
      );
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  return {
    createTreeReport,
    resolveReport,
    claimNextDisputePanelAssignment,
    submitDisputePanelVote,
    releaseDisputePanelAssignment,
  };
}
