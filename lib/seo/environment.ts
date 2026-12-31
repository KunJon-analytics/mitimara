export const STAGING_BANNER_TEXT =
  "Testnet staging preview — data and transactions are for testing.";

export interface StagingEnvironmentInput {
  vercelEnv?: string;
  siteEnv?: string;
  appUrl?: string;
}

export function isStagingEnvironment(
  input: StagingEnvironmentInput = {},
): boolean {
  const vercelEnv = input.vercelEnv ?? process.env.VERCEL_ENV;
  const siteEnv = input.siteEnv ?? process.env.NEXT_PUBLIC_SITE_ENV;
  const appUrl = input.appUrl ?? process.env.NEXT_PUBLIC_APP_URL;

  if (siteEnv === "staging") return true;
  if (vercelEnv === "preview") return true;
  if (!appUrl) return false;

  try {
    return new URL(appUrl).hostname.startsWith("testnet.");
  } catch {
    return false;
  }
}

export function isStagingRuntime(): boolean {
  return isStagingEnvironment({
    vercelEnv: process.env.VERCEL_ENV,
    siteEnv: process.env.NEXT_PUBLIC_SITE_ENV,
    appUrl: process.env.NEXT_PUBLIC_APP_URL,
  });
}

export function getStagingBannerLabel(): string {
  return STAGING_BANNER_TEXT;
}
