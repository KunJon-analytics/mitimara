import ProfileStats from "./_components/profile-stats";
import QuickLinks from "./_components/quick-links";

export default function Dashboard() {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <ProfileStats />
      <QuickLinks />
    </div>
  );
}
