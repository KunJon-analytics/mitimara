import { env } from "@/env.mjs";

export function getSiteUrl(): string {
  return process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : env.NEXT_PUBLIC_APP_URL;
}
