import Stripe from "stripe";

// No "server-only": scripts/stripe-webhook.ts runs this outside Next on each deploy.

/** The events lib/webhook.ts acts on; the endpoint subscribes to exactly these. */
export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
] as const;

export type StoredEndpoint = { endpointId: string; secret: string };

/**
 * Makes sure one Stripe webhook endpoint sends WEBHOOK_EVENTS to `url`, and returns the
 * endpoint to remember. Keeps `stored` when it still exists, correcting its URL and events
 * and re-enabling it if Stripe disabled it. Replaces it when it is gone, or when it sends
 * another API version than this `stripe` package reads: Stripe cannot change that in place.
 */
export async function ensureWebhookEndpoint(stripe: Stripe, url: string, stored: StoredEndpoint | undefined): Promise<StoredEndpoint> {
  const existing = stored && await retrieveOrNull(stripe, stored.endpointId);
  if (stored && existing && existing.api_version === Stripe.API_VERSION) {
    const drifted = existing.url !== url || existing.status !== "enabled"
      || [...existing.enabled_events].sort().join() !== [...WEBHOOK_EVENTS].sort().join();
    if (drifted) await stripe.webhookEndpoints.update(existing.id, { url, enabled_events: [...WEBHOOK_EVENTS], disabled: false });
    return stored;
  }
  if (existing) await stripe.webhookEndpoints.del(existing.id);
  const created = await stripe.webhookEndpoints.create({
    url,
    enabled_events: [...WEBHOOK_EVENTS],
    api_version: Stripe.API_VERSION,
    description: "Storefront orders. Managed by the store's deploys: edit lib/webhook-endpoint.ts, not this endpoint.",
  });
  if (!created.secret) throw new Error(`Stripe created webhook endpoint ${created.id} without a signing secret.`);
  return { endpointId: created.id, secret: created.secret };
}

async function retrieveOrNull(stripe: Stripe, id: string): Promise<Stripe.WebhookEndpoint | null> {
  try {
    return await stripe.webhookEndpoints.retrieve(id);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError && error.code === "resource_missing") return null;
    throw error;
  }
}
