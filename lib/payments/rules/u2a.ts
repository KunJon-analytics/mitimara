import { subscriptionConfig } from "@/config/rules";
import {
  validateHexAdoptionDraft,
  validateTreeAdoptionDraft,
} from "@/lib/adoptions/rules";
import type { AdoptionRuleFailure } from "@/lib/adoptions/types";

import type {
  A2UPaymentType,
  HexAdoptionDepositState,
  HorizonTransaction,
  LocalBountyDepositState,
  PaymentCaller,
  PaymentFailure,
  PiPaymentSnapshot,
  StoredPayment,
  TreeAdoptionDepositState,
  U2APaymentType,
} from "../types";

export const STROOP_SCALE = 1e7;
export const AMOUNT_TOLERANCE = 1e-7;
export const ALLOWED_HORIZON_ORIGINS = [
  "https://api.mainnet.minepi.com",
  "https://api.testnet.minepi.com",
] as const;

const HORIZON_TX_PATH = /^\/transactions\/[a-f0-9]+$/i;

export function floorToStroops(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }

  return Math.floor(amount * STROOP_SCALE + 1e-7) / STROOP_SCALE;
}

export function withinStroopTolerance(
  a: number,
  b: number,
  tolerance: number = AMOUNT_TOLERANCE,
): boolean {
  return (
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    Math.abs(a - b) <= tolerance
  );
}

export function isU2APaymentType(value: string): value is U2APaymentType {
  return (
    value === "DONATE" ||
    value === "SUBSCRIBE" ||
    value === "LOCAL_BOUNTY" ||
    value === "ADOPT_TREE" ||
    value === "ADOPT_HEX"
  );
}

export function isA2UPaymentType(value: string): value is A2UPaymentType {
  return (
    value === "CLAIM_REWARD" ||
    value === "POINTS_EXCHANGE" ||
    value === "EPOCH_PAYOUT" ||
    value === "ADOPTION_BONUS"
  );
}

export function validateHorizonTxUrl(
  rawUrl: string,
  allowedOrigins: readonly string[] = ALLOWED_HORIZON_ORIGINS,
): { ok: true; url: string } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Malformed Horizon transaction URL" };
  }

  if (url.protocol !== "https:") {
    return { ok: false, reason: "Horizon transaction URL must use HTTPS" };
  }

  if (url.username !== "" || url.password !== "") {
    return {
      ok: false,
      reason: "Horizon transaction URL must not include credentials",
    };
  }

  if (url.search !== "" || url.hash !== "" || /[?#]/.test(rawUrl)) {
    return {
      ok: false,
      reason: "Horizon transaction URL must not include a query or hash",
    };
  }

  if (!allowedOrigins.includes(url.origin)) {
    return {
      ok: false,
      reason: "Horizon transaction origin is not allowlisted",
    };
  }

  if (!HORIZON_TX_PATH.test(url.pathname)) {
    return {
      ok: false,
      reason: "Horizon transaction path is invalid",
    };
  }

  return { ok: true, url: url.toString() };
}

function failure(
  code: PaymentFailure["failure"],
  status: PaymentFailure["status"],
  message: string,
): PaymentFailure {
  return { ok: false, failure: code, status, message };
}

function mapAdoptionRuleFailure(
  failure: AdoptionRuleFailure,
): PaymentFailure {
  switch (failure.code) {
    case "tree_not_found":
      return failureResult("not_found", 404, failure.message);
    case "self_adoption":
      return failureResult("forbidden", 403, failure.message);
    case "tree_not_adoptable":
      return failureResult("payment_conflict", 409, failure.message);
    case "invalid_amount":
      return failureResult("invalid_amount", 400, failure.message);
    case "invalid_h3_cell":
    case "invalid_dedication":
    default:
      return failureResult("invalid_request", 400, failure.message);
  }
}

function failureResult(
  code: PaymentFailure["failure"],
  status: PaymentFailure["status"],
  message: string,
): PaymentFailure {
  return { ok: false, failure: code, status, message };
}

