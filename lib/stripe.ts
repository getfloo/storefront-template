import "server-only";
import Stripe from "stripe";
import { requiredEnv } from "@/lib/env";

const stripeGlobal = globalThis as typeof globalThis & { flooStripe?: Stripe };

// Created on first use, not at import: next build loads every route module without
// runtime secrets, and a client created at import throws there for a missing key.
export function getStripe(): Stripe {
  return stripeGlobal.flooStripe ??= new Stripe(requiredEnv("STRIPE_SECRET_KEY"));
}
