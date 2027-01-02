import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import type { GroveCenterPrecision } from "@/lib/geo/h3";

export type { GroveCenterPrecision };

export type GroveCoordinatePrecision = "exact" | "h3_res9_approximate";

export type GroveAuditPackNetwork = "testnet" | "mainnet";

export type GroveValidationFailureCode =
  | "invalid_slug"
  | "slug_reserved"
  | "invalid_name"
  | "invalid_org_name"
  | "invalid_description"
  | "invalid_h3_coverage"
  | "invalid_coordinates"
  | "invalid_planting_target"
  | "invalid_boundary"
  | "invalid_flag";

export type GroveValidationFailure = Readonly<{
  ok: false;
  code: GroveValidationFailureCode;
  message: string;
  field?: string;
}>;

export type GroveValidationResult<T extends object> =
  | ({ readonly ok: true } & T)
  | GroveValidationFailure;

export type CreateGroveInput = Readonly<{
  slug: string;
  name: string;
  orgName?: string | null;
  description?: string | null;
  h3Coverage: readonly string[];
  boundaryGeoJson?: unknown | null;
  centerLatitude: number;
  centerLongitude: number;
  plantingTarget: number;
  isPublicExactPin?: boolean;
  isPublic?: boolean;
}>;

export type UpdateGroveInput = Readonly<{
  name?: string;
  orgName?: string | null;
  description?: string | null;
  h3Coverage?: readonly string[];
  boundaryGeoJson?: unknown | null;
  centerLatitude?: number;
  centerLongitude?: number;
  plantingTarget?: number;
  isPublicExactPin?: boolean;
  isPublic?: boolean;
}>;

export type ValidatedCreateGroveInput = Readonly<{
  slug: string;
  name: string;
  orgName: string | null;
  description: string | null;
  h3Coverage: string[];
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  centerLatitude: number;
  centerLongitude: number;
  plantingTarget: number;
  isPublicExactPin: boolean;
  isPublic: boolean;
}>;

export type ValidatedUpdateGroveInput = Readonly<{
  name?: string;
  orgName?: string | null;
  description?: string | null;
  h3Coverage?: string[];
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
  centerLatitude?: number;
  centerLongitude?: number;
  plantingTarget?: number;
  isPublicExactPin?: boolean;
  isPublic?: boolean;
}>;

export type GroveRecord = Readonly<{
  id: string;
  slug: string;
  name: string;
  orgName: string | null;
  description: string | null;
  sponsorUserId: string;
  h3Coverage: string[];
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  centerLatitude: number;
  centerLongitude: number;
  plantingTarget: number;
  isPublicExactPin: boolean;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
}>;

export type GroveInsertData = Readonly<
  Omit<GroveRecord, "id" | "createdAt" | "updatedAt">
>;

export type GroveUpdateData = Readonly<
  Partial<Omit<GroveInsertData, "sponsorUserId">>
>;

export type GroveStore = Readonly<{
  findBySlug(slug: string): Promise<GroveRecord | null>;
  findById(id: string): Promise<GroveRecord | null>;
  listBySponsor(sponsorUserId: string): Promise<GroveRecord[]>;
  insert(data: GroveInsertData): Promise<GroveRecord>;
  update(id: string, data: GroveUpdateData): Promise<GroveRecord>;
}>;

export type GroveMetrics = Readonly<{
  submittedTrees: number;
  verifiedPlantings: number;
  survived90Days: number;
  survived365Days: number;
  activeParticipants: number;
  linkedBountiesCount: number;
  rolloverBountiesCount: number;
  h3CellCount: number;
}>;

export type GroveSummary = Readonly<{
  id: string;
  slug: string;
  name: string;
  orgName: string | null;
  description: string | null;
  sponsorUsername: string | null;
  h3Coverage: string[];
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  centerLatitude: number;
  centerLongitude: number;
  centerPrecision: GroveCenterPrecision;
  plantingTarget: number;
  isPublicExactPin: boolean;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  metrics: GroveMetrics;
}>;

export type GrovePublicTreeItem = Readonly<{
  id: string;
  speciesName: string | null;
  status: string;
  isAuthentic: boolean;
  zoneCode: string;
  h3Res9: string;
  coordinatePrecision: GroveCoordinatePrecision;
  latitude: number;
  longitude: number;
  createdAt: string;
  verifiedAt: string | null;
}>;

