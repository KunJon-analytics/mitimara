import * as React from "react";

import { cn } from "@/lib/utils";

export interface BrandLogoProps
  extends React.HTMLAttributes<HTMLSpanElement> {
  size?: number | string;
  strokeWidth?: number | string;
}

export function BrandLogo({
  className,
  size,
  strokeWidth,
  style,
  ...props
}: BrandLogoProps) {
  void strokeWidth;

  const dimensionStyle: React.CSSProperties = {
    ...(size !== undefined ? { width: size, height: size } : {}),
    ...style,
  };

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center",
        className,
      )}
      style={dimensionStyle}
      {...props}
    >
      <span
        className="block size-full bg-current"
        style={{
          maskImage: 'url("/logo.svg")',
          WebkitMaskImage: 'url("/logo.svg")',
          maskRepeat: "no-repeat",
          WebkitMaskRepeat: "no-repeat",
          maskPosition: "center",
          WebkitMaskPosition: "center",
          maskSize: "contain",
          WebkitMaskSize: "contain",
        }}
      />
    </span>
  );
}
