import { Trophy } from "lucide-react";

import { EmptyState } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getReferralLeaderboard } from "@/lib/queries";
import { truncateText } from "@/lib/utils";

export default async function ReferralLeaderboard() {
  const leaderboardData = await getReferralLeaderboard();

  return (
    <Card>
      <CardHeader className="space-y-1.5">
        <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
          Referral Leaderboard
        </CardTitle>
        <CardDescription>
          Top community referrers ranked by friends who have a confirmed
          open-world tree.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {leaderboardData.length === 0 ? (
          <EmptyState
            icon={<Trophy />}
            title="No Referrals Yet"
            description="No Users have referrals yet. Share your invite link to become the first referrer on the leaderboard."
          />
        ) : (
          <div className="overflow-x-auto rounded-sm border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[100px]">Position</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead className="text-right">
                    Verified Referrals
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leaderboardData.map((user, index) => (
                  <TableRow key={`${user.username}-${index}`}>
                    <TableCell className="font-medium tabular-nums">
                      {index + 1}
                    </TableCell>
                    <TableCell title={user.username}>
                      {truncateText(user.username, 15)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {user.noOfReferrals}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
