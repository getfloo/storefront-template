"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ensureCartId, currentCartId } from "@/lib/cart";
import { currentCustomer } from "@/lib/customer";
import { UserError, markExpired, openCheckout, attachCheckoutSession, checkoutLineItems, checkoutShippingOptions, createPendingOrder, setCartQuantity } from "@/lib/orders";
import { COLLECT_TAX, SHIP_TO_COUNTRIES } from "@/lib/store";
import { requiredEnv } from "@/lib/env";
import { getStripe } from "@/lib/stripe";

export type FormState = { error?: string };

function quantityFrom(formData: FormData): number {
  const quantity = Number(formData.get("quantity"));
  return Number.isInteger(quantity) ? quantity : 0;
}

export async function addToCart(_state: FormState, formData: FormData): Promise<FormState> {
  const productId = String(formData.get("productId"));
  try {
    await setCartQuantity(await ensureCartId(), productId, quantityFrom(formData));
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
  // The header's cart count is in the layout, so every page's copy is now stale.
  revalidatePath("/", "layout");
  redirect("/cart");
}

export async function updateCartLine(_state: FormState, formData: FormData): Promise<FormState> {
  const cartId = await currentCartId();
  if (!cartId) return { error: "Your cart is empty." };
  try {
    await setCartQuantity(cartId, String(formData.get("productId")), quantityFrom(formData));
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
  revalidatePath("/", "layout");
  return {};
}

export async function cancelCheckout(_state: FormState, form: FormData): Promise<FormState> {
  const cartId = await currentCartId();
  if (!cartId) return { error: "No active cart." };
  const customer = await currentCustomer();
  const order = await openCheckout(cartId, customer?.id ?? null);
  if (!order?.session || order.id !== form.get("orderId")) return { error: "Refresh your cart." };
  try {
    const closed = await getStripe().checkout.sessions.expire(order.session);
    if (closed.status !== "expired") return { error: "Checkout is still pending." };
  } catch {
    // A completed or unreachable Session may already have taken payment.
    return { error: "Could not confirm cancellation. Check your payment before trying again." };
  }
  await markExpired(order.id, order.session);
  revalidatePath("/cart");
  return {};
}

/** Freezes the cart into a pending order and sends the shopper to Stripe Checkout. */
export async function checkout(): Promise<FormState> {
  const cartId = await currentCartId();
  if (!cartId) return { error: "Your cart is empty." };
  const customer = await currentCustomer();
  let url: string;
  try {
    const order = await createPendingOrder(cartId, customer);
    try {
      if (!order.holdUntil) throw new Error("Checkout missing stock hold");
      const appUrl = requiredEnv("FLOO_APP_URL");
      const session = await getStripe().checkout.sessions.create({
        mode: "payment",
        expires_at: order.holdUntil.getTime() / 1000,
        // The webhook finds the order by this id (lib/webhook.ts).
        client_reference_id: order.id,
        customer_email: customer?.email,
        line_items: checkoutLineItems(order),
        shipping_address_collection: { allowed_countries: [...SHIP_TO_COUNTRIES] },
        shipping_options: checkoutShippingOptions(order),
        automatic_tax: { enabled: COLLECT_TAX },
        success_url: `${appUrl}/thanks`,
        cancel_url: `${appUrl}/cart`,
      }, { idempotencyKey: order.id });
      if (!session.url) throw new Error("Stripe returned a Checkout Session without a URL.");
      await attachCheckoutSession(order.id, session.id);
      url = session.url;
    } catch (error) {
      // No redirect was issued. Never release a Session that was already attached.
      await markExpired(order.id, null);
      throw error;
    }
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
  redirect(url);
}
