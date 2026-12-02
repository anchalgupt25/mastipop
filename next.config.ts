import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Vendor photo and permit uploads (one file per request, resized on the phone first). Vercel refuses
  // request bodies over 4.5 MB, so this stays under it; config.vendor_onboarding.photo_max_bytes matches.
  // The partner app moved from /vendor to /pro (people read "MastiPop Pros", not "vendors"). Old links and
  // reminder texts already sent keep working.
  async redirects() {
    return [
      { source: "/vendor", destination: "/pro", permanent: true },
      { source: "/vendor/:path*", destination: "/pro/:path*", permanent: true },
    ];
  },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
