import { PageHeader } from "@/components/app/operate-primitives";
import NotificationsInbox from "./_components/notifications-inbox";

export default function NotificationsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notifications"
        description="Track tree checks, Tree Verification verdicts, disputes, reward payouts, Local Bounties, and referral rewards in one place."
      />
      <NotificationsInbox />
    </div>
  );
}
