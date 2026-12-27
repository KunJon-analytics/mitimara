import { v2 as cloudinary } from "cloudinary";
import { UTApi } from "uploadthing/server";

import { env } from "@/env.mjs";
import { prisma } from "@/lib/prisma";

import {
  createCloudinaryAssetInspector,
  createCloudinaryFileDeleter,
  createCloudinaryUploadSigner,
  createInngestMediaStepPort,
  createPrismaMediaReferences,
  createUploadThingFileDeleter,
} from "./adapters";
import { createMediaStorage } from "./core";
import type { MediaDeps, MediaStorage, MediaWorkers } from "./types";
import { createMediaWorkers } from "./workers";

let cachedDeps: MediaDeps | undefined;
let cachedStorage: MediaStorage | undefined;
let cachedWorkers: MediaWorkers | undefined;

function getMediaDeps(): MediaDeps {
  if (!cachedDeps) {
    cloudinary.config({
      cloud_name: env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
      api_key: env.NEXT_PUBLIC_CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
    });
    const utapi = new UTApi({ token: env.UPLOADTHING_TOKEN });

    cachedDeps = {
      config: {
        cloudinaryCloudName: env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
      },
      signer: createCloudinaryUploadSigner(
        cloudinary.utils,
        env.CLOUDINARY_API_SECRET,
      ),
      cloudinaryInspector: createCloudinaryAssetInspector(cloudinary.api),
      cloudinaryDeleter: createCloudinaryFileDeleter(cloudinary.uploader),
      uploadThingDeleter: createUploadThingFileDeleter(utapi),
      references: createPrismaMediaReferences(prisma),
    };
  }
  return cachedDeps;
}

export function getMediaStorage(): MediaStorage {
  if (!cachedStorage) {
    cachedStorage = createMediaStorage(getMediaDeps());
  }
  return cachedStorage;
}

export function getMediaWorkers(): MediaWorkers {
  if (!cachedWorkers) {
    cachedWorkers = createMediaWorkers(getMediaDeps());
  }
  return cachedWorkers;
}

export const mediaStorage: MediaStorage = {
  signTreeEvidenceUpload: (input) =>
    getMediaStorage().signTreeEvidenceUpload(input),
  inspectAndValidateUpload: (input) =>
    getMediaStorage().inspectAndValidateUpload(input),
  validateTreeEvidence: (input) =>
    getMediaStorage().validateTreeEvidence(input),
  planEvidenceDeletion: (input) =>
    getMediaStorage().planEvidenceDeletion(input),
};

export const mediaWorkers: MediaWorkers = {
  deleteFile: (job, steps) => getMediaWorkers().deleteFile(job, steps),
};

export { createInngestMediaStepPort };
