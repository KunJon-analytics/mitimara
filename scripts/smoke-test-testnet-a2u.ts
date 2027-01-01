import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createPiPayoutAdapter,
  type PiBackendLike,
} from "@/lib/payments/adapters/pi-payout";
import type { FetchLike } from "@/lib/payments/adapters/pi-http";
import { formatTestRewardPayoutMemo } from "@/lib/payments/rules";
import { getErrorMessage } from "@/lib/shared/guards";

export const SMOKE_TEST_AMOUNT_PI = 0.01;

const DEFAULT_TIMEOUT_MS = 10_000;
const SITE_ENV_VAR = "NEXT_PUBLIC_SITE_ENV";
const APP_URL_VAR = "NEXT_PUBLIC_APP_URL";
const EXPLORER_VAR = "PI_EXPLORER_LINK";
const PLATFORM_URL_VAR = "PI_PLATFORM_API_URL";
const API_KEY_VAR = "PI_API_KEY";
const SECRET_KEY_VAR = "PI_SECRET_KEY";
const UID_FLAG = "--uid";

const LOCAL_APP_HOSTS = new Set(["localhost", "127.0.0.1"]);
const EXPECTED_PI_NETWORK = "Pi Testnet";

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

function normalizedHostname(url: URL): string {
  return url.hostname.toLowerCase();
}

function hasDnsLabel(hostname: string, label: string): boolean {
  return hostname.split(".").includes(label);
}

function isMinepiHost(hostname: string): boolean {
  return hostname === "minepi.com" || hostname.endsWith(".minepi.com");
}

function assertNoCredentials(name: string, url: URL): void {
  if (url.username !== "" || url.password !== "") {
    throw new Error(`Refusing to run: ${name} must not include credentials.`);
  }
}

function assertSafeAppUrl(raw: string): void {
  const url = parseUrlOrThrow(APP_URL_VAR, raw);
  assertNoCredentials(APP_URL_VAR, url);
  const hostname = normalizedHostname(url);
  const isLocal = LOCAL_APP_HOSTS.has(hostname);
  const isVercelPreview = hostname.endsWith(".vercel.app");
  const hasStagingOrTestnetLabel =
    hasDnsLabel(hostname, "staging") || hasDnsLabel(hostname, "testnet");

  if (!isLocal && !isVercelPreview && !hasStagingOrTestnetLabel) {
    throw new Error(
      `Refusing to run against mainnet or unlisted app URL host ${hostname}: ${APP_URL_VAR} must be localhost, an allowed Vercel preview host, or contain a staging/testnet DNS label.`,
    );
  }

  if (isLocal) {
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error(
        `Refusing to run: ${APP_URL_VAR} must use http or https on localhost.`,
      );
    }
    return;
  }

  if (url.protocol !== "https:") {
    throw new Error(
      `Refusing to run: ${APP_URL_VAR} must use https on non-local hosts.`,
    );
  }
}

