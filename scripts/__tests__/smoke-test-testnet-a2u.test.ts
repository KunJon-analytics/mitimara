import { readFile } from "node:fs/promises";

import { describe, expect, it, vi } from "vitest";

import type { PiBackendLike } from "@/lib/payments/adapters/pi-payout";
import {
  SMOKE_TEST_AMOUNT_PI,
  assertTestnetSafeEnv,
  parseSmokeTestArgs,
  runTestnetA2uSmokeTest,
  type SmokeTestEnv,
} from "@/scripts/smoke-test-testnet-a2u";

const SAFE_ENV: SmokeTestEnv = {
  NEXT_PUBLIC_SITE_ENV: "staging",
  NEXT_PUBLIC_APP_URL: "https://staging.mitimara.app",
  PI_EXPLORER_LINK: "https://blockexplorer.testnet.minepi.com",
  PI_PLATFORM_API_URL: "https://api.testnet.minepi.com",
  PI_API_KEY: "testnet-api-key-secret-value",
  PI_SECRET_KEY: "testnet-wallet-secret-value",
};

const INCOMPLETE_PAYMENT_DTO = {
  identifier: "pay-incomplete-1",
  user_uid: "uid-incomplete-1",
  amount: 0.01,
  direction: "app_to_user",
  metadata: { type: "CLAIM_REWARD", purpose: "smoke-old" },
  to_address: "GAPPWALLET",
  status: {
    developer_approved: false,
    transaction_verified: false,
    developer_completed: false,
    cancelled: false,
    user_cancelled: false,
  },
  transaction: null,
};

describe("assertTestnetSafeEnv", () => {
  it("accepts a verified testnet environment", () => {
    expect(() => assertTestnetSafeEnv(SAFE_ENV)).not.toThrow();
    expect(() =>
      assertTestnetSafeEnv({ ...SAFE_ENV, NEXT_PUBLIC_SITE_ENV: undefined }),
    ).not.toThrow();
  });

  it("aborts when NEXT_PUBLIC_SITE_ENV is production", () => {
    expect(() =>
      assertTestnetSafeEnv({
        ...SAFE_ENV,
        NEXT_PUBLIC_SITE_ENV: "production",
      }),
    ).toThrow(/production/i);
  });

  it("aborts for mainnet app hosts", () => {
    for (const appUrl of [
      "https://www.mitimara.com",
      "https://mitimara1739.pinet.com",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({ ...SAFE_ENV, NEXT_PUBLIC_APP_URL: appUrl }),
      ).toThrow(/mainnet/i);
    }
  });

  it("aborts for an explorer or platform URL lacking testnet", () => {
    expect(() =>
      assertTestnetSafeEnv({
        ...SAFE_ENV,
        PI_EXPLORER_LINK: "https://blockexplorer.minepi.com",
      }),
    ).toThrow(/testnet/i);

    expect(() =>
      assertTestnetSafeEnv({
        ...SAFE_ENV,
        PI_PLATFORM_API_URL: "https://api.minepi.com",
      }),
    ).toThrow(/mainnet|testnet/i);
  });

  it("aborts for malformed app or explorer URLs", () => {
    expect(() =>
      assertTestnetSafeEnv({ ...SAFE_ENV, NEXT_PUBLIC_APP_URL: "not-a-url" }),
    ).toThrow(/NEXT_PUBLIC_APP_URL/);

    expect(() =>
      assertTestnetSafeEnv({ ...SAFE_ENV, PI_EXPLORER_LINK: "not-a-url" }),
    ).toThrow(/PI_EXPLORER_LINK/);
  });
});