export function verifyU2AApproval(input: {
  piPayment: PiPaymentSnapshot;
  caller: PaymentCaller;
  bounty: LocalBountyDepositState | null;
  treeAdoption?: TreeAdoptionDepositState | null;
  hexAdoption?: HexAdoptionDepositState | null;
  now?: Date;
}):
  | {
      ok: true;
      type: U2APaymentType;
      amount: number;
      purposeId: string;
    }
  | PaymentFailure {
  const {
    piPayment,
    caller,
    bounty,
    treeAdoption = null,
    hexAdoption = null,
    now,
  } = input;

  if (piPayment.direction !== "user_to_app") {
    return failure(
      "invalid_request",
      400,
      "Payment must be a user-to-app payment",
    );
  }

  if (piPayment.uid !== caller.uid) {
    return failure(
      "forbidden",
      403,
      "Payment does not belong to the authenticated user",
    );
  }

  if (!isU2APaymentType(piPayment.type)) {
    return failure("unsupported_type", 400, "Unsupported payment type");
  }

  const type = piPayment.type;
  const purposeId = piPayment.purposeId;

  if (!Number.isFinite(piPayment.amount)) {
    return failure("invalid_amount", 400, "Payment amount must be finite");
  }

  if (type === "DONATE") {
    if (piPayment.amount <= 0) {
      return failure(
        "invalid_amount",
        400,
        "Donation amount must be greater than zero",
      );
    }

    if (purposeId !== caller.id) {
      return failure(
        "purpose_mismatch",
        400,
        "Donation purpose must be the caller's user id",
      );
    }

    return { ok: true, type, amount: piPayment.amount, purposeId };
  }

  if (type === "SUBSCRIBE") {
    if (purposeId !== caller.id) {
      return failure(
        "purpose_mismatch",
        400,
        "Subscription purpose must be the caller's user id",
      );
    }

    if (!withinStroopTolerance(piPayment.amount, subscriptionConfig.fee)) {
      return failure(
        "amount_mismatch",
        400,
        "Subscription amount does not match the configured fee",
      );
    }

    return { ok: true, type, amount: piPayment.amount, purposeId };
  }

  if (type === "ADOPT_TREE") {
    if (!Number.isFinite(piPayment.amount) || piPayment.amount <= 0) {
      return failure(
        "invalid_amount",
        400,
        "Tree adoption amount must be greater than zero",
      );
    }

    if (!treeAdoption) {
      return failure("not_found", 404, "Tree adoption not found");
    }
    if (treeAdoption.id !== purposeId) {
      return failure(
        "purpose_mismatch",
        400,
        "Payment purpose does not match the tree adoption",
      );
    }
    if (treeAdoption.adopterUserId !== caller.id) {
      return failure(
        "forbidden",
        403,
        "Only the adopter can fund this tree adoption",
      );
    }
    if (
      treeAdoption.status !== "PENDING" ||
      treeAdoption.paymentId !== null
    ) {
      return failure(
        "payment_conflict",
        409,
        "Tree adoption is not pending payment",
      );
    }
    if (!withinStroopTolerance(piPayment.amount, treeAdoption.amountPi)) {
      return failure(
        "amount_mismatch",
        400,
        "Payment amount does not match the tree adoption",
      );
    }
    if (!treeAdoption.tree) {
      return failure("not_found", 404, "Tree not found");
    }
    if (treeAdoption.tree.planterId === caller.id) {
      return failure(
        "forbidden",
        403,
        "You cannot adopt a tree you planted",
      );
    }
    const validation = validateTreeAdoptionDraft({
      adopterUserId: caller.id,
      tree: treeAdoption.tree,
      amountPi: treeAdoption.amountPi,
      dedication: null,
    });
    if (!validation.ok) {
      return mapAdoptionRuleFailure(validation);
    }

    return { ok: true, type, amount: piPayment.amount, purposeId };
  }

  if (type === "ADOPT_HEX") {
    if (!Number.isFinite(piPayment.amount) || piPayment.amount <= 0) {
      return failure(
        "invalid_amount",
        400,
        "Hex adoption amount must be greater than zero",
      );
    }

    if (!hexAdoption) {
      return failure("not_found", 404, "Hex adoption not found");
    }
    if (hexAdoption.id !== purposeId) {
      return failure(
        "purpose_mismatch",
        400,
        "Payment purpose does not match the hex adoption",
      );
    }
    if (hexAdoption.adopterUserId !== caller.id) {
      return failure(
        "forbidden",
        403,
        "Only the adopter can fund this hex adoption",
      );
    }
    if (
      hexAdoption.status !== "PENDING" ||
      hexAdoption.paymentId !== null
    ) {
      return failure(
        "payment_conflict",
        409,
        "Hex adoption is not pending payment",
      );
    }
    if (!withinStroopTolerance(piPayment.amount, hexAdoption.amountPi)) {
      return failure(
        "amount_mismatch",
        400,
        "Payment amount does not match the hex adoption",
      );
    }
    const validation = validateHexAdoptionDraft({
      h3Res8: hexAdoption.h3Res8,
      amountPi: hexAdoption.amountPi,
      dedication: null,
    });
    if (!validation.ok) {
      return mapAdoptionRuleFailure(validation);
    }

    return { ok: true, type, amount: piPayment.amount, purposeId };
  }

  if (type === "LOCAL_BOUNTY") {
    if (!Number.isFinite(piPayment.amount) || piPayment.amount <= 0) {
      return failure(
        "invalid_amount",
        400,
        "Local bounty amount must be greater than zero",
      );
    }
  }

  if (!bounty) {
    return failure("not_found", 404, "Local bounty not found");
  }

  if (bounty.id !== purposeId) {
    return failure(
      "purpose_mismatch",
      400,
      "Payment purpose does not match the local bounty",
    );
  }

  if (bounty.creatorId !== caller.id) {
    return failure(
      "forbidden",
      403,
      "Only the local bounty creator can fund this bounty",
    );
  }

  if (bounty.paymentId !== null) {
    return failure(
      "bounty_already_deposited",
      409,
      "Local bounty already has a deposit",
    );
  }

  if (!withinStroopTolerance(piPayment.amount, bounty.totalBounty)) {
    return failure(
      "amount_mismatch",
      400,
      "Payment amount does not match the local bounty total",
    );
  }

  if (
    bounty.endDate &&
    bounty.endDate.getTime() <= (now ?? new Date()).getTime()
  ) {
    return failure(
      "payment_conflict",
      409,
      "Local bounty end date has already passed. Update the bounty dates before depositing.",
    );
  }

  return { ok: true, type, amount: piPayment.amount, purposeId };
}

