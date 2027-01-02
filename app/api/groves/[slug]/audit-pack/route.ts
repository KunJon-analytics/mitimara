import { extractBearerToken, requireCaller } from "@/lib/auth";
import {
  getGroveAccessBySlug,
  getGroveAuditPackBySlug,
} from "@/lib/queries";

export const dynamic = "force-dynamic";

type AuditPackRouteContext = {
  params: Promise<{ slug: string }>;
};

function groveNotFoundResponse() {
  return Response.json({ error: "Grove not found" }, { status: 404 });
}

export async function GET(request: Request, context: AuditPackRouteContext) {
  const { slug } = await context.params;

  try {
    const access = await getGroveAccessBySlug(slug);
    if (!access) {
      return groveNotFoundResponse();
    }

    if (!access.isPublic) {
      const auth = await requireCaller(extractBearerToken(request));
      if (!auth.ok) {
        // Never reveal whether a private slug exists to unauthenticated callers.
        return groveNotFoundResponse();
      }
      const isAdmin = auth.caller.isAdmin === true;
      if (!isAdmin && access.sponsorUserId !== auth.caller.id) {
        return groveNotFoundResponse();
      }
    }

    const result = await getGroveAuditPackBySlug(slug);
    if (!result) {
      return groveNotFoundResponse();
    }

    const safeSlug = slug.replace(/[^a-z0-9-]/gi, "") || "grove";
    const filename = `mitimara-grove-${safeSlug}-audit-pack.json`;
    return new Response(JSON.stringify(result.pack, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        // Audit packs carry live survival counts and a Grove may flip from
        // public to private at any time; never let a CDN serve a stale pack.
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GROVE_AUDIT_PACK_ERROR", error);
    return Response.json(
      { error: "Failed to build Grove audit pack" },
      { status: 500 },
    );
  }
}
