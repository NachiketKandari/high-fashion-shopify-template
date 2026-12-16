import { withBotId } from "botid/next/config";
import { withEve } from "eve/next";
import type { NextConfig } from "next";

import { shopConfig } from "./lib/config";
import { withShopConfig } from "./lib/config/server";

const tunnelOrigins = [
  "*.ngrok-free.app",
  "*.ngrok-free.dev",
  "*.trycloudflare.com",
  "192.168.1.33",
  "192.168.*.*",
  "172.20.*.*",
];
const isProduction = process.env.NODE_ENV === "production";

// Script/style sources stay unrestricted here: the App Router shell, Shopify scripts, and
// consented analytics tags need them. The directives below block framing, plugins, and
// off-site form posts without breaking that shell.
const contentSecurityPolicy = [
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  ...(isProduction ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=()" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
    : []),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  allowedDevOrigins: tunnelOrigins,
  cacheComponents: true,
  headers: async () => [{ headers: securityHeaders, source: "/:path*" }],
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
    ...(isProduction ? {} : { serverActions: { allowedOrigins: tunnelOrigins } }),
  },
  images: {
    deviceSizes: [640, 828, 1080, 1320, 1600, 1920],
    imageSizes: [96, 128, 200, 256, 355, 400, 512],
    minimumCacheTTL: 31536000,
    qualities: [75, 90],
    remotePatterns: [
      {
        hostname: "cdn.shopify.com",
        protocol: "https",
      },
    ],
    unoptimized: !isProduction || !!process.env.V0_CALLBACK_URL,
  },
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    // Hydrogen's development entry and @shopify/hydrogen/customer-account load different cart-sync symbols; pin the core entry so dev matches production.
    resolveAlias: {
      "@shopify/hydrogen": "./node_modules/@shopify/hydrogen/dist/core/index.mjs",
    },
    rules: {
      "*.css": {
        as: "*.css",
        loaders: ["@tailwindcss/turbopack"],
      },
    },
  },
};

export default withShopConfig(nextConfig, [
  shopConfig.botid.isEnabled && withBotId,
  shopConfig.agent.isEnabled && withEve,
]);
