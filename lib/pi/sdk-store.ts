export type PiSdkStatus = "loading" | "ready" | "unavailable";

let status: PiSdkStatus = "loading";
let initialized = false;
let initFailed = false;
let inFlightRetry: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function setStatus(next: PiSdkStatus): void {
  if (status === next) {
    return;
  }
  status = next;
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      console.error("Pi SDK status listener failed", error);
    }
  }
}

export function subscribePiSdk(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPiSdkStatus(): PiSdkStatus {
  return status;
}

export function getServerPiSdkStatus(): PiSdkStatus {
  return "loading";
}

export function hasPiPaymentMethods(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.Pi === "object" &&
    window.Pi !== null &&
    typeof window.Pi.createPayment === "function" &&
    typeof window.Pi.authenticate === "function"
  );
}

export function initializePiSdkSafely(sandbox: boolean): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.Pi !== "object" ||
    window.Pi === null
  ) {
    setStatus("unavailable");
    return false;
  }

  if (!initialized) {
    initialized = true;
    try {
      if (typeof window.Pi.init === "function") {
        window.Pi.init({ version: "2.0", sandbox });
      }
    } catch (error) {
      console.error("Pi SDK init failed", error);
      initFailed = true;
      setStatus("unavailable");
      return false;
    }
  }

  if (initFailed) {
    setStatus("unavailable");
    return false;
  }

  if (hasPiPaymentMethods()) {
    setStatus("ready");
    return true;
  }

  setStatus("unavailable");
  return false;
}

export function markPiSdkError(): void {
  if (hasPiPaymentMethods()) {
    setStatus("ready");
    return;
  }
  setStatus("unavailable");
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function ensurePiSdkReady(
  options: {
    timeoutMs?: number;
    pollMs?: number;
    sandbox?: boolean;
  } = {},
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? 2500;
  const pollMs = options.pollMs ?? 150;
  const sandbox =
    options.sandbox ?? process.env.NODE_ENV !== "production";

  const tryReady = (): boolean => {
    if (hasPiPaymentMethods()) {
      return initializePiSdkSafely(sandbox);
    }
    return false;
  };

  if (tryReady()) {
    return true;
  }

  if (
    typeof window !== "undefined" &&
    !hasPiPaymentMethods() &&
    typeof document !== "undefined" &&
    !document.querySelector('script[src*="sdk.minepi.com"]')
  ) {
    return retryLoadPiSdk(sandbox, timeoutMs);
  }

  const deadline = Date.now() + Math.max(0, timeoutMs);
  while (status === "loading" && Date.now() < deadline) {
    await wait(Math.max(1, pollMs));
    if (tryReady()) {
      return true;
    }
  }

  return tryReady();
}

export async function retryLoadPiSdk(
  sandbox: boolean,
  timeoutMs = 6000,
): Promise<boolean> {
  if (typeof window === "undefined") {
    return false;
  }

  if (inFlightRetry) {
    return inFlightRetry;
  }

  if (typeof window.Pi === "object" && window.Pi !== null) {
    if (initFailed) {
      initialized = false;
      initFailed = false;
    }
    return initializePiSdkSafely(sandbox);
  }

  if (typeof document === "undefined") {
    markPiSdkError();
    return false;
  }

  setStatus("loading");

  inFlightRetry = new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = "https://sdk.minepi.com/pi-sdk.js";
    script.async = true;
    script.setAttribute("data-pi-sdk-retry", "true");

    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (loaded: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      inFlightRetry = null;
      if (timer !== null) {
        clearTimeout(timer);
      }
      script.onload = null;
      script.onerror = null;

      if (loaded) {
        initialized = false;
        initFailed = false;
        const ready = initializePiSdkSafely(sandbox);
        if (!ready && script.parentNode) {
          script.parentNode.removeChild(script);
        }
        resolve(ready);
        return;
      }

      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
      markPiSdkError();
      resolve(false);
    };

    timer = setTimeout(() => finish(false), Math.max(0, timeoutMs));
    script.onload = () => finish(true);
    script.onerror = () => finish(false);

    document.head.appendChild(script);
  });
  return inFlightRetry;
}

export function resetPiSdkStoreForTests(): void {
  status = "loading";
  initialized = false;
  initFailed = false;
  inFlightRetry = null;
  listeners.clear();
}
