import * as z from "zod";

import * as $Enums from "@/generated/prisma/enums";
import type { NearbyTree, UnverifiedTreeSummary } from "@/lib/queries/types";

export function validateYouTubeUrl(url: string) {
  if (typeof url === "string" && url.trim().length > 0) {
    const regExp =
      /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=|\?v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    if (match && match[2].length == 11) {
      return match[2];
    }
    return false;
  }
  return false;
}

export const createTreeSchema = z.object({
  accessToken: z.string().min(1),
  localBountyId: z.string().min(1).optional(),
  speciesName: z.string().trim().min(1).max(120).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  isPublicExactPin: z.boolean().optional().default(false),
});

export type CreateTreeSchema = z.infer<typeof createTreeSchema>;

export const updateTreeLocationPrivacySchema = z.object({
  accessToken: z.string().min(1),
  treeId: z.string().min(1),
  isPublicExactPin: z.boolean(),
});

export type UpdateTreeLocationPrivacySchema = z.infer<
  typeof updateTreeLocationPrivacySchema
>;

export const SKIP_NEARBY_TREE_REASONS = [
  "UNREACHABLE",
  "BARRIER",
  "PRIVATE_PROPERTY",
  "OTHER",
] as const;

export type SkipNearbyTreeReason = (typeof SKIP_NEARBY_TREE_REASONS)[number];

export const skipNearbyTreeSchema = z.object({
  accessToken: z.string().min(1),
  treeId: z.string().min(1),
  reason: z
    .enum(SKIP_NEARBY_TREE_REASONS)
    .optional()
    .default("UNREACHABLE"),
});

export type SkipNearbyTreeSchema = z.infer<typeof skipNearbyTreeSchema>;

export const recommendTreeSchema = z.object({
  accessToken: z.string().min(1),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  requestId: z.string().uuid().optional(),
});

export type RecommendTreeSchema = z.infer<typeof recommendTreeSchema>;

export const getTreeCodeSchema = z.object({
  accessToken: z.string().min(1),
  treeId: z.string().min(1),
});

export type GetTreeCodeSchema = z.infer<typeof getTreeCodeSchema>;

export const editTreeInfoSchema = z.object({
  accessToken: z.string().min(1),
  treeId: z.string().min(1),
  additionalInfo: z.string().max(200).optional(),
});

export type EditTreeInfoSchema = z.infer<typeof editTreeInfoSchema>;

export const deleteEvidenceSchema = z.object({
  accessToken: z.string().min(1),
  evidenceId: z.string().min(1),
});

export type DeleteEvidenceSchema = z.infer<typeof deleteEvidenceSchema>;

export const treeEvidenceSchema = z
  .object({
    url: z.string().url(),
    accessToken: z.string().min(1),
    treeId: z.string().min(1),
    handle: z.string().optional(),
    type: z.nativeEnum($Enums.MediaType),
  })
  .refine(
    (data) => {
      if (data.type === "VIDEO") {
        return validateYouTubeUrl(data.url);
      } else {
        return true;
      }
    },
    {
      message: "Invalid YouTube URL",
      path: ["url"], // path of error
    }
  );

export type TreeEvidenceSchema = z.infer<typeof treeEvidenceSchema>;

export const treeVerificationSchema = z
  .object({
    url: z.string().url().optional(),
    accessToken: z.string().min(1),
    additionalInfo: z.string().max(200).optional(),
    isAuthentic: z.boolean(),
    treeId: z.string().min(1),
    type: z.nativeEnum($Enums.MediaType).optional(),
    code: z.string().min(1),
  })
  .refine(
    (data) => {
      if (data.type === "VIDEO" && data.url) {
        return validateYouTubeUrl(data.url);
      } else {
        return true;
      }
    },
    {
      message: "Invalid YouTube URL",
      path: ["url"], // path of error
    }
  );

export type TreeVerificationSchema = z.infer<typeof treeVerificationSchema>;

export type NearbyTreeReturnType = NearbyTree | null;

export type UnverifiedTrees = UnverifiedTreeSummary[];

const captureTimestampSchema = z
  .string()
  .min(1, { message: "Capture timestamp is required" })
  .refine((value) => Number.isFinite(Date.parse(value)), {
    message: "Capture timestamp must be a valid ISO date",
  });

export const milestoneEvidenceSubmissionSchema = z.object({
  accessToken: z.string().min(1),
  milestoneId: z.string().min(1),
  url: z.string().url(),
  handle: z.string().min(1),
  type: z.nativeEnum($Enums.MediaType).optional(),
  capturedLat: z.number().min(-90).max(90),
  capturedLng: z.number().min(-180).max(180),
  capturedAt: captureTimestampSchema,
  gpsAccuracyMeters: z.number().finite().min(0).nullable().optional(),
  gpsAltitudeMeters: z.number().finite().nullable().optional(),
  gpsSpeedMps: z.number().finite().min(0).nullable().optional(),
  isLandmarkPhoto: z.boolean().optional(),
});

