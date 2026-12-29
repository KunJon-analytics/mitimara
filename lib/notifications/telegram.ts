import { env } from "@/env.mjs";

const TELEGRAM_API_BASE = "https://api.telegram.org";
const TELEGRAM_TIMEOUT_MS = 10000;

export const telegramClient = {
  async post(path: string, body: unknown) {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      TELEGRAM_TIMEOUT_MS,
    );
    try {
      const response = await fetch(`${TELEGRAM_API_BASE}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(
          `Telegram request failed with status ${response.status}`,
        );
      }
      const data = (await response.json()) as unknown;
      return { data };
    } finally {
      clearTimeout(timeoutId);
    }
  },
};

const privateChannel = env.TELEGRAM_PRIVATE_CHANNEL;
const publicChannel = env.TELEGRAM_PUBLIC_CHANNEL;
const publicGroup = env.NEXT_PUBLIC_TELEGRAM_GROUP;

export type TelegramEventType =
  | "BUG_REPORT"
  | "DEV_MODE"
  | "BROADCAST"
  | "ANNOUNCEMENT";

export const getTelegramChannel = (type: TelegramEventType): string => {
  switch (type) {
    case "BROADCAST":
      return publicGroup;
    case "DEV_MODE":
      return privateChannel;
    case "BUG_REPORT":
      return privateChannel;
    case "ANNOUNCEMENT":
      return publicChannel;

    default:
      return privateChannel;
  }
};
