"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function NotFound() {
  const router = useRouter();

  return (
    <main className="flex min-h-screen w-full flex-col bg-background px-4 py-10 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-xl flex-1 items-center justify-center">
        <Card className="flex w-full flex-col gap-5 p-6 text-center sm:p-10">
          <div className="flex flex-col gap-2">
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Page not found
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Error 404. The page you are looking for doesn&apos;t exist.
            </p>
          </div>
          <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              variant="outline"
              size="lg"
              onClick={() => void router.back()}
            >
              Go back
            </Button>
            <Button size="lg" asChild>
              <Link href="/">Back to home</Link>
            </Button>
          </div>
        </Card>
      </div>
    </main>
  );
}
