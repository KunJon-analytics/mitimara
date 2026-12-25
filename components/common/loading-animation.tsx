import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const loadingVariants = cva("animate-pulse rounded-full duration-700", {
  variants: {
    variant: {
      default: "bg-current",
      inverse: "bg-current",
    },
    size: {
      default: "h-1 w-1",
      lg: "h-1.5 w-1.5",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

interface Props
  extends React.ComponentProps<"div">,
    VariantProps<typeof loadingVariants> {}

export function LoadingAnimation({
  className,
  variant,
  size,
  ...props
}: Props) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("flex items-center justify-center gap-1", className)}
      {...props}
    >
      <div aria-hidden="true" className={cn(loadingVariants({ variant, size }))} />
      <div
        aria-hidden="true"
        className={cn(loadingVariants({ variant, size }), "delay-150")}
      />
      <div
        aria-hidden="true"
        className={cn(loadingVariants({ variant, size }), "delay-300")}
      />
      <span className="sr-only">Loading</span>
    </div>
  );
}