export type MilestoneEvidenceSubmissionSchema = z.infer<
  typeof milestoneEvidenceSubmissionSchema
>;

export const contestAiRejectionSchema = z.object({
  accessToken: z.string().min(1),
  milestoneId: z.string().min(1),
  reason: z
    .string()
    .trim()
    .min(10, { message: "Explain why your photo is authentic (min 10 characters)" })
    .max(500, { message: "Contest reason must not exceed 500 characters" }),
});

export type ContestAiRejectionSchema = z.infer<
  typeof contestAiRejectionSchema
>;

export const localVerificationSubmissionSchema = z
  .object({
    accessToken: z.string().min(1),
    milestoneId: z.string().min(1),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    isAuthentic: z.boolean(),
    mediaUrl: z.string().url(),
    mediaHandle: z.string().min(1),
    capturedLat: z.number().min(-90).max(90),
    capturedLng: z.number().min(-180).max(180),
    capturedAt: captureTimestampSchema,
    additionalInfo: z.string().trim().max(200).optional(),
    videoUrl: z.string().url().optional(),
    gpsAccuracyMeters: z.number().finite().min(0).nullable().optional(),
    gpsAltitudeMeters: z.number().finite().nullable().optional(),
    gpsSpeedMps: z.number().finite().min(0).nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.videoUrl) {
        return Boolean(validateYouTubeUrl(data.videoUrl));
      }
      return true;
    },
    {
      message: "Invalid YouTube URL",
      path: ["videoUrl"],
    }
  );

export type LocalVerificationSubmissionSchema = z.infer<
  typeof localVerificationSubmissionSchema
>;

export const juryClaimSchema = z.object({
  accessToken: z.string().min(1),
});

export type JuryClaimSchema = z.infer<typeof juryClaimSchema>;

export const juryVoteSchema = z.object({
  accessToken: z.string().min(1),
  assignmentId: z.string().min(1),
  isAuthentic: z.boolean(),
  notes: z.string().trim().max(500).optional(),
});

export type JuryVoteSchema = z.infer<typeof juryVoteSchema>;

export const juryReleaseSchema = z.object({
  accessToken: z.string().min(1),
  assignmentId: z.string().min(1),
});

export type JuryReleaseSchema = z.infer<typeof juryReleaseSchema>;

export const disputePanelClaimSchema = z.object({
  accessToken: z.string().min(1),
});

export type DisputePanelClaimSchema = z.infer<typeof disputePanelClaimSchema>;

export const disputePanelVoteSchema = z.object({
  accessToken: z.string().min(1),
  reportId: z.string().min(1),
  vote: z.enum(["AGREED", "DECLINED"]),
  notes: z
    .string()
    .trim()
    .min(10, { message: "Notes must be at least 10 characters" })
    .max(500, { message: "Notes must not exceed 500 characters" }),
});

export type DisputePanelVoteSchema = z.infer<typeof disputePanelVoteSchema>;

export const disputePanelReleaseSchema = z.object({
  accessToken: z.string().min(1),
  reportId: z.string().min(1),
});

export type DisputePanelReleaseSchema = z.infer<
  typeof disputePanelReleaseSchema
>;

export type VerifyTreePhoto = {
  url: string;
  handle: string;
  capturedLat: number;
  capturedLng: number;
  capturedAt: string;
  gpsAccuracyMeters?: number | null;
  gpsAltitudeMeters?: number | null;
  gpsSpeedMps?: number | null;
};

export type VerifyTreeFormState = {
  videoUrl: string;
  isAuthentic: boolean | null;
  additionalInfo: string;
  photo: VerifyTreePhoto | null;
};

export const treeReportFormSchema = z.object({
  report: z
    .string()
    .min(20, {
      message: "Report must be at least 20 characters",
    })
    .max(1000, {
      message: "Report must not exceed 1000 characters",
    }),
  accessToken: z.string().min(1, {
    message: "User is not authenticated",
  }),
  treeId: z.string().min(1, {
    message: "User is not authenticated",
  }),
  milestoneId: z.string().min(1).optional(),
});

export type TreeReportFormSchema = z.infer<typeof treeReportFormSchema>;

export const resolutionFormSchema = z.object({
  resolution: z.enum(["AGREED", "DECLINED"], {
    error: "You must select a resolution",
  }),
  notes: z
    .string()
    .min(10, {
      message: "Notes must be at least 10 characters",
    })
    .max(500, {
      message: "Notes must not exceed 500 characters",
    }),
  reportId: z.string().min(1, {
    message: "There must be a report ID",
  }),
  accessToken: z.string().min(1, {
    message: "You must be logged in",
  }),
});

export type ResolutionFormValues = z.infer<typeof resolutionFormSchema>;
