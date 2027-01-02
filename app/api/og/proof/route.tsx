/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from "next/og";

import {
  parseProofOgParams,
  type AdoptionProofOgModel,
  type MilestoneProofOgModel,
  type PayoutProofOgModel,
} from "./proof-params";
import { SIZE, loadOgImageSrc } from "../utils";

const COLORS = {
  canvas: "#153E2D",
  panel: "#12291F",
  parchment: "#F8F5EE",
  amber: "#EAB84B",
  canopyMuted: "#C7D6CD",
  inkOnAmber: "#1A1E1A",
  hairline: "#2B332E",
} as const;

function InfoRow({
  label,
  value,
  divider,
}: {
  label: string;
  value: string;
  divider: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: 14,
        paddingBottom: 14,
        borderTop: divider
          ? `1px solid ${COLORS.hairline}`
          : "1px solid transparent",
      }}
    >
      <span style={{ display: "flex", fontSize: 16, color: COLORS.canopyMuted }}>
        {label}
      </span>
      <span
        style={{
          display: "flex",
          fontSize: 18,
          fontWeight: 600,
          color: COLORS.parchment,
          marginLeft: 16,
          textAlign: "right",
          maxWidth: 210,
        }}
      >
        {value}
      </span>
    </div>
  );
}

function RecordPanel({
  heading,
  rows,
}: {
  heading: string;
  rows: ReadonlyArray<{ label: string; value: string }>;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        width: 360,
        backgroundColor: COLORS.canvas,
        border: `1px solid ${COLORS.hairline}`,
        borderRadius: 12,
        padding: 24,
      }}
    >
      <span
        style={{
          display: "flex",
          fontSize: 16,
          fontWeight: 700,
          color: COLORS.amber,
        }}
      >
        {heading}
      </span>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          marginTop: 14,
        }}
      >
        {rows.map((row, index) => (
          <InfoRow
            key={row.label}
            label={row.label}
            value={row.value}
            divider={index > 0}
          />
        ))}
      </div>
    </div>
  );
}

function Frame({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: 1200,
        height: 630,
        backgroundColor: COLORS.canvas,
        padding: 28,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          backgroundColor: COLORS.panel,
          border: `1px solid ${COLORS.hairline}`,
          borderRadius: 16,
          padding: 40,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span
            style={{
              display: "flex",
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: "-0.01em",
              color: COLORS.parchment,
            }}
          >
            MitiMara
          </span>
          <span
            style={{
              display: "flex",
              fontSize: 15,
              color: COLORS.canopyMuted,
            }}
          >
            Botanical Proof Card
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

function MilestoneCard({
  model,
  imageSrc,
}: {
  model: MilestoneProofOgModel;
  imageSrc: string;
}) {
  return (
    <Frame>
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          flex: 1,
          marginTop: 28,
          alignItems: "stretch",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            marginRight: 32,
          }}
        >
          <div style={{ display: "flex", flexDirection: "row" }}>
            <div
              style={{
                display: "flex",
                backgroundColor: COLORS.amber,
                color: COLORS.inkOnAmber,
                borderRadius: 8,
                paddingTop: 8,
                paddingBottom: 8,
                paddingLeft: 16,
                paddingRight: 16,
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {model.stageLabel}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 22,
              fontSize: 52,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: "-0.02em",
              color: COLORS.parchment,
              wordBreak: "break-word",
            }}
          >
            {model.title}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 18,
              fontSize: 24,
              lineHeight: 1.3,
              color: COLORS.canopyMuted,
            }}
          >
            {model.location}
          </div>
          {model.verifiedAt ? (
            <div
              style={{
                display: "flex",
                marginTop: 10,
                fontSize: 19,
                color: COLORS.canopyMuted,
              }}
            >
              {`Verified ${model.verifiedAt}`}
            </div>
          ) : null}
        </div>

        {imageSrc ? (
          <div
            style={{
              display: "flex",
              width: 360,
              height: 360,
              flexShrink: 0,
              padding: 10,
              backgroundColor: COLORS.panel,
              border: `1px solid ${COLORS.parchment}`,
              borderRadius: 12,
            }}
          >
            <img
              alt=""
              src={imageSrc}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                borderRadius: 8,
              }}
            />
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 360,
              flexShrink: 0,
            }}
          >
            <RecordPanel
              heading="Proof record"
              rows={[
                { label: "Network", value: "Pi Mainnet" },
                { label: "Stage", value: model.stageLabel },
                { label: "Privacy", value: model.privacyLabel },
                { label: "Status", value: "Quorum verified" },
              ]}
            />
          </div>
        )}
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: 24,
          paddingTop: 16,
          borderTop: `1px solid ${COLORS.hairline}`,
        }}
      >
        <span
          style={{ display: "flex", fontSize: 15, color: COLORS.canopyMuted }}
        >
          {`Pi Mainnet · ${model.privacyLabel}`}
        </span>
        <span
          style={{
            display: "flex",
            fontSize: 15,
            fontWeight: 600,
            color: COLORS.amber,
          }}
        >
          Plant. Verify. Earn Pi.
        </span>
      </div>
    </Frame>
  );
}

