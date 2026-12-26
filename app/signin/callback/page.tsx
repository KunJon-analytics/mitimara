import type { Metadata } from "next";

import { MarketingLayout } from "@/components/marketing/layout/marketing-layout";
import { DepotCourse } from "@/components/marketing/depot-primitives";
import { PiSignInCallback } from "./_components/pi-signin-callback";

export const metadata: Metadata = {
  title: "Completing Pi Sign-In",
  robots: {
    index: false,
    follow: false,
  },
};

export default function PiSignInCallbackPage() {
  return (
    <MarketingLayout>
      <DepotCourse tone="green" seamTop={false} className="py-16 sm:py-24">
        <PiSignInCallback />
      </DepotCourse>
    </MarketingLayout>
  );
}
