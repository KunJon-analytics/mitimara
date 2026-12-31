import { createSign } from "node:crypto";

import {
  mapChangedFilesToUrls,
  submitIndexNowUrls,
} from "@/lib/seo/indexnow";

const SITE_URL = "https://www.mitimara.com";
const HOST = "www.mitimara.com";
const KEY_LOCATION = `${SITE_URL}/indexnow-key.txt`;
const SITEMAP_URL = `${SITE_URL}/sitemap.xml`;
const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GSC_SITEMAP_URL =
  `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(`${SITE_URL}/`)}` +
  `/sitemaps/${encodeURIComponent(SITEMAP_URL)}`;

type ServiceAccount = {
  client_email?: unknown;
  private_key?: unknown;
};

function base64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function createServiceAccountAssertion(account: ServiceAccount): string {
  if (
    typeof account.client_email !== "string" ||
    typeof account.private_key !== "string"
  ) {
    throw new Error(
      "GSC_SERVICE_ACCOUNT_JSON must include client_email and private_key",
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: GSC_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${claims}`;

  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(account.private_key).toString("base64url");

  return `${signingInput}.${signature}`;
}

async function requestGoogleAccessToken(account: ServiceAccount): Promise<string> {
  const assertion = createServiceAccountAssertion(account);
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Google OAuth token exchange failed (${response.status})${
        body ? `: ${body}` : ""
      }`,
    );
  }

  const payload = (await response.json()) as { access_token?: unknown };
  if (typeof payload.access_token !== "string" || !payload.access_token) {
    throw new Error("Google OAuth token exchange returned no access_token");
  }
  return payload.access_token;
}

async function pingGoogleSitemap(rawCredentials: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawCredentials);
  } catch {
    throw new Error("GSC_SERVICE_ACCOUNT_JSON is not valid JSON");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("GSC_SERVICE_ACCOUNT_JSON must be a JSON object");
  }

  const accessToken = await requestGoogleAccessToken(
    parsed as ServiceAccount,
  );
  const response = await fetch(GSC_SITEMAP_URL, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Google Search Console sitemap ping failed (${response.status})${
        body ? `: ${body}` : ""
      }`,
    );
  }
}

async function main(): Promise<number> {
  const changedFiles = process.argv
    .slice(2)
    .map((file) => file.trim())
    .filter(Boolean);
  const urls = mapChangedFilesToUrls(changedFiles, SITE_URL);

  if (urls.length === 0) {
    console.log(
      "No public URLs changed; skipping IndexNow submission and sitemap ping.",
    );
    return 0;
  }

  console.log(
    `Mapped ${changedFiles.length} changed file(s) to ${urls.length} public URL(s).`,
  );

  const indexNowKey = process.env.INDEXNOW_API_KEY;
  if (!indexNowKey) {
    console.log(
      "INDEXNOW_API_KEY is not set; skipping IndexNow submission.",
    );
  } else {
    try {
      const result = await submitIndexNowUrls({
        urls,
        key: indexNowKey,
        host: HOST,
        keyLocation: KEY_LOCATION,
      });
      if (result.skipped) {
        console.log(
          `IndexNow submission skipped (${result.reason ?? "unknown"}).`,
        );
      } else {
        console.log(
          `IndexNow submitted ${result.count} URL(s) (HTTP ${
            result.status ?? "unknown"
          }).`,
        );
      }
    } catch (error) {
      console.warn(
        "IndexNow submission failed; continuing:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  const gscCredentials = process.env.GSC_SERVICE_ACCOUNT_JSON;
  if (!gscCredentials) {
    console.log(
      "GSC_SERVICE_ACCOUNT_JSON is not set; skipping Google Search Console sitemap ping.",
    );
    return 0;
  }

  try {
    await pingGoogleSitemap(gscCredentials);
    console.log(`Google Search Console sitemap ping sent for ${SITEMAP_URL}.`);
  } catch (error) {
    console.warn(
      "Google Search Console sitemap ping failed; continuing:",
      error instanceof Error ? error.message : error,
    );
  }

  return 0;
}

void main().then((code) => {
  process.exitCode = code;
});
