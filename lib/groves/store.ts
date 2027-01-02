import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";

import type {
  GroveInsertData,
  GroveRecord,
  GroveStore,
  GroveUpdateData,
} from "./types";

const GROVE_SELECT = {
  id: true,
  slug: true,
  name: true,
  orgName: true,
  description: true,
  sponsorUserId: true,
  h3Coverage: true,
  boundaryGeoJson: true,
  centerLatitude: true,
  centerLongitude: true,
  plantingTarget: true,
  isPublicExactPin: true,
  isPublic: true,
  createdAt: true,
  updatedAt: true,
} as const;

type GroveRow = {
  id: string;
  slug: string;
  name: string;
  orgName: string | null;
  description: string | null;
  sponsorUserId: string;
  h3Coverage: string[];
  boundaryGeoJson: unknown;
  centerLatitude: number;
  centerLongitude: number;
  plantingTarget: number;
  isPublicExactPin: boolean;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function toBoundary(value: unknown): BountyBoundaryGeoJson | null {
  if (value === null || value === undefined) return null;
  return value as BountyBoundaryGeoJson;
}

function toRecord(row: GroveRow): GroveRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    orgName: row.orgName,
    description: row.description,
    sponsorUserId: row.sponsorUserId,
    h3Coverage: Array.isArray(row.h3Coverage) ? [...row.h3Coverage] : [],
    boundaryGeoJson: toBoundary(row.boundaryGeoJson),
    centerLatitude: row.centerLatitude,
    centerLongitude: row.centerLongitude,
    plantingTarget: row.plantingTarget,
    isPublicExactPin: row.isPublicExactPin === true,
    isPublic: row.isPublic !== false,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toWriteBoundary(
  value: BountyBoundaryGeoJson | null,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null
    ? Prisma.DbNull
    : (value as unknown as Prisma.InputJsonValue);
}

export function createPrismaGroveStore(prisma: PrismaClient): GroveStore {
  return {
    async findBySlug(slug: string): Promise<GroveRecord | null> {
      const row = (await prisma.grove.findUnique({
        where: { slug },
        select: GROVE_SELECT,
      })) as GroveRow | null;
      return row ? toRecord(row) : null;
    },

    async findById(id: string): Promise<GroveRecord | null> {
      const row = (await prisma.grove.findUnique({
        where: { id },
        select: GROVE_SELECT,
      })) as GroveRow | null;
      return row ? toRecord(row) : null;
    },

    async listBySponsor(sponsorUserId: string): Promise<GroveRecord[]> {
      const rows = (await prisma.grove.findMany({
        where: { sponsorUserId },
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
        select: GROVE_SELECT,
      })) as GroveRow[];
      return rows.map(toRecord);
    },

    async insert(data: GroveInsertData): Promise<GroveRecord> {
      const row = (await prisma.grove.create({
        data: {
          slug: data.slug,
          name: data.name,
          orgName: data.orgName,
          description: data.description,
          sponsorUserId: data.sponsorUserId,
          h3Coverage: [...data.h3Coverage],
          boundaryGeoJson: toWriteBoundary(data.boundaryGeoJson),
          centerLatitude: data.centerLatitude,
          centerLongitude: data.centerLongitude,
          plantingTarget: data.plantingTarget,
          isPublicExactPin: data.isPublicExactPin,
          isPublic: data.isPublic,
        },
        select: GROVE_SELECT,
      })) as GroveRow;
      return toRecord(row);
    },

    async update(id: string, data: GroveUpdateData): Promise<GroveRecord> {
      const updateData: Prisma.GroveUpdateInput = {
        ...(data.slug === undefined ? {} : { slug: data.slug }),
        ...(data.name === undefined ? {} : { name: data.name }),
        ...(data.orgName === undefined ? {} : { orgName: data.orgName }),
        ...(data.description === undefined
          ? {}
          : { description: data.description }),
        ...(data.h3Coverage === undefined
          ? {}
          : { h3Coverage: [...data.h3Coverage] }),
        ...(data.boundaryGeoJson === undefined
          ? {}
          : { boundaryGeoJson: toWriteBoundary(data.boundaryGeoJson) }),
        ...(data.centerLatitude === undefined
          ? {}
          : { centerLatitude: data.centerLatitude }),
        ...(data.centerLongitude === undefined
          ? {}
          : { centerLongitude: data.centerLongitude }),
        ...(data.plantingTarget === undefined
          ? {}
          : { plantingTarget: data.plantingTarget }),
        ...(data.isPublicExactPin === undefined
          ? {}
          : { isPublicExactPin: data.isPublicExactPin }),
        ...(data.isPublic === undefined ? {} : { isPublic: data.isPublic }),
      };
      const row = (await prisma.grove.update({
        where: { id },
        data: updateData,
        select: GROVE_SELECT,
      })) as GroveRow;
      return toRecord(row);
    },
  };
}
