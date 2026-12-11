import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // forbidden() and forbidden.tsx: staff without a section's permission get
  // a real 403 permission-denied page in the owner console.
  experimental: { authInterrupts: true },
  // The JEE short-notes PDFs are read from disk by their route handler, so
  // they must ship with it (src/server/study-notes).
  outputFileTracingIncludes: {
    "/api/v1/study-notes/[subject]/[slug]/file": ["./content/study-notes/**/*.pdf"],
  },
  async redirects() {
    // The control centre moved to /owner (the canonical administrative route).
    return [
      { source: "/admin", destination: "/owner", permanent: false },
      { source: "/admin/:path*", destination: "/owner/:path*", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
