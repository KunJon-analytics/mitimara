import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import LinkCardButton from "./link-card-button";

const links = [
  {
    title: "Dashboard",
    description:
      "Track your Ecosystem Points, Trees, and Tree Verifications.",
    href: "/app",
    cta: "Open Dashboard",
  },
  {
    title: "Plant a Tree",
    description:
      "Record a geotagged Tree and earn Ecosystem Points once Tree Verification confirms it is authentic.",
    href: "/app/plant-tree",
    cta: "Plant a Tree",
  },
  {
    title: "Verify a Tree",
    description:
      "Submit Tree Verification for nearby Trees and earn Ecosystem Points.",
    href: "/app/verify-tree",
    cta: "Verify a Tree",
  },
  {
    title: "Start Inviting",
    description:
      "Share your invite link with new Users and track your referrals on the leaderboard.",
    href: "/app/referrals",
    cta: "Start Inviting",
  },
] as const;

export function LinkCards({ referral }: { referral?: string }) {
  return (
    <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
      {links.map((link) => (
        <Card key={link.href} className="flex h-full w-full flex-col">
          <CardHeader className="flex-1 space-y-1.5">
            <CardTitle className="font-display text-lg font-bold uppercase leading-none tracking-[-0.015em]">
              {link.title}
            </CardTitle>
            <CardDescription className="leading-relaxed">
              {link.description}
            </CardDescription>
          </CardHeader>
          <CardFooter className="mt-auto">
            <LinkCardButton
              redirect={link.href}
              referral={referral}
              label={link.cta}
            />
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}