export function verifyHorizonTransaction(input: {
  piPayment: PiPaymentSnapshot;
  dbPayment: StoredPayment;
  horizonTx: HorizonTransaction;
  expectedAppWallet: string;
  expectedTxid?: string;
}): { ok: true; txid: string } | { ok: false; reason: string } {
  const { piPayment, dbPayment, horizonTx, expectedAppWallet, expectedTxid } =
    input;

  if (piPayment.direction !== "user_to_app") {
    return { ok: false, reason: "Pi payment is not a user-to-app payment" };
  }

  if (piPayment.transaction === null) {
    return { ok: false, reason: "Pi payment has no blockchain transaction" };
  }

  if (piPayment.transaction.verified !== true) {
    return { ok: false, reason: "Pi transaction is not verified" };
  }

  const txid = piPayment.transaction.txid;

  if (expectedTxid !== undefined && expectedTxid !== txid) {
    return { ok: false, reason: "Transaction id does not match expected txid" };
  }

  if (horizonTx.hash !== txid) {
    return { ok: false, reason: "Horizon transaction hash does not match txid" };
  }

  if (horizonTx.successful !== true) {
    return { ok: false, reason: "Horizon transaction was not successful" };
  }

  if (horizonTx.memoType !== "text") {
    return { ok: false, reason: "Horizon transaction memo type is not text" };
  }

  if (horizonTx.memo !== dbPayment.paymentId) {
    return { ok: false, reason: "Horizon memo does not match payment id" };
  }

  if (piPayment.paymentId !== dbPayment.paymentId) {
    return { ok: false, reason: "Pi payment id does not match stored payment" };
  }

  if (piPayment.toAddress !== expectedAppWallet) {
    return { ok: false, reason: "Pi payment recipient is not the app wallet" };
  }

  if (piPayment.type !== dbPayment.type) {
    return { ok: false, reason: "Pi payment type does not match stored payment" };
  }

  if (piPayment.purposeId !== dbPayment.purposeId) {
    return {
      ok: false,
      reason: "Pi payment purpose does not match stored payment",
    };
  }

  if (!withinStroopTolerance(piPayment.amount, dbPayment.amount)) {
    return {
      ok: false,
      reason: "Pi payment amount does not match stored payment",
    };
  }

  const matchingOperation = horizonTx.operations.find((operation) => {
    if (
      operation.type !== "payment" ||
      operation.assetType !== "native" ||
      operation.to !== expectedAppWallet
    ) {
      return false;
    }

    const operationAmount = Number(operation.amount);
    return (
      Number.isFinite(operationAmount) &&
      operationAmount >= dbPayment.amount - AMOUNT_TOLERANCE
    );
  });

  if (!matchingOperation) {
    return {
      ok: false,
      reason: "Horizon transaction has no matching native payment operation",
    };
  }

  return { ok: true, txid };
}
