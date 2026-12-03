import Image from "next/image";
import type { Product } from "@/lib/orders";

const frame = "aspect-[4/3] w-full rounded-md border bg-surface object-cover";

/** A product's picture, or an empty frame of the same size until it has one. */
export function ProductImage({ product, width, priority = false }: { product: Product; width: number; priority?: boolean }) {
  if (!product.image) return <div className={frame} role="img" aria-label={`${product.name}, no photo yet`} />;
  // unoptimized: the files are already sized for the shop, and /images/ serves them with a year-long cache.
  return <Image src={product.image} alt={product.name} unoptimized priority={priority} width={width} height={(width * 3) / 4} className={frame} />;
}
