"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const DynamicCalendar = dynamic(
  () => import("./calendar").then((m) => m.Calendar),
  {
    ssr: false,
    loading: () => (
      <Skeleton className="h-[280px] w-[252px] rounded-md" />
    ),
  },
);

export function DatePicker({
  date,
  setDate,
  disabled,
}: {
  date?: Date;
  setDate: (date: Date | undefined) => void;
  disabled?: React.ComponentProps<typeof DynamicCalendar>["disabled"];
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant={"outline"}
          className={cn(
            "min-h-11 w-full min-w-0 justify-start text-left font-normal",
            !date && "text-muted-foreground"
          )}
        >
          <CalendarIcon className="mr-2 size-4" />
          {date ? format(date, "PPP") : <span>Pick a date</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0">
        <DynamicCalendar
          mode="single"
          selected={date}
          onSelect={setDate}
          autoFocus
          disabled={disabled}
        />
      </PopoverContent>
    </Popover>
  );
}
