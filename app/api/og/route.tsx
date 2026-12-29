/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from "next/og";

import { DESCRIPTION, TITLE } from "@/app/shared-metadata";
import {
  CUTOFF_VERIFICATIONS,
  epochEconomyConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { ACTIVE_COUNTRIES, siteConfig } from "@/config/site";
import { Background } from "./_components/background";
import { SIZE, getCalSemiBold, loadOgImageSrc } from "./utils";

const IMAGE = "assets/og/dashboard.png";
const FOOTER = siteConfig.name;
const MAX_DESCRIPTION_LENGTH = 200;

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

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const explicitImage = searchParams.get("image")?.trim();
  const [calSemiBoldData, imageSrc] = await Promise.all([
    getCalSemiBold(),
    explicitImage ? loadOgImageSrc(explicitImage, IMAGE) : Promise.resolve(""),
  ]);

  const rawTitle = searchParams.get("title")?.trim() || TITLE;
  const title = rawTitle.length > 84 ? `${rawTitle.slice(0, 81)}...` : rawTitle;

  const rawDescription = searchParams.get("description")?.trim() || DESCRIPTION;
  const description = truncateAtWord(rawDescription, MAX_DESCRIPTION_LENGTH);

  const footer = searchParams.get("footer")?.trim() || FOOTER;

  const telemetryRows = [
    {
      label: "LOCAL VERIFY",
      value: `<= ${verificationV2Config.maxPhysicalVerifyMeters} M`,
    },
    {
      label: "VERIFICATION QUORUM",
      value: `${CUTOFF_VERIFICATIONS} OF ${treeLogicConfig.maxNoOfTreeVerifications}`,
    },
    {
      label: "REWARD EPOCHS",
      value: `${epochEconomyConfig.epochDurationDays} DAYS`,
    },
    { label: "ACTIVE COUNTRIES", value: `${ACTIVE_COUNTRIES}` },
  ];

  return new ImageResponse(
    (
      <Background>
        <div
          tw="flex flex-row items-center justify-between w-full px-14 py-6"
          style={{
            backgroundColor: "#09271f",
            borderBottom: "3px solid #ffd200",
          }}
        >
          <div
            style={{
              fontFamily: "Cal",
              color: "#ffd200",
              letterSpacing: "0.08em",
            }}
            tw="flex text-2xl uppercase"
          >
            {footer}
          </div>
          <div
            style={{
              fontFamily: "Cal",
              color: "#0b2d23",
              backgroundColor: "#ffd200",
              letterSpacing: "0.06em",
            }}
            tw="flex px-4 py-1 text-base uppercase"
          >
            PI MAINNET
          </div>
        </div>

        <div tw="flex flex-row flex-1 w-full px-14 py-12 items-center justify-between">
          <div
            tw="flex flex-col flex-1 pr-10"
            style={{ overflow: "hidden" }}
          >
            <h1
              style={{
                fontFamily: "Cal",
                color: "#f2efe6",
                lineHeight: 0.98,
                letterSpacing: "-0.02em",
                textTransform: "uppercase",
                wordBreak: "break-word",
              }}
              tw="text-6xl m-0"
            >
              {title}
            </h1>
            <p
              style={{
                color: "#c2d4cb",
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
                backgroundColor: "#f2efe6",
                border: "3px solid #ffd200",
                flexShrink: 0,
              }}
            >
              <img
                alt=""
                style={{ objectFit: "cover", width: "100%", height: "100%" }}
                src={imageSrc}
              />
            </div>
          ) : (
            <div
              tw="flex flex-col justify-between p-7"
              style={{
                width: 410,
                height: 340,
                backgroundColor: "#09271f",
                border: "3px solid #ffd200",
                flexShrink: 0,
              }}
            >
              <div
                tw="flex flex-row items-center justify-between pb-3"
                style={{
                  borderBottom: "2px dashed rgba(255,210,0,0.45)",
                }}
              >
                <span
                  style={{
                    fontFamily: "Cal",
                    color: "#ffd200",
                    letterSpacing: "0.08em",
                  }}
                  tw="flex text-lg uppercase"
                >
                  LIVE NETWORK RULES
                </span>
                <span
                  style={{ color: "#c2d4cb", letterSpacing: "0.06em" }}
                  tw="flex text-sm uppercase"
                >
                  OPEN POTS
                </span>
              </div>

              <div tw="flex flex-col justify-between flex-1 pt-2">
                {telemetryRows.map((row, idx) => (
                  <div
                    key={row.label}
                    tw="flex flex-row items-baseline justify-between py-2"
                    style={
                      idx < telemetryRows.length - 1
                        ? { borderBottom: "1px dashed rgba(255,210,0,0.28)" }
                        : undefined
                    }
                  >
                    <span
                      style={{ color: "#c2d4cb", letterSpacing: "0.06em" }}
                      tw="flex text-base uppercase"
                    >
                      {row.label}
                    </span>
                    <span
                      style={{
                        fontFamily: "Cal",
                        color: "#ffd200",
                        letterSpacing: "0.02em",
                      }}
                      tw="flex text-2xl uppercase"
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
            backgroundColor: "#09271f",
            borderTop: "2px dashed rgba(255,210,0,0.45)",
          }}
        >
          <div style={{ color: "#c2d4cb" }} tw="flex text-xl">
            {`3-Stage dMRV · <= ${verificationV2Config.maxPhysicalVerifyMeters} m Local Verify · ${epochEconomyConfig.epochDurationDays}-Day Reward Epochs`}
          </div>
          <div style={{ color: "#ffd200", fontFamily: "Cal" }} tw="flex text-xl">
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
      fonts: [
        {
          name: "Cal",
          data: calSemiBoldData,
          style: "normal",
          weight: 600,
        },
      ],
    },
  );
}
