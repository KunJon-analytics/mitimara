import { env } from "@/env.mjs";
import { inngest } from "@/inngest/client";
import {
  getTelegramChannel,
  telegramClient,
} from "@/lib/notifications/telegram";

// Some function we'll call
export const telegramMessage = inngest.createFunction(
  { id: `send-mitimara-telegram-notification`, triggers: [{ event: "notifications/telegram.post" }] },
  async ({ event, step }) => {
    const { message, type } = event.data;
    const token = env.TELEGRAM_BOT_TOKEN;
    const chat_id =
      env.NODE_ENV === "development" || env.PI_EXPLORER_LINK.includes("testnet")
        ? getTelegramChannel("DEV_MODE")
        : getTelegramChannel(type);
    const data = {
      chat_id,
      text: message,
      parse_mode: "HTML",
    };

    const messageSent = await step.run(
      "send-mitimara-telegram-message",
      async () => {
        return await telegramClient.post(`/bot${token}/sendMessage`, data);
      }
    );

    // send notification

    return messageSent.data;
  }
);
