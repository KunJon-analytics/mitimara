import Link from "next/link";
import { CheckCircle2, Link2Off } from "lucide-react";

import { PageHeader } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { epochEconomyConfig, epochShareWeights } from "@/config/rules";
import { getReferrer } from "@/lib/queries";
import { LinkCards } from "./_components/link-cards";
import { searchParamsCache } from "./search-params";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function InvitePage(props: {
  searchParams: SearchParams;
}) {
  const searchParams = await props.searchParams;
  const { ref } = searchParamsCache.parse(searchParams);

  const referrer = ref ? await getReferrer(ref) : null;

  if (!referrer) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <PageHeader title="Invitation" />
        <Card>
          <CardHeader className="space-y-2">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-muted text-muted-foreground"
              aria-hidden="true"
            >
              <Link2Off className="h-5 w-5" />
            </div>
            <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
              Invitation Link Unavailable
            </CardTitle>
            <CardDescription>
              This invite link is missing an active referrer. You can still
              explore MitiMara using the links below.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Sign in with Pi Browser to plant trees, check nearby trees, and
              earn points and reward shares.
            </p>
          </CardContent>
        </Card>
        <LinkCards />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <PageHeader title="Invitation" />
      <div
        role="status"
        className="flex items-start gap-3 rounded-sm border border-success/40 bg-success/10 p-4 text-sm"
      >
        <CheckCircle2
          className="mt-0.5 h-5 w-5 shrink-0 text-success"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-foreground">
            You were invited by @{referrer.username}
          </p>
          <p className="leading-relaxed text-muted-foreground">
            Sign in with Pi Browser to plant trees, check nearby trees, and
            earn points and reward shares.
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Referral rewards only count real work: no shares for signing up
            alone. Your friend earns +
            {epochShareWeights.referralActivate} referral shares after your
            first tree is confirmed, and +
            {epochShareWeights.referral90d} more after it passes the 90-day
            check. Shares settle into Pi every{" "}
            {epochEconomyConfig.epochDurationDays} days. Read the{" "}
            <Link
              href="/docs/points-and-rewards"
              className="font-medium text-foreground underline underline-offset-2"
            >
              points and rewards rules
            </Link>
            .
          </p>
        </div>
      </div>
      <LinkCards referral={referrer.username} />
    </div>
  );
}
