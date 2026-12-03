import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import Stripe from "stripe";
import { stripeWebhook } from "../db/schema";
import { ensureWebhookEndpoint } from "../lib/webhook-endpoint";

// Run by migrate_command after migrations, so every deploy points this environment's
// Stripe webhook at its current URL before traffic moves. Nobody sets a webhook secret.

const environment = process.env.FLOO_ENV;
const key = process.env.STRIPE_SECRET_KEY;
if (environment === "preview") {
  // Previews share dev's Stripe account, which allows only a few webhook endpoints.
  console.log("Stripe webhook: previews receive no Stripe events; skipped.");
} else if (!key) {
  // Deploys require the key (floo.app.toml); floo dev withholds secrets from your machine.
  console.log("Stripe webhook: STRIPE_SECRET_KEY is not set here; skipped.");
} else {
  const appUrl = process.env.FLOO_APP_URL;
  const databaseUrl = process.env.DATABASE_URL;
  if (!appUrl || !databaseUrl) throw new Error("Missing FLOO_APP_URL or DATABASE_URL; floo sets both on deploy.");
  const url = `${appUrl.replace(/\/$/, "")}/webhooks/stripe`;
  const client = postgres(databaseUrl, { max: 1 });
  try {
    const db = drizzle(client);
    const [stored] = await db.select().from(stripeWebhook).limit(1);
    const endpoint = await ensureWebhookEndpoint(new Stripe(key), url, stored);
    if (endpoint.endpointId === stored?.endpointId) {
      console.log(`Stripe webhook: ${endpoint.endpointId} sends to ${url}.`);
    } else {
      await db.transaction(async (tx) => {
        await tx.delete(stripeWebhook);
        await tx.insert(stripeWebhook).values(endpoint);
      });
      console.log(`Stripe webhook: created ${endpoint.endpointId} for ${url}.`);
    }
  } finally {
    await client.end();
  }
}

export {};
