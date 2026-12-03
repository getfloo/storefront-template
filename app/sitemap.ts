import type { MetadataRoute } from "next";
import { requiredEnv } from "@/lib/env";
import { listProducts } from "@/lib/orders";

// Built per request: products change through the API without a deploy.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = requiredEnv("FLOO_APP_URL");
  const products = await listProducts();
  return [
    { url: base, changeFrequency: "daily" },
    ...products.map((product) => ({ url: `${base}/products/${product.slug}`, lastModified: product.updatedAt })),
  ];
}
