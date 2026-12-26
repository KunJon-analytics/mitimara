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
      style={{ backgroundColor: "#0e3a2e", color: "#f2efe6" }}
    >
      <div
        tw="flex w-full h-full absolute inset-0"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, rgba(255,210,0,0.03) 0px, rgba(255,210,0,0.03) 1px, transparent 1px, transparent 16px)",
        }}
      />
      {children}
    </div>
  );
}
