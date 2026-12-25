import { AlertCircle, CheckCircle2, Clock } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import { getRecommendationStatusMeta } from "@/lib/app/status-mappers";
import type * as $Enums from "@/generated/prisma/enums";

function RecommendationStatusBadge({
  status,
}: {
  status: $Enums.TreeRecommendationStatus;
}) {
  const meta = getRecommendationStatusMeta(status);

  const icon =
    status === "PENDING" ? (
      <Clock aria-hidden="true" />
    ) : status === "COMPLETED" ? (
      <CheckCircle2 aria-hidden="true" />
    ) : (
      <AlertCircle aria-hidden="true" />
    );

  return (
    <StatusBadge tone={meta.tone} icon={icon}>
      {meta.label}
    </StatusBadge>
  );
}

export default RecommendationStatusBadge;
