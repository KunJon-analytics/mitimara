import { Suspense } from "react";

import { FAQs } from "@/components/marketing/home/faqs";
import { Hero } from "@/components/marketing/home/hero";
import {
  AccountabilitySkeleton,
  HomeAccountability,
} from "@/components/marketing/home/home-accountability";
import HowItWorks from "@/components/marketing/home/how-it-works";
import { Stats } from "@/components/marketing/home/stats";
import StatsSkeleton from "@/components/marketing/home/stats-skeleton";

export const revalidate = 18000;

export default async function Home() {
  return (
    <div className="flex w-full flex-col">
      <Hero />
      <Suspense fallback={<StatsSkeleton />}>
        <Stats />
      </Suspense>
      <HowItWorks />
      <Suspense fallback={<AccountabilitySkeleton />}>
        <HomeAccountability />
      </Suspense>
      <FAQs />
    </div>
  );
}
