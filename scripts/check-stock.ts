// Run with scripts/test-stock, which creates a disposable local database.
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import {
  attachCheckoutSession, createCart, createPendingOrder, createProduct, fulfillOrder,
  cartLines, getOrder, getProduct, getProductBySlug, openCheckout, markExpired, markPaid, setCartQuantity,
  updateProduct, type OrderWithItems,
} from "@/lib/orders";

assert.match(process.env.DATABASE_URL ?? "", /^postgres:\/\/postgres:[0-9a-f]{48}@127\.0\.0\.1:\d+\/postgres$/);
const db = getDb();
async function cart(product: string) {
  const id = await createCart();
  await setCartQuantity(id, product, 1);
  return id;
}
function pay(order: OrderWithItems, session = order.id) {
  return markPaid({ orderId: order.id, checkoutSessionId: session, email: null,
    shipping: null, shippingMethod: null, shippingCents: 0, taxCents: 0, totalCents: order.totalCents });
}

try {
  const mug = await createProduct({ slug: "mug", name: "Mug", description: "Sample", priceCents: 500, stock: 1 });
  const cup = await createProduct({ slug: "cup", name: "Cup", description: "Sample", priceCents: 700, stock: 1 });
  const mixed = await cart(cup.id);
  await setCartQuantity(mixed, mug.id, 1);
  const carts = await Promise.all(Array.from({ length: 8 }, () => cart(mug.id)));
  const attempts = await Promise.allSettled(carts.map(id => createPendingOrder(id, null)));
  const wins = attempts.flatMap(r => r.status === "fulfilled" ? [r.value] : []);
  assert.equal(wins.length, 1);
  for (const result of attempts) {
    if (result.status === "rejected") assert.match(result.reason.message, /Only 0/);
  }
  const held = wins[0];
  assert.equal((await getProduct(mug.id))?.stock, 1);
  assert.equal((await getProductBySlug("mug"))?.stock, 0);
  await assert.rejects(createPendingOrder(mixed, null), /Only 0/);
  assert.equal((await getProductBySlug("cup"))?.stock, 1);
  await assert.rejects(updateProduct(mug.id, { stock: 0 }), /active checkout/);
  await attachCheckoutSession(held.id, held.id);
  assert.equal((await cartLines(held.cartId))[0].product.stock, 0);
  assert.equal((await openCheckout(held.cartId, null))?.session, held.id);
  assert.equal(await openCheckout(held.cartId, "other"), undefined);
  assert.equal(await openCheckout(mixed, null), undefined);
  await assert.rejects(createPendingOrder(held.cartId, null), /open checkout/);
  await assert.rejects(setCartQuantity(held.cartId, cup.id, 1), /open checkout/);
  await assert.rejects(setCartQuantity(held.cartId, mug.id, 0), /open checkout/);
  await assert.rejects(attachCheckoutSession(held.id, "replacement"), /already attached/);
  assert.equal(await markExpired(held.id, "wrong"), false);
  assert.equal(await pay(held, "wrong"), false);
  assert.equal((await getOrder(held.id))?.status, "pending");
  assert.equal(await markExpired(held.id, held.id), true);
  assert.equal(await markExpired(held.id, held.id), false);
  await setCartQuantity(held.cartId, cup.id, 1);
  assert.equal((await cartLines(held.cartId)).length, 2);
  assert.equal((await getProductBySlug("mug"))?.stock, 1);
  const abandoned = await createPendingOrder(mixed, null);
  assert.equal(await markExpired(abandoned.id, null), true);
  const late = await createPendingOrder(mixed, null);
  await attachCheckoutSession(late.id, late.id);
  await db.update(orders).set({ holdUntil: sql`now() - interval '1 second'` }).where(eq(orders.id, late.id));
  const winner = await createPendingOrder(mixed, null);
  await attachCheckoutSession(winner.id, winner.id);
  assert.equal(await pay(held), false);
  assert.equal((await cartLines(held.cartId)).length, 2);
  assert.equal(await pay(late), false);
  assert.equal(await pay(late), false);
  for (const exception of [held, late]) {
    assert.equal((await getOrder(exception.id))?.status, "payment_review");
    await assert.rejects(fulfillOrder(exception.id), /only a paid order/);
  }
  assert.equal((await getProduct(mug.id))?.stock, 1);
  const results = await Promise.all([pay(winner), pay(winner)]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await markExpired(winner.id, winner.id), false);
  assert.equal((await getProduct(mug.id))?.stock, 0);
  assert.equal((await getProduct(cup.id))?.stock, 0);
  assert.equal((await fulfillOrder(winner.id))?.status, "fulfilled");
  console.log("Eight carts, one hold. Two exceptions. One fulfillment.");
} finally {
  await db.$client.end();
}
