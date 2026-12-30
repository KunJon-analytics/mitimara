import { Skeleton } from "@/components/ui/skeleton";

const StatsSkeleton = () => {
  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="min-h-[360px] w-full rounded-xl lg:col-span-5" />
          <div className="flex flex-col gap-4 lg:col-span-4">
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
          <div className="flex flex-col gap-4 lg:col-span-3">
            <Skeleton className="h-56 w-full flex-1 rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </section>
  );
};

export default StatsSkeleton;
