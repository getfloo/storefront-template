import "server-only";
import type Stripe from "stripe";
import { markExpired, markPaid } from "@/lib/orders";
import { getStripe } from "@/lib/stripe";

// What each Stripe event means for an order. The endpoint subscribes to WEBHOOK_EVENTS
// in lib/webhook-endpoint.ts; add an event there when you handle it here. The order id travels as the Checkout
// Session's client_reference_id, set in app/actions.ts.
//
// checkout.session.completed means the shopper finished Checkout, not that the money
// arrived: with a delayed method such as a bank debit the session completes unpaid,
// then async_payment_succeeded or async_payment_failed follows.
export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      if (!session.client_reference_id || session.payment_status === "unpaid") return;
      if (session.amount_total === null) throw new Error(`Checkout Session ${session.id} is paid but has no amount_total.`);
      await markPaid({
        orderId: session.client_reference_id,
        checkoutSessionId: session.id,
        email: session.customer_details?.email ?? null,
        shipping: session.collected_information?.shipping_details ?? null,
        shippingMethod: await shippingMethodName(session),
        shippingCents: session.total_details?.amount_shipping ?? null,
        taxCents: session.total_details?.amount_tax ?? 0,
        totalCents: session.amount_total,
      });
      return;
    }
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const session = event.data.object;
      if (session.client_reference_id) await markExpired(session.client_reference_id, session.id);
      return;
    }
    default:
      // Subscribe the endpoint to the four events above only; anything else is acknowledged.
      return;
  }
}

// The event names the chosen rate only by id; its display name ("Express") is what
// the fulfillment agent ships by.
async function shippingMethodName(session: Stripe.Checkout.Session): Promise<string | null> {
  const rate = session.shipping_cost?.shipping_rate;
  if (!rate) return null;
  return typeof rate === "string" ? (await getStripe().shippingRates.retrieve(rate)).display_name : rate.display_name;
}
