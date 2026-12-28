"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${days}d ${String(hours).padStart(2, "0")}h ${String(
    minutes,
  ).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

export function EpochCountdown({ endsAt }: { endsAt: string }) {
  const targetMs = new Date(endsAt).getTime();
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => {
      setRemainingMs(Math.max(0, targetMs - Date.now()));
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [targetMs]);

  if (remainingMs === null) {
    return (
      <span className="tabular-nums">
        Ends {format(new Date(targetMs), "PPP p")}
      </span>
    );
  }

  if (remainingMs <= 0) {
    return <span className="tabular-nums">Epoch closing</span>;
  }

  return (
    <span className="whitespace-nowrap tabular-nums" aria-live="off">
      {formatRemaining(remainingMs)} left
    </span>
  );
}
