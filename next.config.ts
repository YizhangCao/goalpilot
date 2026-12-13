import type { NextConfig } from "next";
import { securityHeaderRules } from "./src/lib/security/headers";

const nextConfig: NextConfig = {
  /* config options here */
  async headers() {
    return securityHeaderRules({ isDev: process.env.NODE_ENV === "development" });
  },
  cacheComponents: true,
  experimental: {
    serverActions: {
      // The .ics upload (#28) accepts files up to 1 MB (MAX_ICS_BYTES), and
      // the multipart framing adds a little more; the default limit is
      // exactly 1 MB. The form refuses a larger file before sending it.
      bodySizeLimit: 1024 * 1024 + 64 * 1024,
    },
  },
  partialPrefetching: true,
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
