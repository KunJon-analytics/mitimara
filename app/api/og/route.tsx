/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from "next/og";

import { DESCRIPTION, TITLE } from "@/app/shared-metadata";
import {
  CUTOFF_VERIFICATIONS,
  epochEconomyConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { siteConfig } from "@/config/site";
import { Background } from "./_components/background";
import { SIZE, loadOgImageSrc } from "./utils";

const IMAGE = "assets/og/dashboard.png";
const FOOTER = siteConfig.name;
const MAX_DESCRIPTION_LENGTH = 240;

function truncateAtWord(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;

  const slice = value.slice(0, maxLength - 3);
  const lastSpace = slice.lastIndexOf(" ");
  const cutoff = lastSpace > 0 ? slice.slice(0, lastSpace) : slice;
  const trimmed = cutoff
    .replace(/[\s,;:.!?–—-]+$/, "")
    .replace(/\s+(?:and|or|but|with|by|for|to|of|in|on|at|the|a|an)$/i, "");

  return `${trimmed}...`;
}

function parsePositiveInteger(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const explicitImage = searchParams.get("image")?.trim();
  const imageSrc = explicitImage
    ? await loadOgImageSrc(explicitImage, IMAGE)
    : "";

  const rawTitle = searchParams.get("title")?.trim() || TITLE;
  const title = rawTitle.length > 84 ? `${rawTitle.slice(0, 81)}...` : rawTitle;

  const rawDescription = searchParams.get("description")?.trim() || DESCRIPTION;
  const description = truncateAtWord(rawDescription, MAX_DESCRIPTION_LENGTH);

  const footer = searchParams.get("footer")?.trim() || FOOTER;
  const activeCountries = parsePositiveInteger(searchParams.get("countries"));

  const telemetryRows = [
    {
      label: "Local verify",
      value: `Within ${verificationV2Config.maxPhysicalVerifyMeters} m`,
    },
    {
      label: "Verification quorum",
      value: `${CUTOFF_VERIFICATIONS} of ${treeLogicConfig.maxNoOfTreeVerifications}`,
    },
    {
      label: "Reward epochs",
      value: `${epochEconomyConfig.epochDurationDays} days`,
    },
    activeCountries
      ? { label: "Active countries", value: `${activeCountries}` }
      : { label: "Network", value: "Pi Mainnet" },
  ];

  return new ImageResponse(
    (
      <Background>
        <div
          tw="flex flex-row items-center justify-between w-full px-14 py-6"
          style={{
            backgroundColor: "#12291F",
            borderBottom: "1px solid rgba(248,245,238,0.14)",
          }}
        >
          <div
            style={{
              color: "#F8F5EE",
              letterSpacing: "-0.01em",
            }}
            tw="flex text-2xl"
          >
            {footer}
          </div>
          <div
            style={{
              color: "#1A1E1A",
              backgroundColor: "#EAB84B",
              borderRadius: 8,
              letterSpacing: "-0.01em",
            }}
            tw="flex px-4 py-1.5 text-base"
          >
            Pi Mainnet
          </div>
        </div>

        <div tw="flex flex-row flex-1 w-full px-14 py-12 items-center justify-between">
          <div
            tw="flex flex-col flex-1 pr-10"
            style={{ overflow: "hidden" }}
          >
            <h1
              style={{
                color: "#F8F5EE",
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
                wordBreak: "break-word",
              }}
              tw="text-6xl m-0"
            >
              {title}
            </h1>
            <p
              style={{
                color: "#C7D6CD",
                lineHeight: 1.4,
                wordBreak: "break-word",
              }}
              tw="text-2xl mt-6 mb-0"
            >
              {description}
            </p>
          </div>

          {imageSrc ? (
            <div
              tw="flex p-3"
              style={{
                width: 400,
                height: 340,
                backgroundColor: "#F8F5EE",
                border: "2px solid #EAB84B",
                borderRadius: 12,
                flexShrink: 0,
              }}
            >
              <img
                alt=""
                style={{
                  objectFit: "cover",
                  width: "100%",
                  height: "100%",
                  borderRadius: 8,
                }}
                src={imageSrc}
              />
            </div>
          ) : (
            <div
              tw="flex flex-col justify-between p-7"
              style={{
                width: 410,
                height: 340,
                backgroundColor: "#12291F",
                border: "1px solid #EAB84B",
                borderRadius: 12,
                flexShrink: 0,
              }}
            >
              <div
                tw="flex flex-row items-center justify-between pb-3"
                style={{
                  borderBottom: "1px solid rgba(248,245,238,0.14)",
                }}
              >
                <span
                  style={{
                    color: "#EAB84B",
                    letterSpacing: "-0.01em",
                  }}
                  tw="flex text-lg"
                >
                  Live network rules
                </span>
                <span
                  style={{
                    color: "#C7D6CD",
                    backgroundColor: "rgba(248,245,238,0.08)",
                    borderRadius: 8,
                    letterSpacing: "-0.01em",
                  }}
                  tw="flex px-3 py-1 text-sm"
                >
                  Open Pi pools
                </span>
              </div>

              <div tw="flex flex-col justify-between flex-1 pt-2">
                {telemetryRows.map((row, idx) => (
                  <div
                    key={row.label}
                    tw="flex flex-row items-baseline justify-between py-2"
                    style={
                      idx < telemetryRows.length - 1
                        ? { borderBottom: "1px solid rgba(248,245,238,0.12)" }
                        : undefined
                    }
                  >
                    <span
                      style={{ color: "#C7D6CD", letterSpacing: "-0.01em" }}
                      tw="flex text-base"
                    >
                      {row.label}
                    </span>
                    <span
                      style={{
                        color: "#EAB84B",
                        letterSpacing: "-0.01em",
                      }}
                      tw="flex text-2xl"
                    >
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div
          tw="flex flex-row items-center justify-between w-full px-14 py-5"
          style={{
            backgroundColor: "#12291F",
            borderTop: "1px solid rgba(248,245,238,0.14)",
          }}
        >
          <div style={{ color: "#C7D6CD" }} tw="flex text-xl">
            {`3-Stage dMRV · Within ${verificationV2Config.maxPhysicalVerifyMeters} m Local Verify · ${epochEconomyConfig.epochDurationDays}-Day Reward Epochs`}
          </div>
          <div style={{ color: "#EAB84B" }} tw="flex text-xl">
            Plant. Verify. Earn Pi.
          </div>
        </div>
      </Background>
    ),
    {
      ...SIZE,
      headers: {
        "Cache-Control":
          "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
