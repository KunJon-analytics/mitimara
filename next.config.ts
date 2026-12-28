import type { NextConfig } from "next";
import path from "node:path";
import createMDX from "@next/mdx";
import { withBotId } from "botid/next/config";
// import { withSentryConfig } from "@sentry/nextjs";

// import { env } from "./env.mjs";

const nextConfig: NextConfig = {
  /* config options here */
  // Configure `pageExtensions` to include markdown and MDX files
  pageExtensions: ["js", "jsx", "md", "mdx", "ts", "tsx"],
  // Pin the workspace root so lockfiles in parent directories are ignored
  outputFileTracingRoot: path.resolve(process.cwd()),
  async headers() {
    return [
      {
        source: "/_next/static/media/:file(.*\\.mjs)",
        headers: [
          {
            key: "Content-Type",
            value: "text/javascript; charset=utf-8",
          },
        ],
      },
    ];
  },
  // Optionally, add any other Next.js config below
};

const withMDX = createMDX({
  // Add markdown plugins here, as desired
});

// Merge MDX config with Next.js config
const mdxNextConfig = withMDX(nextConfig);

export default withBotId(mdxNextConfig);

// Make sure adding Sentry options is the last code to run before exporting
// export default withSentryConfig(mdxNextConfig, {
//   org: "mitimara",
//   project: "mitimara",

//   // An auth token is required for uploading source maps.
//   authToken: env.SENTRY_AUTH_TOKEN,

//   silent: true, // Can be used to suppress logs
//   sourcemaps: {
//     disable: true,
//   },

//   // Upload a larger set of source maps for prettier stack traces (increases build time)
//   widenClientFileUpload: false,

//   // Hides source maps from generated client bundles
//   hideSourceMaps: true,

//   // Automatically tree-shake Sentry logger statements to reduce bundle size
//   disableLogger: true,
// });
