import { cn } from "@/lib/utils";

type ShellProps = React.HTMLAttributes<HTMLDivElement>;

function Shell({ children, className, ...props }: ShellProps) {
  return (
    <div
      className={cn(
        "w-full rounded-xl border border-border bg-card px-4 py-5 md:p-6",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export { Shell };
