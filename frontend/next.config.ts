import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL || "";

// The browser may only talk to this site, our API and our Supabase project.
const connect = ["'self'", api, supabase, supabase && supabase.replace(/^https:/, "wss:"), isDev ? "ws://localhost:*" : ""]
  .filter(Boolean)
  .join(" ");

const csp = [
  "default-src 'self'",
  // Next.js App Router inlines its bootstrap scripts; eval only in dev (React Refresh)
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src ${connect}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  isDev ? "" : "upgrade-insecure-requests",
]
  .filter(Boolean)
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

// One canonical address. Sessions are stored per origin, so a login made on one Vercel URL
// (deployment / branch alias) is invisible on another: send every other host to this one.
const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
const siteHost = siteUrl ? new URL(siteUrl).host : "";

const nextConfig: NextConfig = {
  output: "standalone", // small self-contained server for the Docker image (Vercel ignores it)
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    if (!siteHost) return [];
    return [
      {
        source: "/:path*",
        missing: [{ type: "host", value: siteHost.replace(/\./g, "\\.") }],
        destination: `${siteUrl}/:path*`,
        permanent: false,
      },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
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
