import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // V2 is now the whole app: keep old bookmarks working.
  async redirects() {
    return [
      { source: "/v2", destination: "/terminal", permanent: true },
      { source: "/v2/:path*", destination: "/:path*", permanent: true },
      { source: "/auth", destination: "/login", permanent: true },
      { source: "/markets", destination: "/terminal", permanent: true },
      { source: "/watchlist", destination: "/terminal", permanent: true },
      { source: "/alerts", destination: "/signals", permanent: true },
      { source: "/performance", destination: "/journal", permanent: true },
      { source: "/tools", destination: "/risk", permanent: true },
      { source: "/signals/:id", destination: "/signals", permanent: true },
    ];
  },
};

export default nextConfig;
