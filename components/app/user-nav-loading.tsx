import React from "react";

import { Skeleton } from "@/components/ui/skeleton";

const UserNavLoading = () => {
  return (
    <div
      role="status"
      aria-label="Loading account menu"
      className="inline-flex h-10 w-10 items-center justify-center"
    >
      <Skeleton className="h-8 w-8 rounded-sm bg-[var(--depot-on-green)]/20" />
    </div>
  );
};

export default UserNavLoading;
