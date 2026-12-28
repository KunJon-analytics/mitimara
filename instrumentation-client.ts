import { initBotId } from "botid/client/core";

initBotId({
  protect: [{ path: "/api/ai-chat", method: "POST" }],
});
