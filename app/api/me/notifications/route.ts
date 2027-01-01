import { withCaller } from "@/lib/auth";
import { getNotificationsPage } from "@/lib/queries";
import { notificationQuerySchema } from "@/lib/validations/notifications";

export const GET = withCaller(async (request, caller) => {
  const url = new URL(request.url);
  const parsed = notificationQuerySchema.safeParse({
    filter: url.searchParams.get("filter") ?? undefined,
    cursor: url.searchParams.get("cursor") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return Response.json(
      { error: "Invalid notification query parameters" },
      { status: 400 },
    );
  }

  const { filter, cursor, limit } = parsed.data;
  const page = await getNotificationsPage(caller.id, {
    filter,
    cursor,
    limit,
  });

  return Response.json(page);
});
