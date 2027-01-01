import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createPiPayoutAdapter,
  type PiBackendLike,
} from "@/lib/payments/adapters/pi-payout";
import type { FetchLike } from "@/lib/payments/adapters/pi-http";
import { formatTestRewardPayoutMemo } from "@/lib/payments/rules";
import { getErrorMessage, trimTrailingSlashes } from "@/lib/shared/guards";

export const SMOKE_TEST_AMOUNT_PI = 0.01;

const DEFAULT_TIMEOUT_MS = 10_000;
const SITE_ENV_VAR = "NEXT_PUBLIC_SITE_ENV";
const APP_URL_VAR = "NEXT_PUBLIC_APP_URL";
const EXPLORER_VAR = "PI_EXPLORER_LINK";
const PLATFORM_URL_VAR = "PI_PLATFORM_API_URL";
const API_KEY_VAR = "PI_API_KEY";
const SECRET_KEY_VAR = "PI_SECRET_KEY";
const UID_FLAG = "--uid";

const MAINNET_HOSTS = new Set([
  "mitimara.com",
  "www.mitimara.com",
  "mitimara1739.pinet.com",
]);

const BASE_REQUIRED_VARS = [
  PLATFORM_URL_VAR,
  API_KEY_VAR,
  EXPLORER_VAR,
  APP_URL_VAR,
] as const;

export type SmokeTestEnv = Readonly<Record<string, string | undefined>>;
export type SmokeTestMode = "dry-run" | "send";

export type SmokeTestOptions = Readonly<{
  env: SmokeTestEnv;
  mode?: SmokeTestMode;
  uid?: string;
}>;

export type SmokeTestDeps = Readonly<{
  fetchImpl?: FetchLike;
  createPayoutClient?: (input: {
    apiKey: string;
    walletSecret: string;
    baseUrl: string;
  }) => PiBackendLike;
  log?: (line: string) => void;
}>;

export type SmokeTestResult =
  | Readonly<{
      status: "missing_env";
      mode: SmokeTestMode;
      missing: string[];
    }>
  | Readonly<{
      status: "dry_run_ok";
      mode: "dry-run";
      incompleteCount: number;
      incompletePaymentIds: string[];
    }>
  | Readonly<{
      status: "send_ok";
      mode: "send";
      paymentId: string;
      txid: string;
      amountPi: number;
      uid: string;
    }>
  | Readonly<{
      status: "error";
      mode: SmokeTestMode;
      message: string;
      paymentId?: string;
    }>;

export type ParsedSmokeTestArgs = Readonly<{
  mode: SmokeTestMode;
  uid?: string;
}>;

function nonEmpty(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseUrlOrThrow(name: string, raw: string): URL {
  try {
    return new URL(raw);
  } catch {
    throw new Error(`Refusing to run: ${name} is not a valid URL.`);
  }
}

function isMainnetHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  return (
    MAINNET_HOSTS.has(normalized) ||
    normalized.endsWith(".mitimara.com") ||
    normalized.includes("mitimara1739.pinet.com")
  );
}

/**
 * Pure mainnet guard. Aborts on production site env, mainnet app/explorer
 * hosts, or an explorer/platform URL that is not explicitly testnet.
 */
export function assertTestnetSafeEnv(env: SmokeTestEnv): void {
  const siteEnv = nonEmpty(env[SITE_ENV_VAR])?.toLowerCase();
  if (siteEnv === "production") {
    throw new Error(
      "Refusing to run against production: NEXT_PUBLIC_SITE_ENV=production.",
    );
  }

  const appUrlRaw = nonEmpty(env[APP_URL_VAR]);
  if (appUrlRaw !== undefined) {
    const appUrl = parseUrlOrThrow(APP_URL_VAR, appUrlRaw);
    if (isMainnetHost(appUrl.hostname)) {
      throw new Error(
        `Refusing to run against mainnet app URL host ${appUrl.hostname}.`,
      );
    }
  }

  const explorerRaw = nonEmpty(env[EXPLORER_VAR]);
  if (explorerRaw !== undefined) {
    const explorerUrl = parseUrlOrThrow(EXPLORER_VAR, explorerRaw);
    if (
      isMainnetHost(explorerUrl.hostname) ||
      !explorerRaw.toLowerCase().includes("testnet")
    ) {
      throw new Error(
        "Refusing to run: PI_EXPLORER_LINK is not a testnet explorer URL.",
      );
    }
  }

  const platformRaw = nonEmpty(env[PLATFORM_URL_VAR]);
  if (platformRaw !== undefined) {
    const platformUrl = parseUrlOrThrow(PLATFORM_URL_VAR, platformRaw);
    if (
      isMainnetHost(platformUrl.hostname) ||
      !platformRaw.toLowerCase().includes("testnet")
    ) {
      throw new Error(
        "Refusing to run against a non-testnet Pi Platform API URL.",
      );
    }
  }
}

