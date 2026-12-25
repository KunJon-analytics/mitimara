import type { ColumnDef } from "@tanstack/react-table";
import type { PointsForPiExchange } from "@/generated/prisma/client";
import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { Eye } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { getExchangeStatusMeta } from "@/lib/app/status-mappers";
import { exchangeTableFeatures } from "./exchange-table-features";

export type ExchangeData = Pick<
  PointsForPiExchange,
  "updatedAt" | "amount" | "id" | "status"
>;

export const columns: ColumnDef<
  typeof exchangeTableFeatures,
  ExchangeData
>[] = [
  {
    accessorKey: "updatedAt",
    enableHiding: false,
    header: "Updated",
    cell: ({ row }) => {
      const updated = row.original.updatedAt;
      return (
        <div className="text-center text-muted-foreground tabular-nums">
          {formatDistanceToNow(updated, { addSuffix: true })}
        </div>
      );
    },
  },
  {
    accessorKey: "amount",
    header: "Amount (π)",
    cell: ({ row }) => {
      const amount = row.original.amount;
      return (
        <div className="text-center font-medium tabular-nums">
          π {amount.toFixed(2)}
        </div>
      );
    },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const meta = getExchangeStatusMeta(row.original.status);
      return (
        <div className="flex justify-center">
          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
        </div>
      );
    },
  },
  {
    id: "actions",
    enableHiding: false,
    cell: ({ row }) => {
      const item = row.original;

      return (
        <Button variant="ghost" asChild className="h-11 w-11 p-0">
          <Link href={`/app/exchange/ecosystem/${item.id}`}>
            <span className="sr-only">View Points Exchange details</span>
            <Eye aria-hidden="true" />
          </Link>
        </Button>
      );
    },
  },
];