function PayoutCard({ model }: { model: PayoutProofOgModel }) {
  return (
    <Frame>
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          flex: 1,
          marginTop: 28,
          alignItems: "stretch",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            marginRight: 32,
          }}
        >
          <div style={{ display: "flex", flexDirection: "row" }}>
            <div
              style={{
                display: "flex",
                backgroundColor: COLORS.amber,
                color: COLORS.inkOnAmber,
                borderRadius: 8,
                paddingTop: 8,
                paddingBottom: 8,
                paddingLeft: 16,
                paddingRight: 16,
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              Verified Pi Mainnet Payout
            </div>
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 22,
              fontSize: 44,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
              color: COLORS.parchment,
              wordBreak: "break-word",
            }}
          >
            {model.label}
          </div>
          {model.amountLabel ? (
            <div
              style={{
                display: "flex",
                marginTop: 18,
                fontSize: 64,
                fontWeight: 700,
                letterSpacing: "-0.02em",
                color: COLORS.amber,
              }}
            >
              {model.amountLabel}
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                marginTop: 18,
                fontSize: 26,
                fontWeight: 600,
                color: COLORS.canopyMuted,
              }}
            >
              Exact Pi amount kept private
            </div>
          )}
          {model.claimedAt ? (
            <div
              style={{
                display: "flex",
                marginTop: 12,
                fontSize: 19,
                color: COLORS.canopyMuted,
              }}
            >
              {`Claimed ${model.claimedAt}`}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: 360,
            flexShrink: 0,
          }}
        >
          <RecordPanel
            heading="Payout record"
            rows={[
              { label: "Network", value: "Pi Mainnet" },
              { label: "Status", value: "Settlement verified" },
              {
                label: "Amount",
                value: model.amountLabel ?? "Kept private",
              },
            ]}
          />
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: 24,
          paddingTop: 16,
          borderTop: `1px solid ${COLORS.hairline}`,
        }}
      >
        <span
          style={{ display: "flex", fontSize: 15, color: COLORS.canopyMuted }}
        >
          Pi Mainnet · Verified payout proof
        </span>
        <span
          style={{
            display: "flex",
            fontSize: 15,
            fontWeight: 600,
            color: COLORS.amber,
          }}
        >
          Plant. Verify. Earn Pi.
        </span>
      </div>
    </Frame>
  );
}

function AdoptionCard({ model }: { model: AdoptionProofOgModel }) {
  return (
    <Frame>
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          flex: 1,
          marginTop: 28,
          alignItems: "stretch",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            marginRight: 32,
          }}
        >
          <div style={{ display: "flex", flexDirection: "row" }}>
            <div
              style={{
                display: "flex",
                backgroundColor: COLORS.amber,
                color: COLORS.inkOnAmber,
                borderRadius: 8,
                paddingTop: 8,
                paddingBottom: 8,
                paddingLeft: 16,
                paddingRight: 16,
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {model.guardianLabel}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 22,
              fontSize: 46,
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: "-0.02em",
              color: COLORS.parchment,
              wordBreak: "break-word",
            }}
          >
            {model.title}
          </div>
          {model.dedication ? (
            <div
              style={{
                display: "flex",
                marginTop: 16,
                fontSize: 24,
                lineHeight: 1.3,
                color: COLORS.parchment,
                wordBreak: "break-word",
              }}
            >
              {`"${model.dedication}"`}
            </div>
          ) : null}
          <div
            style={{
              display: "flex",
              marginTop: 18,
              fontSize: 22,
              lineHeight: 1.3,
              color: COLORS.canopyMuted,
            }}
          >
            {model.location}
          </div>
          {model.activatedAt ? (
            <div
              style={{
                display: "flex",
                marginTop: 10,
                fontSize: 19,
                color: COLORS.canopyMuted,
              }}
            >
              {`Adopted ${model.activatedAt}`}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: 360,
            flexShrink: 0,
          }}
        >
          <RecordPanel
            heading="Guardianship record"
            rows={[
              { label: "Network", value: "Pi Mainnet" },
              {
                label: "Scope",
                value: model.scope === "hex" ? "Neighborhood Hex" : "Tree",
              },
              { label: "Privacy", value: model.privacyLabel },
              { label: "Status", value: "Active guardian" },
            ]}
          />
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: 24,
          paddingTop: 16,
          borderTop: `1px solid ${COLORS.hairline}`,
        }}
      >
        <span
          style={{ display: "flex", fontSize: 15, color: COLORS.canopyMuted }}
        >
          Pi Mainnet · Stewardship, not legal ownership
        </span>
        <span
          style={{
            display: "flex",
            fontSize: 15,
            fontWeight: 600,
            color: COLORS.amber,
          }}
        >
          Plant. Verify. Earn Pi.
        </span>
      </div>
    </Frame>
  );
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const model = parseProofOgParams(searchParams);
  const rawImage = model.kind === "milestone" ? model.imageParam : null;
  const imageSrc = rawImage ? await loadOgImageSrc(rawImage, "") : "";

  return new ImageResponse(
    model.kind === "milestone" ? (
      <MilestoneCard model={model} imageSrc={imageSrc} />
    ) : model.kind === "payout" ? (
      <PayoutCard model={model} />
    ) : (
      <AdoptionCard model={model} />
    ),
    {
      ...SIZE,
      headers: {
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    },
  );
}
