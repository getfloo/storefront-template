import type { MetadataRoute } from "next";
import { requiredEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// Search engines index the shop; carts, accounts and the agent API are nobody's search result.
export default function robots(): MetadataRoute.Robots {
  const base = requiredEnv("FLOO_APP_URL");
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/cart", "/account", "/orders", "/thanks", "/webhooks/"] },
    sitemap: `${base}/sitemap.xml`,
  };
}