export type GroveLinkedBounty = Readonly<{
  id: string;
  title: string;
  mode: string;
  totalBounty: number;
  bountyClaimed: number;
  paymentId: string | null;
  startDate: string;
  endDate: string;
  rolloverCycle: number;
  maxRolloverCycles: number;
  rolledFromBountyId: string | null;
  rolledFromStage: string | null;
  isRollover: boolean;
  createdAt: string;
}>;

export type GroveDetail = GroveSummary &
  Readonly<{
    trees: GrovePublicTreeItem[];
    linkedBounties: GroveLinkedBounty[];
    rolloverBounties: GroveLinkedBounty[];
  }>;

export type GroveSitemapItem = Readonly<{
  slug: string;
  updatedAt: string;
}>;

export type GroveAuditPackTreeMilestone = Readonly<{
  stage: string;
  status: string;
  verifiedAt?: Date | string | null;
  media?: readonly Readonly<{ url: string }>[];
}>;

export type GroveAuditPackTree = Readonly<{
  id: string;
  latitude: number;
  longitude: number;
  h3Res9?: string | null;
  isPublicExactPin?: boolean | null;
  speciesName?: string | null;
  status: string;
  isAuthentic: boolean;
  archivedAt?: Date | string | null;
  planterId?: string | null;
  createdAt: Date | string;
  verifiedAt?: Date | string | null;
  milestones?: readonly GroveAuditPackTreeMilestone[];
}>;

export type GroveAuditPackBounty = Readonly<{
  id: string;
  title?: string | null;
  mode?: string | null;
  totalBounty?: number | null;
  bountyClaimed?: number | null;
  paymentId?: string | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  rolloverCycle?: number | null;
  maxRolloverCycles?: number | null;
  rolledFromBountyId?: string | null;
  rolledFromStage?: string | null;
  createdAt?: Date | string | null;
}>;

export type GroveAuditPackGrove = Readonly<{
  id: string;
  slug: string;
  name: string;
  orgName?: string | null;
  description?: string | null;
  h3Coverage: readonly string[];
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
  centerLatitude: number;
  centerLongitude: number;
  plantingTarget: number;
  isPublicExactPin?: boolean | null;
  isPublic?: boolean | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}>;

export type GroveAuditPackFeature = Readonly<{
  type: "Feature";
  geometry:
    | Readonly<{ type: "Point"; coordinates: [number, number] }>
    | Readonly<{ type: "Polygon"; coordinates: [number, number][][] }>;
  properties: Readonly<{
    treeId: string;
    speciesName: string | null;
    status: string;
    isAuthentic: boolean;
    coordinatePrecision: GroveCoordinatePrecision;
    zoneCode: string;
    h3Res9: string;
    latitude: number;
    longitude: number;
    createdAt: string;
    verifiedAt: string | null;
  }>;
}>;

export type GrovePhotoManifestEntry = Readonly<{
  treeId: string;
  stage: string;
  url: string;
  verifiedAt: string | null;
  coordinatePrecision: GroveCoordinatePrecision;
  zoneCode: string;
}>;

export type GroveAuditPack = Readonly<{
  schemaVersion: "1.0";
  generatedAt: string;
  disclaimer: string;
  network: GroveAuditPackNetwork;
  isTestnet: boolean;
  networkNotice: string;
  grove: Readonly<{
    id: string;
    slug: string;
    name: string;
    orgName: string | null;
    description: string | null;
    h3Coverage: string[];
    h3CellCount: number;
    boundaryGeoJson: BountyBoundaryGeoJson | null;
    centerLatitude: number | null;
    centerLongitude: number | null;
    centerPrecision: GroveCenterPrecision;
    plantingTarget: number;
    isPublicExactPin: boolean;
    isPublic: boolean;
    createdAt: string;
    updatedAt: string;
  }>;
  metrics: GroveMetrics;
  geojson: Readonly<{
    type: "FeatureCollection";
    features: GroveAuditPackFeature[];
  }>;
  photoManifest: GrovePhotoManifestEntry[];
}>;
