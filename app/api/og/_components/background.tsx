import { cn } from "@/lib/utils";

export function Background({
  children,
  tw,
}: {
  children: React.ReactNode;
  tw?: string;
}) {
  return (
    <div
      tw={cn("relative flex flex-col w-full h-full", tw)}
      style={{ backgroundColor: "#153E2D", color: "#F8F5EE" }}
    >
      <div
        tw="flex w-full h-full absolute inset-0"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, rgba(248,245,238,0.03) 0px, rgba(248,245,238,0.03) 1px, transparent 1px, transparent 24px)",
        }}
      />
      {children}
    </div>
  );
}
