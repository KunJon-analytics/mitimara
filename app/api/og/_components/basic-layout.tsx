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
          MITIMARA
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
          PI MAINNET FIELD GUIDE
        </div>
      </div>

      <div tw="flex flex-row flex-1 w-full px-14 py-10 items-center justify-between">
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
            tw="text-5xl m-0"
          >
            {title}
          </h1>
          {description ? (
            <p
              style={{
                color: "#c2d4cb",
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
            backgroundColor: "#f2efe6",
            border: "3px solid #ffd200",
            flexShrink: 0,
          }}
        >
          <div
            tw="flex w-full h-full overflow-hidden"
            style={{ backgroundColor: "#09271f" }}
          >
            {children}
          </div>
        </div>
      </div>

      <div
        tw="flex flex-row items-center justify-between w-full px-14 py-4"
        style={{
          backgroundColor: "#09271f",
          borderTop: "2px dashed rgba(255,210,0,0.45)",
        }}
      >
        <div style={{ color: "#c2d4cb" }} tw="flex text-lg">
          MitiMara Field Guide · 2-of-3 Verification Quorum
        </div>
        <div style={{ color: "#ffd200", fontFamily: "Cal" }} tw="flex text-lg">
          Plant. Verify. Earn Pi.
        </div>
      </div>
    </Background>
  );
}
