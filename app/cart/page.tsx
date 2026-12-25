import Link from "next/link";
import { currentCustomer } from "@/lib/customer";
import { CancelCheckoutForm, CartLineForm, CheckoutForm } from "@/app/forms";
import { currentCartId } from "@/lib/cart";
import { cartLines, openCheckout } from "@/lib/orders";
import { COLLECT_TAX, FREE_SHIPPING_FROM_CENTS, SHIPPING_RATES, formatMoney } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Cart() {
  const cartId = await currentCartId();
  if (cartId) {
    const open = await openCheckout(cartId, (await currentCustomer())?.id ?? null);
    if (open?.session) return <CancelCheckoutForm orderId={open.id} />;
  }
  const lines = cartId ? await cartLines(cartId) : [];
  if (lines.length === 0) {
    return <p className="text-muted">Your cart is empty. <Link href="/" className="text-accent hover:underline">Keep shopping</Link>.</p>;
  }
  const total = lines.reduce((sum, line) => sum + line.product.priceCents * line.quantity, 0);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Cart</h1>
      <table>
        <thead><tr><th>Product</th><th>Quantity</th><th className="text-right">Price</th></tr></thead>
        <tbody>
          {lines.map(({ product, quantity }) => (
            <tr key={product.id}>
              <td><Link href={`/products/${product.slug}`} className="hover:text-accent">{product.name}</Link></td>
              <td><CartLineForm productId={product.id} quantity={quantity} stock={product.stock} /></td>
              <td className="text-right">{formatMoney(product.priceCents * quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-start sm:justify-between">
        <p className="text-sm text-muted">
          Shipping from {formatMoney(SHIPPING_RATES[0].cents)}, free over {formatMoney(FREE_SHIPPING_FROM_CENTS)}{COLLECT_TAX && ", plus tax"}. You choose the method and pay on the next page, by Stripe.
        </p>
        <div className="flex flex-col items-end gap-3 whitespace-nowrap">
          <p className="text-lg font-medium">Subtotal {formatMoney(total)}</p>
          <CheckoutForm />
        </div>
      </div>
    </div>
  );
}
