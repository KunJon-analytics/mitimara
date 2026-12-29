import Script from "next/script";

import { MarketingLayout } from "@/components/marketing/layout/marketing-layout";
import ContentContainer from "@/components/content/content-container";
import { env } from "@/env.mjs";

export default function MdxLayout({ children }: { children: React.ReactNode }) {
  // Create any shared layout or styles here
  return (
    <>
      <Script
        async
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${env.NEXT_PUBLIC_GOOGLE_ADSENSE_CLIENT_ID}`}
        crossOrigin="anonymous"
        strategy="lazyOnload"
      />
      <MarketingLayout>
        <ContentContainer>{children}</ContentContainer>
      </MarketingLayout>
    </>
  );
}
