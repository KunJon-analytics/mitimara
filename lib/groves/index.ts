import { groveConfig } from "@/config/rules";
import { prisma } from "@/lib/prisma";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import { createPrismaGroveStore } from "./store";
import type {
  CreateGroveInput,
  GroveRecord,
  GroveUpdateData,
  UpdateGroveInput,
} from "./types";
import {
  canCreateGrove,
  validateCreateGroveInput,
  validateUpdateGroveInput,
} from "./validation";

export type GroveCaller = Readonly<{
  id: string;
  isAdmin?: boolean | null;
  role?: string | null;
}>;

export type GroveFailureResult = Readonly<{
  success: false;
  error: string;
  code: string;
  status: 400 | 403 | 404 | 409;
}>;

export type CreateGroveResult =
  | Readonly<{ success: true; grove: GroveRecord }>
  | GroveFailureResult;

export type UpdateGroveResult =
  | Readonly<{ success: true; grove: GroveRecord }>
  | GroveFailureResult;

const TRUST_GATE_ERROR = `A Trust Score of at least ${groveConfig.minCreatorTrustScore} is required to create a Grove.`;
const SLUG_TAKEN_ERROR =
  "That Grove URL slug is already taken. Choose a different slug.";

let cachedStore: ReturnType<typeof createPrismaGroveStore> | undefined;

function getStore(): ReturnType<typeof createPrismaGroveStore> {
  cachedStore ??= createPrismaGroveStore(prisma);
  return cachedStore;
}

function isGroveAdmin(caller: GroveCaller): boolean {
  return caller.isAdmin === true || caller.role === "ADMIN";
}

export async function createGroveForCaller(
  caller: GroveCaller,
  input: CreateGroveInput,
): Promise<CreateGroveResult> {
  const validated = validateCreateGroveInput(input);
  if (!validated.ok) {
    return {
      success: false,
      error: validated.message,
      code: validated.code,
      status: 400,
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: caller.id },
    select: { trustScore: true },
  });
  if (!user) {
    return {
      success: false,
      error: "Account not found",
      code: "not_found",
      status: 404,
    };
  }
  if (
    !canCreateGrove({
      trustScore: user.trustScore,
      role: isGroveAdmin(caller) ? "ADMIN" : "USER",
    })
  ) {
    return {
      success: false,
      error: TRUST_GATE_ERROR,
      code: "trust_too_low",
      status: 403,
    };
  }

  const store = getStore();
  const existing = await store.findBySlug(validated.grove.slug);
  if (existing) {
    return {
      success: false,
      error: SLUG_TAKEN_ERROR,
      code: "slug_taken",
      status: 409,
    };
  }

  try {
    const grove = await store.insert({
      ...validated.grove,
      sponsorUserId: caller.id,
    });
    return { success: true, grove };
  } catch (error) {
    if (isP2002Error(error)) {
      return {
        success: false,
        error: SLUG_TAKEN_ERROR,
        code: "slug_taken",
        status: 409,
      };
    }
    throw error;
  }
}

export async function updateGroveForCaller(
  caller: GroveCaller,
  slug: string,
  input: UpdateGroveInput,
): Promise<UpdateGroveResult> {
  const validated = validateUpdateGroveInput(input);
  if (!validated.ok) {
    return {
      success: false,
      error: validated.message,
      code: validated.code,
      status: 400,
    };
  }

  const store = getStore();
  const grove = await store.findBySlug(slug);
  if (!grove) {
    return {
      success: false,
      error: "Grove not found",
      code: "not_found",
      status: 404,
    };
  }
  if (grove.sponsorUserId !== caller.id && !isGroveAdmin(caller)) {
    return {
      success: false,
      error: "You can only edit Groves you sponsor.",
      code: "forbidden",
      status: 403,
    };
  }

  try {
    const updated = await store.update(
      grove.id,
      validated.update as GroveUpdateData,
    );
    return { success: true, grove: updated };
  } catch (error) {
    if (isP2002Error(error)) {
      return {
        success: false,
        error: SLUG_TAKEN_ERROR,
        code: "slug_taken",
        status: 409,
      };
    }
    throw error;
  }
}

export type * from "./types";
export { GROVE_AUDIT_PACK_DISCLAIMER } from "./audit-pack";
export {
  canCreateGrove,
  normalizeGroveSlug,
  validateCreateGroveInput,
  validateGroveSlug,
  validateUpdateGroveInput,
} from "./validation";
