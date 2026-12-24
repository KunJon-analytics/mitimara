import { revalidatePath } from "next/cache";

import { createSessionHandlers } from "@/lib/auth";

const handlers = createSessionHandlers({
  afterLogin: () => revalidatePath("/"),
});

export const GET = handlers.GET;
export const POST = handlers.POST;
