import "server-only";
import Stripe from "stripe";
import { getDb } from "@/db";
import { stripeWebhook } from "@/db/schema";
import { requiredEnv } from "@/lib/env";

const stripeGlobal = globalThis as typeof globalThis & { flooStripe?: Stripe };

// Created on first use, not at import: next build loads every route module without
// runtime secrets, and a client created at import throws there for a missing key.
export function getStripe(): Stripe {
  return stripeGlobal.flooStripe ??= new Stripe(requiredEnv("STRIPE_SECRET_KEY"));
}

/** The signing secret of the webhook endpoint the last deploy set up (scripts/stripe-webhook.ts). */
export async function webhookSecret(): Promise<string> {
  const [endpoint] = await getDb().select().from(stripeWebhook).limit(1);
  if (!endpoint) throw new Error("No Stripe webhook is set up for this environment. Set STRIPE_SECRET_KEY and redeploy.");
  return endpoint.secret;
}
