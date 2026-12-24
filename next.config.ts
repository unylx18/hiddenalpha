import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://checkout.xendit.co https://*.supabase.co" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://checkout.xendit.co\")" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/downloads/:file*.apk", headers: [
        { key: "Content-Type", value: "application/vnd.android.package-archive" },
        { key: "Content-Disposition", value: 'attachment; filename="HiddenAlpha.apk"' },
      ] },
    ];
  },
  // V2 is now the whole app: keep old bookmarks working.
  async redirects() {
    return [
      { source: "/v2", destination: "/terminal", permanent: true },
      { source: "/v2/:path*", destination: "/:path*", permanent: true },
      { source: "/auth", destination: "/login", permanent: true },
      { source: "/markets", destination: "/radar", permanent: true },
      { source: "/scanner", destination: "/radar", permanent: true },
      { source: "/watchlist", destination: "/terminal", permanent: true },
      { source: "/alerts", destination: "/signals", permanent: true },
      { source: "/performance", destination: "/journal", permanent: true },
      { source: "/tools", destination: "/risk", permanent: true },
    ];
  },
};

export default nextConfig;
