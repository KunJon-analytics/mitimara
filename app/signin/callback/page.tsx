import type { Metadata } from "next";

import { MarketingLayout } from "@/components/marketing/layout/marketing-layout";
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
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <PiSignInCallback />
      </div>
    </MarketingLayout>
  );
}
