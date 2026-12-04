import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // AGENTS.md is the agent guide for this repo; stop next dev from appending its own block.
  agentRules: false,
  // The owner page uploads product photos through a server action: up to 5 MB
  // (MAX_IMAGE_BYTES in lib/orders.ts) plus the form around it.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