function assertVerifiedTestnetForSend(env: SmokeTestEnv): void {
  const platformRaw = nonEmpty(env[PLATFORM_URL_VAR]) ?? "";
  const explorerRaw = nonEmpty(env[EXPLORER_VAR]) ?? "";
  if (
    !platformRaw.toLowerCase().includes("testnet") ||
    !explorerRaw.toLowerCase().includes("testnet")
  ) {
    throw new Error(
      "Refusing to send: both PI_PLATFORM_API_URL and PI_EXPLORER_LINK must point to testnet.",
    );
  }
  assertTestnetSafeEnv(env);
}

function missingEnvVars(
  env: SmokeTestEnv,
  mode: SmokeTestMode,
): string[] {
  const missing: string[] = [];
  for (const name of BASE_REQUIRED_VARS) {
    if (nonEmpty(env[name]) === undefined) {
      missing.push(name);
    }
  }
  if (mode === "send" && nonEmpty(env[SECRET_KEY_VAR]) === undefined) {
    missing.push(SECRET_KEY_VAR);
  }
  return missing;
}

function redactSecrets(
  message: string,
  secrets: readonly (string | undefined)[],
): string {
  let redacted = message;
  for (const secret of secrets) {
    const trimmed = nonEmpty(secret);
    if (trimmed !== undefined) {
      redacted = redacted.split(trimmed).join("[redacted]");
    }
  }
  return redacted;
}

