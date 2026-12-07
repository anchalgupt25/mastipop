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
      // mastipop.com/pros was the pros' waitlist. Sign-up is live at /pro now, and /pros links already went
      // out to pros, so they land in the sign-up. Not permanent, so browsers don't hold on to it forever.
      { source: "/pros", destination: "/pro", permanent: false },
      { source: "/pros/:path*", destination: "/pro", permanent: false },
      // The workshops page lives at /workshops; people may type it without the "s".
      { source: "/workshop", destination: "/workshops", permanent: false },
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