describe("parseSmokeTestArgs", () => {
  it("defaults to dry-run and parses --send --uid", () => {
    expect(parseSmokeTestArgs([])).toEqual({ mode: "dry-run" });
    expect(parseSmokeTestArgs(["--dry-run"])).toEqual({ mode: "dry-run" });
    expect(
      parseSmokeTestArgs(["--send", "--uid", "testnet-uid-1"]),
    ).toEqual({ mode: "send", uid: "testnet-uid-1" });
    expect(
      parseSmokeTestArgs(["--send", "--uid=testnet-uid-1"]),
    ).toEqual({ mode: "send", uid: "testnet-uid-1" });
  });

  it("rejects unknown, conflicting, or missing-uid arguments", () => {
    expect(() => parseSmokeTestArgs(["--nope"])).toThrow(/Unknown argument/);
    expect(() =>
      parseSmokeTestArgs(["--dry-run", "--send", "--uid", "uid-1"]),
    ).toThrow(/conflict/i);
    expect(() => parseSmokeTestArgs(["--send"])).toThrow(/--uid/);
    expect(() => parseSmokeTestArgs(["--uid", "uid-1"])).toThrow(/--send/);
  });
});

describe("runTestnetA2uSmokeTest", () => {
  it("aborts the mainnet guard before checking missing env vars", async () => {
    await expect(
      runTestnetA2uSmokeTest({
        env: { NEXT_PUBLIC_SITE_ENV: "production" },
        mode: "dry-run",
      }),
    ).rejects.toThrow(/production/i);
  });

  it("exits cleanly with missing variable names and never logs secrets", async () => {
    const logs: string[] = [];
    const fetchImpl = vi.fn(async () => {
      throw new Error("fetch should not be called without env");
    });

    const result = await runTestnetA2uSmokeTest(
      {
        env: { PI_API_KEY: SAFE_ENV.PI_API_KEY },
        mode: "dry-run",
      },
      { fetchImpl, log: (line) => logs.push(line) },
    );

    expect(result.status).toBe("missing_env");
    if (result.status === "missing_env") {
      expect(result.missing).toEqual(
        expect.arrayContaining([
          "PI_PLATFORM_API_URL",
          "PI_EXPLORER_LINK",
          "NEXT_PUBLIC_APP_URL",
        ]),
      );
      expect(result.missing).not.toContain("PI_API_KEY");
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    const output = logs.join("\n");
    expect(output).toContain("PI_PLATFORM_API_URL");
    expect(output).not.toContain(SAFE_ENV.PI_API_KEY);
    expect(output).not.toContain(SAFE_ENV.PI_SECRET_KEY);
  });

  it("checks incomplete A2U payments over fake HTTP transport in dry-run", async () => {
    const logs: string[] = [];
    const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
      expect(input).toBe(
        "https://api.testnet.minepi.com/v2/payments/incomplete_server_payments",
      );
      expect(init?.method).toBe("GET");
      const headers = init?.headers as Record<string, string> | undefined;
      expect(headers?.Authorization).toBe(`Key ${SAFE_ENV.PI_API_KEY}`);
      return new Response(
        JSON.stringify({
          incomplete_server_payments: [INCOMPLETE_PAYMENT_DTO],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const result = await runTestnetA2uSmokeTest(
      { env: SAFE_ENV, mode: "dry-run" },
      { fetchImpl, log: (line) => logs.push(line) },
    );

    expect(result).toEqual({
      status: "dry_run_ok",
      mode: "dry-run",
      incompleteCount: 1,
      incompletePaymentIds: ["pay-incomplete-1"],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const output = logs.join("\n");
    expect(output).toMatch(/testnet guard: ok/i);
    expect(output).toMatch(/incomplete server payments: 1/i);
    expect(output).not.toContain(SAFE_ENV.PI_API_KEY);
    expect(output).not.toContain(SAFE_ENV.PI_SECRET_KEY);
    expect(output).not.toContain("Authorization");
  });

  it("reports a sanitized error when the Pi API rejects the dry-run request", async () => {
    const logs: string[] = [];
    const fetchImpl = vi.fn(
      async () => new Response("Unauthorized", { status: 401 }),
    );

    const result = await runTestnetA2uSmokeTest(
      { env: SAFE_ENV, mode: "dry-run" },
      { fetchImpl, log: (line) => logs.push(line) },
    );

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.message).toMatch(/401/);
      expect(result.message).not.toContain(SAFE_ENV.PI_API_KEY);
      expect(result.message).not.toContain(SAFE_ENV.PI_SECRET_KEY);
    }
    expect(logs.join("\n")).not.toContain(SAFE_ENV.PI_API_KEY);
  });

  it("sends a 0.01 Pi smoke payout only with --send and a testnet UID", async () => {
    const logs: string[] = [];
    const createPayment = vi.fn(async () => "pay-smoke");
    const submitPayment = vi.fn(async () => "tx-submit");
    const completePayment = vi.fn(async () => ({
      transaction: { txid: "tx-complete" },
    }));
    const client: PiBackendLike = {
      getIncompleteServerPayments: vi.fn(async () => []),
      getPayment: vi.fn(async () => INCOMPLETE_PAYMENT_DTO),
      createPayment,
      submitPayment,
      completePayment,
      cancelPayment: vi.fn(async () => ({})),
    };
    const createPayoutClient = vi.fn(() => client);

    const result = await runTestnetA2uSmokeTest(
      {
        env: SAFE_ENV,
        mode: "send",
        uid: "testnet-uid-42",
      },
      { createPayoutClient, log: (line) => logs.push(line) },
    );

    expect(SMOKE_TEST_AMOUNT_PI).toBe(0.01);
    expect(createPayoutClient).toHaveBeenCalledWith({
      apiKey: SAFE_ENV.PI_API_KEY,
      walletSecret: SAFE_ENV.PI_SECRET_KEY,
      baseUrl: "https://api.testnet.minepi.com",
    });
    expect(createPayment).toHaveBeenCalledWith({
      amount: 0.01,
      memo: expect.stringContaining("Test Reward Payout"),
      metadata: {
        type: "CLAIM_REWARD",
        purpose: expect.stringMatching(/^smoke-test/),
      },
      uid: "testnet-uid-42",
    });
    expect(submitPayment).toHaveBeenCalledWith("pay-smoke");
    expect(completePayment).toHaveBeenCalledWith("pay-smoke", "tx-submit");
    expect(result).toEqual({
      status: "send_ok",
      mode: "send",
      paymentId: "pay-smoke",
      txid: "tx-complete",
      amountPi: 0.01,
      uid: "testnet-uid-42",
    });
    const output = logs.join("\n");
    expect(output).not.toContain(SAFE_ENV.PI_API_KEY);
    expect(output).not.toContain(SAFE_ENV.PI_SECRET_KEY);
  });

  it("requires a UID and all send-side env vars before sending", async () => {
    await expect(
      runTestnetA2uSmokeTest({ env: SAFE_ENV, mode: "send" }),
    ).rejects.toThrow(/--uid/);

    const logs: string[] = [];
    const envWithoutSecret: Record<string, string | undefined> = {
      ...SAFE_ENV,
    };
    delete envWithoutSecret.PI_SECRET_KEY;
    const createPayoutClient = vi.fn();
    const result = await runTestnetA2uSmokeTest(
      {
        env: { ...envWithoutSecret, PI_EXPLORER_LINK: undefined },
        mode: "send",
        uid: "testnet-uid-42",
      },
      { createPayoutClient, log: (line) => logs.push(line) },
    );

    expect(result.status).toBe("missing_env");
    if (result.status === "missing_env") {
      expect(result.missing).toEqual(
        expect.arrayContaining(["PI_SECRET_KEY", "PI_EXPLORER_LINK"]),
      );
    }
    expect(createPayoutClient).not.toHaveBeenCalled();
  });

  it("never reads .env files directly", async () => {
    const source = await readFile(
      new URL("../smoke-test-testnet-a2u.ts", import.meta.url),
      "utf8",
    );
    expect(source).toMatch(/process\.env/);
    expect(source).not.toMatch(
      /dotenv|readFile|readFileSync|node:fs|--env-file|["'`]\.env/,
    );
  });
});
