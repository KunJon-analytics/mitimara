import { cn } from "@/lib/utils";
import { Background } from "./background";

export function BasicLayout({
  title,
  description,
  children,
  tw,
}: {
  title: string;
  description?: string | null;
  children?: React.ReactNode;
  tw?: string;
}) {
  return (
    <Background>
      <div
        tw="flex flex-row items-center justify-between w-full px-14 py-5"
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
          MitiMara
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
          Pi Mainnet field guide
        </div>
      </div>

      <div tw="flex flex-row flex-1 w-full px-14 py-10 items-center justify-between">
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
            tw="text-5xl m-0"
          >
            {title}
          </h1>
          {description ? (
            <p
              style={{
                color: "#C7D6CD",
                lineHeight: 1.35,
                wordBreak: "break-word",
              }}
              tw="text-2xl mt-5 mb-0"
            >
              {description.length > 140
                ? `${description.slice(0, 137)}...`
                : description}
            </p>
          ) : null}
        </div>

        <div
          tw={cn("flex p-3", tw)}
          style={{
            width: 460,
            height: 310,
            backgroundColor: "#F8F5EE",
            border: "2px solid #EAB84B",
            borderRadius: 12,
            flexShrink: 0,
          }}
        >
          <div
            tw="flex w-full h-full overflow-hidden"
            style={{ backgroundColor: "#12291F", borderRadius: 8 }}
          >
            {children}
          </div>
        </div>
      </div>

      <div
        tw="flex flex-row items-center justify-between w-full px-14 py-4"
        style={{
          backgroundColor: "#12291F",
          borderTop: "1px solid rgba(248,245,238,0.14)",
        }}
      >
        <div style={{ color: "#C7D6CD" }} tw="flex text-lg">
          MitiMara Field Guide · 2-of-3 Verification Quorum
        </div>
        <div style={{ color: "#EAB84B" }} tw="flex text-lg">
          Plant. Verify. Earn Pi.
        </div>
      </div>
    </Background>
  );
}