function hasPathTraversal(value: string): boolean {
  let current = value;
  for (let depth = 0; depth < 3; depth += 1) {
    if (/\.\.|%2e/i.test(current)) {
      return true;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return true;
    }
    if (decoded === current) {
      return false;
    }
    current = decoded;
  }
  return /\.\.|%2e/i.test(current);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertPaymentNetwork(payment: unknown): void {
  if (!isRecord(payment)) {
    return;
  }
  const network = payment.network;
  if (network === undefined || network === null) {
    return;
  }
  if (network === EXPECTED_PI_NETWORK) {
    return;
  }
  throw new Error(
    `Refusing to submit: Pi payment reports network "${String(network)}" (expected "${EXPECTED_PI_NETWORK}"; mainnet payments are forbidden).`,
  );
}

function assertIncompletePaymentsNetwork(payload: unknown): void {
  if (!isRecord(payload)) {
    return;
  }
  const payments = payload.incomplete_server_payments;
  if (!Array.isArray(payments)) {
    return;
  }
  for (const payment of payments) {
    assertPaymentNetwork(payment);
  }
}

function assertSafeExplorerUrl(raw: string): void {
  const url = parseUrlOrThrow(EXPLORER_VAR, raw);
  assertNoCredentials(EXPLORER_VAR, url);
  if (url.protocol !== "https:") {
    throw new Error(`Refusing to run: ${EXPLORER_VAR} must use https.`);
  }
  if (hasPathTraversal(raw) || hasPathTraversal(url.pathname)) {
    throw new Error(
      `Refusing to run: ${EXPLORER_VAR} must not contain path traversal or percent-encoded dot segments.`,
    );
  }

  const hostname = normalizedHostname(url);
  if (!isMinepiHost(hostname)) {
    throw new Error(
      `Refusing to run: ${EXPLORER_VAR} must be an official Pi testnet explorer host under *.minepi.com.`,
    );
  }

  const hasTestnetHost = hasDnsLabel(hostname, "testnet");
  const hasTestnetPath =
    url.pathname === "/testnet" || url.pathname.startsWith("/testnet/");
  if (!hasTestnetHost && !hasTestnetPath) {
    throw new Error(
      `Refusing to run: ${EXPLORER_VAR} is not a testnet explorer URL (requires a testnet DNS label or /testnet path).`,
    );
  }
}

function assertSafePlatformUrl(raw: string): void {
  const url = parseUrlOrThrow(PLATFORM_URL_VAR, raw);
  assertNoCredentials(PLATFORM_URL_VAR, url);
  if (url.protocol !== "https:") {
    throw new Error(`Refusing to run: ${PLATFORM_URL_VAR} must use https.`);
  }

  const hostname = normalizedHostname(url);
  const isApiHost = hostname === "api.minepi.com";
  const isTestnetHost =
    hostname === "testnet.minepi.com" ||
    hostname.endsWith(".testnet.minepi.com");
  if (!isApiHost && !isTestnetHost) {
    throw new Error(
      `Refusing to run against mainnet or non-testnet Pi Platform API host ${hostname}: ${PLATFORM_URL_VAR} must be https://api.minepi.com or a *.testnet.minepi.com host.`,
    );
  }

  if (url.search !== "" || url.hash !== "") {
    throw new Error(
      `Refusing to run: ${PLATFORM_URL_VAR} must not include a query string or fragment.`,
    );
  }

  if (url.pathname !== "" && url.pathname !== "/" && url.pathname !== "/v2") {
    throw new Error(
      `Refusing to run: ${PLATFORM_URL_VAR} must target the API root or /v2 (received path "${url.pathname}").`,
    );
  }
}

/**
 * Pure mainnet guard. Aborts on production site env, unlisted/mainnet app
 * hosts, or explorer/platform URLs that fail parsed hostname/path checks.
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
    assertSafeAppUrl(appUrlRaw);
  }

  const explorerRaw = nonEmpty(env[EXPLORER_VAR]);
  if (explorerRaw !== undefined) {
    assertSafeExplorerUrl(explorerRaw);
  }

  const platformRaw = nonEmpty(env[PLATFORM_URL_VAR]);
  if (platformRaw !== undefined) {
    assertSafePlatformUrl(platformRaw);
  }
}

function assertVerifiedTestnetForSend(env: SmokeTestEnv): void {
  const platformRaw = nonEmpty(env[PLATFORM_URL_VAR]);
  const explorerRaw = nonEmpty(env[EXPLORER_VAR]);
  if (platformRaw === undefined || explorerRaw === undefined) {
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

function normalizePiBackendOrigin(rawPlatformUrl: string): string {
  return new URL(rawPlatformUrl).origin;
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
      const payload = await response.json();
      assertIncompletePaymentsNetwork(payload);
      return payload;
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

  const baseUrl = normalizePiBackendOrigin(nonEmpty(env[PLATFORM_URL_VAR])!);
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
    let rawClient: PiBackendLike | undefined;
    let createClient: () => PiBackendLike;
    if (providedFactory !== undefined) {
      createClient = () => {
        rawClient = providedFactory({ apiKey, walletSecret, baseUrl });
        return rawClient;
      };
    } else {
      const { default: PiNetwork } = await import("pi-backend");
      createClient = () => {
        rawClient = new PiNetwork(apiKey, walletSecret, { baseUrl });
        return rawClient;
      };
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
    if (rawClient === undefined) {
      throw new Error(
        "Refusing to submit: unable to verify the Pi payment network.",
      );
    }
    assertPaymentNetwork(await rawClient.getPayment(paymentId));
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
