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
          style={{ fontFamily: "Cal", color: "#ffd200", letterSpacing: "0.06em" }}
          tw="flex text-2xl uppercase"
        >
          MITIMARA
        </div>
        <div
          style={{ fontFamily: "Cal", color: "#c2d4cb", letterSpacing: "0.08em" }}
          tw="flex text-lg uppercase"
        >
          PI MAINNET FIELD GUIDE
        </div>
      </div>

      <div tw="flex flex-col flex-1 justify-between w-full px-14 pt-8 pb-0">
        <div tw="flex flex-col">
          <h1
            style={{ fontFamily: "Cal", color: "#f2efe6", lineHeight: 1.06 }}
            tw="text-5xl m-0"
          >
            {title}
          </h1>
          {description ? (
            <p
              style={{ color: "#c2d4cb", lineHeight: 1.35 }}
              tw="text-2xl mt-3 mb-0"
            >
              {description.length > 140
                ? `${description.slice(0, 137)}...`
                : description}
            </p>
          ) : null}
        </div>
        <div
          tw={cn("flex flex-col justify-center mt-6 overflow-hidden", tw)}
          style={{
            borderTop: "2px solid #ffd200",
            borderLeft: "2px solid rgba(255,210,0,0.45)",
            borderRight: "2px solid rgba(255,210,0,0.45)",
            backgroundColor: "#09271f",
          }}
        >
          {children}
        </div>
      </div>
    </Background>
  );
}
