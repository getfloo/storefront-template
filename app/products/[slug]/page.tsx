import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AddToCartForm } from "@/app/forms";
import { ProductImage } from "@/app/product-image";
import { getProductBySlug } from "@/lib/orders";
import { formatMoney } from "@/lib/store";

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const product = await getProductBySlug((await params).slug);
  if (!product) return {};
  return {
    title: product.name,
    description: product.description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: { title: product.name, description: product.description, images: product.image ? [product.image] : [] },
  };
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const product = await getProductBySlug((await params).slug);
  if (!product) notFound();
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <ProductImage product={product} width={720} priority />
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{product.name}</h1>
        <p className="text-lg">{formatMoney(product.priceCents)}</p>
        <p className="text-muted">{product.description}</p>
        <AddToCartForm productId={product.id} stock={product.stock} />
      </div>
    </div>
  );
}
