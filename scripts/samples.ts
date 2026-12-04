import { count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { products } from "../db/schema";
import { SAMPLES } from "../lib/samples";

// Run by migrate_command, so a new store has something to buy and test with. Only
// outside prod, and only while the catalog is empty: products are never deleted (an
// owner takes one out of the shop with active = false), so the samples arrive once.

if (process.env.FLOO_ENV === "prod") {
  console.log("Sample products: prod starts empty; skipped.");
} else {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("Missing DATABASE_URL; floo sets it on deploy.");
  const client = postgres(databaseUrl, { max: 1 });
  try {
    const db = drizzle(client);
    const [{ total }] = await db.select({ total: count() }).from(products);
    if (total > 0) {
      console.log("Sample products: the store has products; skipped.");
    } else {
      await db.insert(products).values(SAMPLES).onConflictDoNothing();
      console.log(`Sample products: added ${SAMPLES.length}.`);
    }
  } finally {
    await client.end();
  }
}
