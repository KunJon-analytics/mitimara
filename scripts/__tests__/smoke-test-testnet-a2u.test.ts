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
  network: "Pi Testnet",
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
    for (const value of ["production", "PRODUCTION", " production "]) {
      expect(() =>
        assertTestnetSafeEnv({
          ...SAFE_ENV,
          NEXT_PUBLIC_SITE_ENV: value,
        }),
      ).toThrow(/production/i);
    }
  });

  it("accepts local, vercel preview, and staging/testnet app hosts", () => {
    for (const appUrl of [
      "http://localhost:3000",
      "https://localhost:3000",
      "http://127.0.0.1:3000",
      "https://staging.mitimara.app",
      "https://testnet.mitimara.com",
      "https://project-git-branch.vercel.app",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({ ...SAFE_ENV, NEXT_PUBLIC_APP_URL: appUrl }),
      ).not.toThrow();
    }
  });

  it("aborts for mainnet and unlisted app hosts", () => {
    for (const appUrl of [
      "https://www.mitimara.com",
      "https://mitimara.com",
      "https://mitimara1739.pinet.com",
      "https://app.mitimara.com",
      "https://app.mitimara.com/staging",
      "https://www.mitimara.com/?testnet=1",
      "https://app.mitimara.com/#staging",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({ ...SAFE_ENV, NEXT_PUBLIC_APP_URL: appUrl }),
      ).toThrow(/mainnet/i);
    }
  });

  it("requires https for non-local app URLs and rejects credentials", () => {
    for (const appUrl of [
      "http://staging.mitimara.app",
      "http://project-git-branch.vercel.app",
      "http://testnet.mitimara.com",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({ ...SAFE_ENV, NEXT_PUBLIC_APP_URL: appUrl }),
      ).toThrow(/https/i);
    }

    expect(() =>
      assertTestnetSafeEnv({
        ...SAFE_ENV,
        NEXT_PUBLIC_APP_URL: "https://user:pass@staging.mitimara.app",
      }),
    ).toThrow(/credentials/i);
  });

  it("accepts official Pi testnet explorer hosts and /testnet paths", () => {
    for (const explorerUrl of [
      "https://blockexplorer.testnet.minepi.com",
      "https://testnet.minepi.com",
      "https://explorer.testnet.minepi.com/tx/abc",
      "https://blockexplorer.minepi.com/testnet",
      "https://blockexplorer.minepi.com/testnet/tx/abc",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({
          ...SAFE_ENV,
          PI_EXPLORER_LINK: explorerUrl,
        }),
      ).not.toThrow();
    }
  });

  it("aborts for explorer URLs lacking a parsed testnet host or /testnet path", () => {
    for (const explorerUrl of [
      "https://blockexplorer.minepi.com",
      "https://blockexplorer.minepi.com/mainnet/tx",
      "https://blockexplorer.minepi.com/mainnet/tx/?testnet=1",
      "https://blockexplorer.minepi.com/?testnet=1",
      "https://blockexplorer.minepi.com/#testnet",
      "https://blockexplorer.minepi.com/testnetevil",
      "https://blockexplorer.minepi.com/foo/testnet/",
      "https://evil.com/testnet/",
      "https://minepi.com.evil.com/testnet/",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({
          ...SAFE_ENV,
          PI_EXPLORER_LINK: explorerUrl,
        }),
      ).toThrow(/testnet/i);
    }

    expect(() =>
      assertTestnetSafeEnv({
        ...SAFE_ENV,
        PI_EXPLORER_LINK: "http://blockexplorer.minepi.com/testnet/",
      }),
    ).toThrow(/https/i);
  });

  it("accepts official Pi Platform API hosts without query or fragment", () => {
    for (const platformUrl of [
      "https://api.minepi.com",
      "https://api.minepi.com/",
      "https://api.minepi.com/v2",
      "https://api.testnet.minepi.com",
      "https://api.testnet.minepi.com/v2",
      "https://testnet.minepi.com",
      "https://foo.testnet.minepi.com",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({
          ...SAFE_ENV,
          PI_PLATFORM_API_URL: platformUrl,
        }),
      ).not.toThrow();
    }
  });

  it("aborts for non-Pi or mainnet-only platform URL hosts", () => {
    for (const platformUrl of [
      "https://api.mainnet.minepi.com",
      "https://blockexplorer.minepi.com",
      "https://api.minepi.com.evil.com",
      "https://evil.com/api.testnet.minepi.com",
      "http://api.testnet.minepi.com",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({
          ...SAFE_ENV,
          PI_PLATFORM_API_URL: platformUrl,
        }),
      ).toThrow(/mainnet|https/i);
    }
  });

  it("rejects unexpected non-root platform API paths", () => {
    for (const platformUrl of [
      "https://api.minepi.com/admin",
      "https://api.minepi.com/v2/payments",
      "https://api.minepi.com/v2/",
      "https://api.testnet.minepi.com/payments",
      "https://testnet.minepi.com/foo",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({
          ...SAFE_ENV,
          PI_PLATFORM_API_URL: platformUrl,
        }),
      ).toThrow(/root|\/v2|path/i);
    }
  });

  it("rejects platform URL query-string and fragment spoofing", () => {
    for (const platformUrl of [
      "https://api.minepi.com/?testnet=1",
      "https://api.minepi.com/#testnet",
      "https://api.testnet.minepi.com/?testnet=1",
      "https://api.testnet.minepi.com/#testnet",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({
          ...SAFE_ENV,
          PI_PLATFORM_API_URL: platformUrl,
        }),
      ).toThrow(/query|fragment/i);
    }
  });

  it("rejects percent-encoded path traversal in the explorer URL", () => {
    for (const explorerUrl of [
      "https://blockexplorer.minepi.com/testnet/%2e%2e/mainnet",
      "https://blockexplorer.minepi.com/testnet/%2E%2E/mainnet",
      "https://blockexplorer.testnet.minepi.com/%2e%2e/admin",
      "https://blockexplorer.minepi.com/testnet/%2e%2fmainnet",
    ]) {
      expect(() =>
        assertTestnetSafeEnv({
          ...SAFE_ENV,
          PI_EXPLORER_LINK: explorerUrl,
        }),
      ).toThrow(/traversal|percent-encoded|dot/i);
    }
  });

  it("aborts for malformed app, explorer, or platform URLs", () => {
    expect(() =>
      assertTestnetSafeEnv({ ...SAFE_ENV, NEXT_PUBLIC_APP_URL: "not-a-url" }),
    ).toThrow(/NEXT_PUBLIC_APP_URL/);

    expect(() =>
      assertTestnetSafeEnv({ ...SAFE_ENV, PI_EXPLORER_LINK: "not-a-url" }),
    ).toThrow(/PI_EXPLORER_LINK/);

    expect(() =>
      assertTestnetSafeEnv({ ...SAFE_ENV, PI_PLATFORM_API_URL: "not-a-url" }),
    ).toThrow(/PI_PLATFORM_API_URL/);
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

  it("strips a trailing /v2 suffix in dry-run so the request path is never doubled", async () => {
    const fetchImpl = vi.fn(async (input: string) => {
      expect(input).toBe(
        "https://api.minepi.com/v2/payments/incomplete_server_payments",
      );
      return new Response(
        JSON.stringify({
          incomplete_server_payments: [INCOMPLETE_PAYMENT_DTO],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const result = await runTestnetA2uSmokeTest(
      {
        env: { ...SAFE_ENV, PI_PLATFORM_API_URL: "https://api.minepi.com/v2" },
        mode: "dry-run",
      },
      { fetchImpl },
    );

    expect(result).toEqual({
      status: "dry_run_ok",
      mode: "dry-run",
      incompleteCount: 1,
      incompletePaymentIds: ["pay-incomplete-1"],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("strips a trailing /v2 suffix before passing baseUrl to createPayoutClient in --send", async () => {
    const client: PiBackendLike = {
      getIncompleteServerPayments: vi.fn(async () => []),
      getPayment: vi.fn(async () => INCOMPLETE_PAYMENT_DTO),
      createPayment: vi.fn(async () => "pay-smoke-v2"),
      submitPayment: vi.fn(async () => "tx-submit-v2"),
      completePayment: vi.fn(async () => ({
        transaction: { txid: "tx-complete-v2" },
      })),
      cancelPayment: vi.fn(async () => ({})),
    };
    const createPayoutClient = vi.fn(() => client);

    const result = await runTestnetA2uSmokeTest(
      {
        env: { ...SAFE_ENV, PI_PLATFORM_API_URL: "https://api.minepi.com/v2" },
        mode: "send",
        uid: "testnet-uid-42",
      },
      { createPayoutClient },
    );

    expect(createPayoutClient).toHaveBeenCalledWith({
      apiKey: SAFE_ENV.PI_API_KEY,
      walletSecret: SAFE_ENV.PI_SECRET_KEY,
      baseUrl: "https://api.minepi.com",
    });
    expect(result).toEqual({
      status: "send_ok",
      mode: "send",
      paymentId: "pay-smoke-v2",
      txid: "tx-complete-v2",
      amountPi: 0.01,
      uid: "testnet-uid-42",
    });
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
    expect(client.getPayment).toHaveBeenCalledWith("pay-smoke");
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

  it("aborts --send before submitting when the payment network is Pi Network mainnet", async () => {
    const logs: string[] = [];
    const createPayment = vi.fn(async () => "pay-mainnet");
    const submitPayment = vi.fn(async () => "tx-submit");
    const completePayment = vi.fn(async () => ({
      transaction: { txid: "tx-complete" },
    }));
    const client: PiBackendLike = {
      getIncompleteServerPayments: vi.fn(async () => []),
      getPayment: vi.fn(async () => ({
        ...INCOMPLETE_PAYMENT_DTO,
        identifier: "pay-mainnet",
        network: "Pi Network",
      })),
      createPayment,
      submitPayment,
      completePayment,
      cancelPayment: vi.fn(async () => ({})),
    };

    const result = await runTestnetA2uSmokeTest(
      {
        env: SAFE_ENV,
        mode: "send",
        uid: "testnet-uid-42",
      },
      { createPayoutClient: () => client, log: (line) => logs.push(line) },
    );

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.message).toMatch(/Pi Network|mainnet|network/i);
    }
    expect(submitPayment).not.toHaveBeenCalled();
    expect(completePayment).not.toHaveBeenCalled();
  });

  it("aborts dry-run when an incomplete payment reports a mainnet network", async () => {
    const logs: string[] = [];
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          incomplete_server_payments: [
            { ...INCOMPLETE_PAYMENT_DTO, network: "Pi Network" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await runTestnetA2uSmokeTest(
      { env: SAFE_ENV, mode: "dry-run" },
      { fetchImpl, log: (line) => logs.push(line) },
    );

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.message).toMatch(/Pi Network|mainnet|network/i);
    }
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
