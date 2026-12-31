import type { MetadataRoute } from "next";

import { env } from "@/env.mjs";
import { isStagingRuntime } from "@/lib/seo/environment";

export default function robots(): MetadataRoute.Robots {
  if (isStagingRuntime()) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/app/", "/api/", "/validation-key"],
    },
    sitemap: `${env.NEXT_PUBLIC_APP_URL}/sitemap.xml`,
  };
}
