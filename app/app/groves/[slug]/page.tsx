import { env } from "@/env.mjs";
import { isStagingRuntime } from "@/lib/seo/environment";
import { SponsorGroveDashboard } from "./_components/sponsor-grove-dashboard";

type GroveDashboardPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function GroveDashboardPage({
  params,
}: GroveDashboardPageProps) {
  const { slug } = await params;
  const baseUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  const isStaging = isStagingRuntime();
  return (
    <SponsorGroveDashboard
      slug={slug}
      baseUrl={baseUrl}
      isStaging={isStaging}
    />
  );
}
