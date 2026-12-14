import type { NextConfig } from "next";
import { securityHeaderRules } from "./src/lib/security/headers";

const nextConfig: NextConfig = {
  /* config options here */
  async headers() {
    return securityHeaderRules({ isDev: process.env.NODE_ENV === "development" });
  },
  cacheComponents: true,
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
