import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="w-full bg-background">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <Skeleton className="h-6 w-24" />
          </div>

          <div className="hidden items-center gap-1 md:flex">
            {[1, 2, 3, 4, 5].map((item) => (
              <Skeleton key={item} className="h-9 w-16 rounded-md" />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Skeleton className="size-10 rounded-md" />
            <Skeleton className="hidden h-8 w-24 rounded-md md:block" />
            <Skeleton className="size-10 rounded-md md:hidden" />
          </div>
        </div>
      </header>

      <main className="w-full">
        <section className="border-b border-border bg-background">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
            <div className="flex flex-col gap-3">
              <Skeleton className="h-14 w-full max-w-xl rounded-md" />
              <Skeleton className="h-14 w-full max-w-md rounded-md" />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-full max-w-2xl rounded-md" />
              <Skeleton className="h-5 w-full max-w-lg rounded-md" />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Skeleton className="h-11 w-full rounded-md sm:w-44" />
              <Skeleton className="h-11 w-full rounded-md sm:w-40" />
            </div>
            <Skeleton className="h-4 w-full max-w-sm rounded-md" />
          </div>
        </section>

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
      </main>
    </div>
  );
}