function createIncompletePaymentsHttpClient(input: {
  baseUrl: string;
  apiKey: string;
  fetchImpl: FetchLike;
  timeoutMs: number;
}): PiBackendLike {
  const url = `${input.baseUrl}/v2/payments/incomplete_server_payments`;
  const unavailable = (method: string): Promise<never> =>
    Promise.reject(new Error(`${method} is not available in dry-run mode`));

  return {
    async getIncompleteServerPayments(): Promise<unknown> {
      const response = await input.fetchImpl(url, {
        method: "GET",
        redirect: "error",
        headers: {
          Authorization: `Key ${input.apiKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(input.timeoutMs),
      });
      if (!response.ok) {
        const error = new Error(
          `Pi Platform API request failed with status ${response.status}`,
        ) as Error & { response?: { status: number } };
        error.response = { status: response.status };
        throw error;
      }
      return response.json();
    },
    getPayment: () => unavailable("getPayment"),
    createPayment: () => unavailable("createPayment"),
    submitPayment: () => unavailable("submitPayment"),
    completePayment: () => unavailable("completePayment"),
    cancelPayment: () => unavailable("cancelPayment"),
  };
}

export async function runTestnetA2uSmokeTest(
  options: SmokeTestOptions,
  deps: SmokeTestDeps = {},
): Promise<SmokeTestResult> {
  const mode = options.mode ?? "dry-run";
  const env = options.env;
  const log = deps.log ?? (() => {});

  assertTestnetSafeEnv(env);

  const uid = nonEmpty(options.uid);
  if (mode === "send" && uid === undefined) {
    throw new Error("--send requires --uid <testnetUid>.");
  }

  const missing = missingEnvVars(env, mode);
  if (missing.length > 0) {
    log(
      `Testnet A2U smoke test skipped: missing environment variables: ${missing.join(", ")} (export them in the shell; this script only reads process.env).`,
    );
    return { status: "missing_env", mode, missing };
  }

  const baseUrl = trimTrailingSlashes(nonEmpty(env[PLATFORM_URL_VAR])!);
  const apiKey = nonEmpty(env[API_KEY_VAR])!;
  const fetchImpl = deps.fetchImpl ?? fetch;

  try {
    if (mode === "dry-run") {
      const httpClient = createIncompletePaymentsHttpClient({
        baseUrl,
        apiKey,
        fetchImpl,
        timeoutMs: DEFAULT_TIMEOUT_MS,
      });
      const payouts = createPiPayoutAdapter({
        apiKey,
        walletSecret: "",
        createClient: () => httpClient,
      });
      const incomplete = await payouts.listIncomplete();
      const incompletePaymentIds = incomplete.map((payment) => payment.paymentId);
      log(`Testnet guard: ok (${new URL(baseUrl).hostname})`);
      log("Pi Platform API auth reachable: yes");
      log(`Incomplete server payments: ${incomplete.length}`);
      if (incompletePaymentIds.length > 0) {
        log(`Incomplete payment IDs: ${incompletePaymentIds.join(", ")}`);
      }
      return {
        status: "dry_run_ok",
        mode: "dry-run",
        incompleteCount: incomplete.length,
        incompletePaymentIds,
      };
    }

    assertVerifiedTestnetForSend(env);
    const sendUid = uid;
    if (sendUid === undefined) {
      throw new Error("--send requires --uid <testnetUid>.");
    }
    const walletSecret = nonEmpty(env[SECRET_KEY_VAR])!;
    const providedFactory = deps.createPayoutClient;
    let createClient: () => PiBackendLike;
    if (providedFactory !== undefined) {
      createClient = () =>
        providedFactory({ apiKey, walletSecret, baseUrl });
    } else {
      const { default: PiNetwork } = await import("pi-backend");
      createClient = () => new PiNetwork(apiKey, walletSecret, { baseUrl });
    }
    const payouts = createPiPayoutAdapter({
      apiKey,
      walletSecret,
      createClient,
    });
    const purpose = `smoke-test:${new Date().toISOString()}`;
    const paymentId = await payouts.createPayment({
      amount: SMOKE_TEST_AMOUNT_PI,
      memo: formatTestRewardPayoutMemo(),
      purpose,
      type: "CLAIM_REWARD",
      uid: sendUid,
    });
    log(
      `Created testnet payment ${paymentId} for ${SMOKE_TEST_AMOUNT_PI} Pi`,
    );
    const submittedTxid = await payouts.submitPayment(paymentId);
    log(`Submitted testnet payment ${paymentId}`);
    const completion = await payouts.completePayment(paymentId, submittedTxid);
    if (completion.txid === null) {
      return {
        status: "error",
        mode: "send",
        message: `Payout payment ${paymentId} was not completed on Pi (no transaction id)`,
        paymentId,
      };
    }
    log(
      `Completed testnet payout ${paymentId} (txid ${completion.txid})`,
    );
    return {
      status: "send_ok",
      mode: "send",
      paymentId,
      txid: completion.txid,
      amountPi: SMOKE_TEST_AMOUNT_PI,
      uid: sendUid,
    };
  } catch (error) {
    const message = redactSecrets(getErrorMessage(error), [
      apiKey,
      env[SECRET_KEY_VAR],
    ]);
    log(`Testnet A2U smoke test failed: ${message}`);
    return { status: "error", mode, message };
  }
}

export function parseSmokeTestArgs(
  argv: readonly string[],
): ParsedSmokeTestArgs {
  let sawDryRun = false;
  let sawSend = false;
  let uid: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") {
      sawDryRun = true;
    } else if (arg === "--send") {
      sawSend = true;
    } else if (arg === UID_FLAG) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error("--uid requires a testnet UID value.");
      }
      uid = value;
      index += 1;
    } else if (arg.startsWith(`${UID_FLAG}=`)) {
      const value = arg.slice(UID_FLAG.length + 1);
      if (value.length === 0) {
        throw new Error("--uid requires a testnet UID value.");
      }
      uid = value;
    } else {
      throw new Error(`Unknown argument: ${arg ?? ""}`);
    }
  }

  if (sawDryRun && sawSend) {
    throw new Error("--dry-run and --send conflict; choose one mode.");
  }

  const mode: SmokeTestMode = sawSend ? "send" : "dry-run";
  if (mode === "send" && nonEmpty(uid) === undefined) {
    throw new Error("--send requires --uid <testnetUid>.");
  }
  if (mode === "dry-run" && uid !== undefined) {
    throw new Error("--uid is only valid with --send.");
  }

  return uid !== undefined ? { mode, uid } : { mode };
}

const USAGE =
  "Usage: pnpm exec tsx scripts/smoke-test-testnet-a2u.ts [--dry-run] | [--send --uid <testnetUid>]";

async function main(argv = process.argv.slice(2)): Promise<number> {
  let parsed: ParsedSmokeTestArgs;
  try {
    parsed = parseSmokeTestArgs(argv);
  } catch (error) {
    console.error(getErrorMessage(error));
    console.error(USAGE);
    return 1;
  }

  try {
    const result = await runTestnetA2uSmokeTest(
      {
        env: process.env,
        mode: parsed.mode,
        ...(parsed.uid !== undefined ? { uid: parsed.uid } : {}),
      },
      { log: (line) => console.log(line) },
    );
    if (result.status === "error") {
      return 1;
    }
    if (result.status === "missing_env") {
      return parsed.mode === "send" ? 1 : 0;
    }
    return 0;
  } catch (error) {
    console.error(getErrorMessage(error));
    return 1;
  }
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  void main().then((code) => {
    process.exitCode = code;
  });
}
