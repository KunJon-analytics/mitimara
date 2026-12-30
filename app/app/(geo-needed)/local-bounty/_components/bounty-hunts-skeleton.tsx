import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function BountyHuntsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Local Bounties"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: 6 }, (_, index) => (
        <Card key={index} className="flex h-full flex-col">
          <CardContent className="flex flex-col flex-1 p-4 gap-3">
            <div className="flex items-start justify-between gap-2">
              <Skeleton className="h-6 w-3/4 rounded-md" />
              <Skeleton className="h-6 w-16 rounded-md" />
            </div>
            <Skeleton className="h-4 w-36 rounded-md" />
            <div className="flex flex-col pt-2 gap-1.5">
              <Skeleton className="h-4 w-28 rounded-md" />
              <Skeleton className="h-3 w-44 rounded-md" />
            </div>
          </CardContent>
          <CardFooter className="flex items-center justify-between gap-2 border-t border-border p-4 pt-3">
            <Skeleton className="h-7 w-20 rounded-md" />
            <Skeleton className="h-4 w-16 rounded-md" />
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}
