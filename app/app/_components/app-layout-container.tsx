import AppSidebar from "./app-sidebar";
import DashboardFooter from "./dashboard-footer";
import DashboardHeader from "./dashboard-header";

const AppLayoutContainer = ({ children }: { children: React.ReactNode }) => {
  return (
    <div className="depot-operate flex min-h-screen flex-col bg-background text-foreground">
      <DashboardHeader />
      <div className="flex flex-1">
        <AppSidebar />
        <main className="min-w-0 flex-1 px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8 lg:pb-10">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>
      <DashboardFooter />
    </div>
  );
};

export default AppLayoutContainer;
