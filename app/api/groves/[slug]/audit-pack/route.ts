import { extractBearerToken, requireCaller } from "@/lib/auth";
import { getGroveAuditPackBySlug } from "@/lib/queries";

type AuditPackRouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(request: Request, context: AuditPackRouteContext) {
  const { slug } = await context.params;

  try {
    const result = await getGroveAuditPackBySlug(slug);
    if (!result) {
      return Response.json({ error: "Grove not found" }, { status: 404 });
    }

    if (!result.isPublic) {
      const auth = await requireCaller(extractBearerToken(request));
      if (!auth.ok) {
        return Response.json(
          { error: auth.result.error },
          { status: auth.result.status ?? 401 },
        );
      }
      const isAdmin = auth.caller.isAdmin === true;
      if (!isAdmin && result.sponsorUserId !== auth.caller.id) {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const safeSlug = slug.replace(/[^a-z0-9-]/gi, "") || "grove";
    const filename = `mitimara-grove-${safeSlug}-audit-pack.json`;
    return new Response(JSON.stringify(result.pack, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": result.isPublic
          ? "public, s-maxage=300, stale-while-revalidate=600"
          : "private, no-store",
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
