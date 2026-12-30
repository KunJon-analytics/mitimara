import React from "react";

import { Skeleton } from "@/components/ui/skeleton";

const UserNavLoading = () => {
  return (
    <div
      role="status"
      aria-label="Loading account menu"
      className="inline-flex size-10 items-center justify-center"
    >
      <Skeleton className="size-8 rounded-full bg-muted-foreground/20" />
    </div>
  );
};

export default UserNavLoading;
