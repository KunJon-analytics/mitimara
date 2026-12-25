import ProfileStats from "./_components/profile-stats";
import QuickLinks from "./_components/quick-links";

export default function Dashboard() {
  return (
    <div className="space-y-6 sm:space-y-8">
      <ProfileStats />
      <QuickLinks />
    </div>
  );
}
