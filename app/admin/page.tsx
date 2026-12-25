import type { Metadata } from "next";
import type Stripe from "stripe";
import { ProductImage } from "@/app/product-image";
import { requireOwner } from "@/lib/owner";
import { listOrders, listProducts } from "@/lib/orders";
import { formatMoney } from "@/lib/store";
import { AddProductForm, EditProductForm, PhotoForm, ShipOrderForm } from "./forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Owner", robots: { index: false } };

type Shipping = Stripe.Checkout.Session.CollectedInformation.ShippingDetails;

function Address({ shipping }: { shipping: Shipping | null }) {
  if (!shipping) return null;
  const { line1, line2, city, state, postal_code: postalCode, country } = shipping.address;
  return (
    <address className="text-sm not-italic text-muted">
      {[shipping.name, line1, line2, [city, state, postalCode].filter(Boolean).join(" "), country].filter(Boolean).map((line) => <div key={line}>{line}</div>)}
    </address>
  );
}

/** The store's back office for its owners: orders to ship and the catalog. Behind floo sign-in (floo.app.toml). */
export default async function Owner() {
  const owner = await requireOwner();
  const [toShip, review, catalog] = await Promise.all([listOrders("paid"), listOrders("payment_review"), listProducts({ includeInactive: true })]);
  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Owner</h1>
        <p className="text-sm text-muted">Signed in as {owner.email}.</p>
      </div>

      {review.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Payments to review</h2>
          <p>These payments arrived without a live hold. Check stock and the payment before arranging a replacement or refund.</p>
          {review.map(order => (
            <article key={order.id} className="rounded-md border bg-panel p-4">
              <p>{order.email} · {formatMoney(order.totalCents, order.currency)} · {order.checkoutSessionId}</p>
              <p>{order.items.map(item => item.quantity + " × " + item.name).join(", ")}</p>
            </article>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Orders to ship</h2>
        {toShip.length === 0 && <p className="text-sm text-muted">Nothing to ship. Paid orders appear here.</p>}
        {toShip.map((order) => (
          <article key={order.id} className="flex flex-col gap-3 rounded-md border bg-panel p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">{order.email ?? "Guest"}</span>
              <span className="text-sm text-muted">
                {order.paidAt?.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC · {order.shippingMethod ?? "No"} shipping · {formatMoney(order.totalCents, order.currency)}
              </span>
            </div>
            <ul className="text-sm">
              {order.items.map((item) => <li key={item.productId}>{item.quantity} × {item.name}</li>)}
            </ul>
            <Address shipping={order.shipping as Shipping | null} />
            <ShipOrderForm orderId={order.id} />
          </article>
        ))}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Products</h2>
        {catalog.map((product) => (
          <article key={product.id} className="grid gap-4 rounded-md border bg-panel p-4 sm:grid-cols-[8rem_1fr]">
            <div className="flex flex-col gap-2">
              <ProductImage product={product} width={256} />
              <a href={`/products/${product.slug}`} className="text-sm text-accent hover:underline">/products/{product.slug}</a>
            </div>
            <div className="flex flex-col gap-4">
              <EditProductForm product={product} />
              <PhotoForm productId={product.id} />
            </div>
          </article>
        ))}
        <div className="rounded-md border bg-panel p-4">
          <h3 className="mb-3 font-medium">Add a product</h3>
          <AddProductForm />
        </div>
      </section>
    </div>
  );
}
