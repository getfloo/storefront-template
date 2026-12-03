import Link from "next/link";
import { listProducts } from "@/lib/orders";
import { ProductImage } from "./product-image";
import { formatMoney } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Shop() {
  const products = await listProducts();
  if (products.length === 0) {
    return (
      <p className="rounded-md border border-dashed p-8 text-center text-muted">
        No products yet. Add them through the API, or load samples as in the README&apos;s &ldquo;Connect Stripe&rdquo; steps.
      </p>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((product) => (
        <li key={product.id}>
          <Link href={`/products/${product.slug}`} className="group block">
            <ProductImage product={product} width={480} />
            <div className="mt-3 flex items-baseline justify-between gap-4">
              <span className="font-medium group-hover:text-accent">{product.name}</span>
              <span className="text-muted">{formatMoney(product.priceCents)}</span>
            </div>
            {product.stock === 0 && <span className="text-sm text-muted">Out of stock</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
