import { withCaller } from "@/lib/auth";
import { getSponsorGroveDashboard } from "@/lib/queries";

type GroveRouteContext = {
  params: Promise<{ slug: string }>;
};

export const GET = withCaller<GroveRouteContext>(
  async (_request, caller, context) => {
    const { slug } = await context.params;
    const grove = await getSponsorGroveDashboard(slug, {
      id: caller.id,
      isAdmin: caller.isAdmin,
      role: caller.isAdmin ? "ADMIN" : "USER",
    });
    if (!grove) {
      return Response.json({ error: "Grove not found" }, { status: 404 });
    }
    return Response.json(grove);
  },
);
