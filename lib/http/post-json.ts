export type PostJsonOptions = {
  headers?: HeadersInit;
  timeout?: number;
  credentials?: RequestCredentials;
};

export type PostJsonResult<T = unknown> = {
  status: number;
  data: T;
};

export class HttpJsonError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.name = "HttpJsonError";
    this.status = status;
    this.data = data;
  }
}

export function isHttpJsonError(error: unknown): error is HttpJsonError {
  return error instanceof HttpJsonError;
}

const DEFAULT_TIMEOUT_MS = 10000;

async function readJsonBody(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return undefined;
  }
}

export async function postJson<T = unknown>(
  url: string,
  body: unknown,
  options: PostJsonOptions = {},
): Promise<PostJsonResult<T>> {
  const controller = new AbortController();
  const timeoutMs = options.timeout ?? DEFAULT_TIMEOUT_MS;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      credentials: options.credentials,
      signal: controller.signal,
    });
    const data = await readJsonBody(response);

    if (!response.ok) {
      throw new HttpJsonError(
        `Request failed with status ${response.status}`,
        response.status,
        data,
      );
    }

    return { status: response.status, data: data as T };
  } finally {
    clearTimeout(timeoutId);
  }
}
