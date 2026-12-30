import { cn } from "@/lib/utils";

const GROWTH_STAGES = [
  {
    label: "Day 0 Planting",
    percent: 30,
    radius: 86,
    color: "hsl(var(--canopy-accent))",
  },
  {
    label: "Day 90 Survival",
    percent: 35,
    radius: 64,
    color: "hsl(var(--canopy-foreground))",
  },
  {
    label: "Day 365 Mature",
    percent: 35,
    radius: 42,
    color: "hsl(var(--canopy-muted))",
  },
] as const;

export function GrowthRingsVisual({ className }: { className?: string }) {
  const description =
    "Tree survival stages: Day 0 Planting 30%, Day 90 Survival 35%, Day 365 Mature 35%";

  return (
    <svg
      role="img"
      aria-label={description}
      viewBox="0 0 380 220"
      className={cn("h-auto w-full", className)}
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>{description}</title>
      <g>
        {GROWTH_STAGES.map((stage) => (
          <g key={stage.label}>
            <circle
              cx="106"
              cy="110"
              r={stage.radius}
              fill="none"
              stroke="hsl(var(--canopy-muted))"
              strokeOpacity="0.24"
              strokeWidth="10"
            />
            <circle
              cx="106"
              cy="110"
              r={stage.radius}
              fill="none"
              stroke={stage.color}
              strokeWidth="10"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${stage.percent} 100`}
              transform="rotate(-90 106 110)"
            />
          </g>
        ))}
      </g>
      <g>
        {GROWTH_STAGES.map((stage, index) => {
          const rowY = 78 + index * 38;
          return (
            <g key={stage.label}>
              <circle cx="208" cy={rowY - 4} r="4" fill={stage.color} />
              <text
                x="220"
                y={rowY}
                fill="hsl(var(--canopy-foreground))"
                className="font-sans"
                fontSize="13"
                fontWeight="500"
              >
                {stage.label}
              </text>
              <text
                x="366"
                y={rowY}
                textAnchor="end"
                fill="hsl(var(--canopy-accent))"
                className="font-sans tabular-nums"
                fontSize="13"
                fontWeight="600"
              >
                {stage.percent}%
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
