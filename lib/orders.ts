import "server-only";
import { and, asc, desc, eq, getTableColumns, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { type OrderStatus, ORDER_STATUSES, cartItems, carts, orderItems, orders, products } from "@/db/schema";
import { IMAGE_TYPES, type ImageType } from "@/lib/images";
import { CURRENCY, FREE_SHIPPING_FROM_CENTS, MAX_PER_PRODUCT, SHIPPING_RATES, TAX_BEHAVIOR } from "@/lib/store";

// The store's rules live here, shared by pages, server actions, the webhook and the
// /api routes. One schema per input validates the API and generates its OpenAPI
// document, so they cannot drift.

/** A problem the caller can fix. Pages show its message; the API returns it as `error`. */
export class UserError extends Error {}
/** Invalid input; the API answers it with 400. */
export class InvalidInput extends UserError {}
/** The request conflicts with the current state, such as fulfilling an unpaid order; 409. */
export class Conflict extends UserError {}

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new InvalidInput(result.error.issues[0]?.message ?? "Invalid input.");
  return result.data;
}

const text = (label: string, max: number) =>
  z.string({ error: `${label} is required.` }).trim()
    .min(1, { error: `${label} is required.` })
    .max(max, { error: `${label} must be at most ${max} characters.` });
const wholeNumber = (label: string, min: number) =>
  z.number({ error: `${label} must be a whole number.` })
    .int({ error: `${label} must be a whole number.` })
    .min(min, { error: `${label} must be at least ${min}.` })
    .max(10_000_000, { error: `${label} is too large.` });

export const ProductInput = z.object({
  slug: z.string({ error: "Slug is required." }).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    error: "Slug must be lowercase letters, digits and single hyphens, like canvas-tote.",
  }).max(80).meta({ description: "The product's URL: /products/<slug>. Unique." }),
  name: text("Name", 120),
  description: text("Description", 2000),
  priceCents: wholeNumber("Price", 50).meta({ description: `Price in the smallest unit of ${CURRENCY}, for example 2400 for $24.00. Stripe's minimum is 50.` }),
  stock: wholeNumber("Stock", 0).meta({ description: "Physical units on hand, including pending holds." }),
  image: z.string().regex(/^\/[\w./-]+$/, { error: "Image must be a path under public/, like /products/tote.svg." }).optional()
    .meta({ description: "A file in the app's public/ folder, like /products/tote.svg. Omit it and upload a photo with PUT /api/products/{id}/image instead." }),
});

export const ProductPatch = ProductInput.omit({ slug: true }).partial().extend({
  active: z.boolean({ error: "active must be true or false." }).optional()
    .meta({ description: "false takes the product out of the shop; past orders keep it." }),
}).refine((patch) => Object.keys(patch).length > 0, { error: "Send at least one field to change." });

/** Most bytes one product photo may have. The JSON body carries it as base64, a third larger, under the gateway's 10 MB limit. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const ImageUpload = z.object({
  contentType: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]], { error: `contentType must be one of ${Object.keys(IMAGE_TYPES).join(", ")}.` }),
  data: z.base64({ error: "data must be the image file encoded as base64." })
    .refine((data) => Buffer.byteLength(data, "base64") <= MAX_IMAGE_BYTES, { error: `The image must be at most ${MAX_IMAGE_BYTES / 1024 / 1024} MB.` })
    .meta({ description: `The image file, base64-encoded. At most ${MAX_IMAGE_BYTES / 1024 / 1024} MB before encoding.` }),
});

export const ListOrdersQuery = z.object({
  status: z.enum(ORDER_STATUSES, { error: `status must be one of ${ORDER_STATUSES.join(", ")}.` }).optional()
    .meta({ description: "Only orders in this status. Omit for paid and fulfilled orders." }),
});

export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderWithItems = Order & { items: OrderItem[] };
export type CartLine = { product: Product; quantity: number };

// Physical stock stays on the product until settlement. Expiry works even if
// a webhook never arrives. Read holds in a fresh statement after locking stock.
const reserved = sql<number>`coalesce((
  select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
  where i.product_id = "products"."id" and o.status = 'pending'
    and o.hold_until > statement_timestamp()
), 0)`;
const available = { ...getTableColumns(products),
  stock: sql<number>`greatest(${products.stock} - ${reserved}, 0)::int`.as("stock") };

export async function listProducts(options: { includeInactive?: boolean } = {}): Promise<Product[]> {
  return getDb().select(options.includeInactive ? getTableColumns(products) : available).from(products)
    .where(options.includeInactive ? undefined : eq(products.active, true))
    .orderBy(asc(products.name));
}

export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  const [product] = await getDb().select(available).from(products)
    .where(and(eq(products.slug, slug), eq(products.active, true)));
  return product;
}

export async function createProduct(input: z.output<typeof ProductInput>): Promise<Product> {
  const [product] = await getDb().insert(products).values(input).onConflictDoNothing().returning();
  if (!product) throw new Conflict(`A product with slug ${input.slug} already exists.`);
  return product;
}

export async function updateProduct(id: string, patch: z.output<typeof ProductPatch>): Promise<Product | undefined> {
  return getDb().transaction(async tx => {
    if (patch.stock !== undefined) {
      await tx.select({ id: products.id }).from(products).where(eq(products.id, id)).for("update");
      const [held] = await tx.select({ units: reserved.mapWith(Number) }).from(products).where(eq(products.id, id));
      if (held && patch.stock < held.units) throw new Conflict("Stock cannot fall below active checkout holds.");
    }
    const [product] = await tx.update(products).set({ ...patch, updatedAt: new Date() })
      .where(eq(products.id, id)).returning();
    return product;
  });
}

export async function getProduct(id: string): Promise<Product | undefined> {
  const [product] = await getDb().select().from(products).where(eq(products.id, id));
  return product;
}

export async function createCart(): Promise<string> {
  const [cart] = await getDb().insert(carts).values({}).returning({ id: carts.id });
  return cart.id;
}

export async function cartLines(cartId: string): Promise<CartLine[]> {
  const rows = await getDb().select({ product: available, quantity: cartItems.quantity })
    .from(cartItems).innerJoin(products, eq(products.id, cartItems.productId))
    .where(eq(cartItems.cartId, cartId)).orderBy(asc(products.name));
  return rows;
}

type Transaction = Pick<ReturnType<typeof getDb>, "select">;

// A second browser tab can post a cart change while the first tab is paying.
async function lockEditableCart(tx: Transaction, cartId: string) {
  await tx.select({ id: carts.id }).from(carts).where(eq(carts.id, cartId)).for("update");
  const [open] = await tx.select({ id: orders.id }).from(orders)
    .where(and(eq(orders.cartId, cartId), eq(orders.status, "pending"), sql`${orders.holdUntil} > statement_timestamp()`));
  if (open) throw new UserError("This cart has an open checkout. Finish it, cancel it from your cart or wait for the hold to expire.");
}

/** Sets how many of a product the cart holds; 0 removes it. Capped at stock and MAX_PER_PRODUCT. */
export async function setCartQuantity(cartId: string, productId: string, quantity: number): Promise<void> {
  await getDb().transaction(async tx => {
    await lockEditableCart(tx, cartId);
    if (quantity <= 0) {
      await tx.delete(cartItems).where(and(eq(cartItems.cartId, cartId), eq(cartItems.productId, productId)));
      return;
    }
    const [product] = await tx.select(available).from(products).where(and(eq(products.id, productId), eq(products.active, true)));
    if (!product) throw new UserError("That product is no longer for sale.");
    const capped = Math.min(quantity, MAX_PER_PRODUCT, product.stock);
    if (capped === 0) throw new UserError(`${product.name} is out of stock.`);
    await tx.insert(cartItems).values({ cartId, productId, quantity: capped })
      .onConflictDoUpdate({ target: [cartItems.cartId, cartItems.productId], set: { quantity: capped } });
  });
}

/**
 * Freezes the cart into a pending order at today's prices, refusing anything inactive
 * or short on stock. Lock products in a consistent order before checking live holds.
 */
export async function createPendingOrder(cartId: string, customer: { id: string; email: string } | null): Promise<OrderWithItems> {
  return getDb().transaction(async (tx) => {
    await lockEditableCart(tx, cartId);
    const lines = await tx.select({ product: products, quantity: cartItems.quantity })
      .from(cartItems).innerJoin(products, eq(products.id, cartItems.productId))
      .where(eq(cartItems.cartId, cartId)).orderBy(asc(products.id)).for("update", { of: products });
    if (lines.length === 0) throw new UserError("Your cart is empty.");
    const counts = await tx.select({ id: products.id, stock: available.stock }).from(products)
      .where(inArray(products.id, lines.map(line => line.product.id)));
    const remaining = new Map(counts.map(p => [p.id, p.stock]));
    for (const { product, quantity } of lines) {
      if (!product.active) throw new UserError(`${product.name} is no longer for sale. Remove it to check out.`);
      const left = remaining.get(product.id) ?? 0;
      if (left < quantity) {
        throw new UserError(`Only ${left} of ${product.name} left. Lower the quantity to check out.`);
      }
    }
    const [order] = await tx.insert(orders).values({
      cartId,
      holdUntil: sql`date_trunc('second', statement_timestamp()) + interval '1 hour'`,
      customerId: customer?.id ?? null,
      email: customer?.email ?? null,
      totalCents: lines.reduce((sum, line) => sum + line.product.priceCents * line.quantity, 0),
      currency: CURRENCY,
    }).returning();
    const items = await tx.insert(orderItems).values(lines.map(({ product, quantity }) => ({
      orderId: order.id,
      productId: product.id,
      name: product.name,
      unitCents: product.priceCents,
      quantity,
    }))).returning();
    return { ...order, items };
  });
}

// Re-read the shopper identity and cart for every cancellation, including stale forms.
export async function openCheckout(cartId: string, customerId: string | null) {
  const [order] = await getDb().select({ id: orders.id, session: orders.checkoutSessionId }).from(orders)
    .where(and(eq(orders.cartId, cartId), eq(orders.status, "pending"),
      customerId === null ? isNull(orders.customerId) : eq(orders.customerId, customerId),
      sql`${orders.holdUntil} > statement_timestamp()`));
  return order;
}

export async function attachCheckoutSession(orderId: string, checkoutSessionId: string): Promise<void> {
  const [bound] = await getDb().update(orders).set({ checkoutSessionId })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pending"), isNull(orders.checkoutSessionId),
      sql`${orders.holdUntil} > statement_timestamp()`)).returning({ id: orders.id });
  if (!bound) throw new Conflict("Checkout is already attached or expired.");
}

/**
 * Records that Stripe has the money: pending to paid, stock down by what was bought,
 * and the cart emptied in one transaction. Return true only for a new allocation.
 * Record late payments for review without touching inventory or a newer cart.
 */
export async function markPaid(payment: {
  orderId: string;
  checkoutSessionId: string;
  email: string | null;
  shipping: unknown;
  shippingMethod: string | null;
  shippingCents: number | null;
  taxCents: number;
  totalCents: number;
}): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const [pending] = await tx.select().from(orders)
      .where(and(eq(orders.id, payment.orderId), eq(orders.checkoutSessionId, payment.checkoutSessionId),
        inArray(orders.status, ["pending", "expired"]))).for("update");
    if (!pending) return false;
    await tx.select({ id: carts.id }).from(carts).where(eq(carts.id, pending.cartId)).for("update");
    // Serialize against new holds, then check time again after any lock wait.
    const items = await tx.select({ productId: products.id, quantity: orderItems.quantity })
      .from(orderItems).innerJoin(products, eq(products.id, orderItems.productId))
      .where(eq(orderItems.orderId, pending.id)).orderBy(asc(products.id)).for("update", { of: products });
    const [order] = await tx.update(orders).set({
      status: sql`case when ${orders.status} = 'pending' and ${orders.holdUntil} > statement_timestamp()
        then 'paid' else 'payment_review' end`,
      checkoutSessionId: payment.checkoutSessionId,
      email: sql`coalesce(${payment.email}, ${orders.email})`,
      shipping: payment.shipping,
      shippingMethod: payment.shippingMethod,
      shippingCents: payment.shippingCents,
      taxCents: payment.taxCents,
      totalCents: payment.totalCents,
      paidAt: new Date(),
    }).where(and(eq(orders.id, payment.orderId), eq(orders.status, pending.status))).returning();
    if (order.status === "payment_review") return false;
    for (const item of items) {
      await tx.update(products).set({ stock: sql`${products.stock} - ${item.quantity}`, updatedAt: new Date() })
        .where(eq(products.id, item.productId));
    }
    await tx.delete(cartItems).where(eq(cartItems.cartId, order.cartId));
    return true;
  });
}

/** Release a matching pending Session, or an unbound hold if setup failed. */
export async function markExpired(orderId: string, sessionId: string | null): Promise<boolean> {
  const rows = await getDb().update(orders).set({ status: "expired" })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pending"),
      sessionId === null ? isNull(orders.checkoutSessionId) : eq(orders.checkoutSessionId, sessionId))).returning({ id: orders.id });
  return rows.length > 0;
}

async function withItems(rows: Order[]): Promise<OrderWithItems[]> {
  if (rows.length === 0) return [];
  const items = await getDb().select().from(orderItems)
    .where(inArray(orderItems.orderId, rows.map((order) => order.id))).orderBy(asc(orderItems.name));
  return rows.map((order) => ({ ...order, items: items.filter((item) => item.orderId === order.id) }));
}

const PAID_OR_LATER: OrderStatus[] = ["paid", "fulfilled"];

export async function listOrders(status?: OrderStatus, limit = 100): Promise<OrderWithItems[]> {
  const rows = await getDb().select().from(orders)
    .where(status ? eq(orders.status, status) : inArray(orders.status, PAID_OR_LATER))
    .orderBy(desc(orders.createdAt)).limit(limit);
  return withItems(rows);
}

export async function getOrder(id: string): Promise<OrderWithItems | undefined> {
  const [order] = await withItems(await getDb().select().from(orders).where(eq(orders.id, id)));
  return order;
}

/** Include settled payments waiting for manual review in shopper history. */
export async function customerOrders(customerId: string): Promise<OrderWithItems[]> {
  const rows = await getDb().select().from(orders)
    .where(and(eq(orders.customerId, customerId), inArray(orders.status, [...PAID_OR_LATER, "payment_review"])))
    .orderBy(desc(orders.createdAt)).limit(100);
  return withItems(rows);
}

/** Marks a paid order shipped. Refuses one that is not paid; fulfilling twice is a conflict. */
export async function fulfillOrder(id: string): Promise<OrderWithItems | undefined> {
  const [updated] = await getDb().update(orders).set({ status: "fulfilled", fulfilledAt: new Date() })
    .where(and(eq(orders.id, id), eq(orders.status, "paid"))).returning();
  if (updated) return getOrder(id);
  const existing = await getOrder(id);
  if (existing) throw new Conflict(`Order is ${existing.status}; only a paid order can be fulfilled.`);
  return undefined;
}

/** The Stripe Checkout line items for an order, at the prices frozen on it. */
export function checkoutLineItems(order: OrderWithItems) {
  return order.items.map((item) => ({
    quantity: item.quantity,
    price_data: { currency: order.currency, unit_amount: item.unitCents, product_data: { name: item.name }, tax_behavior: TAX_BEHAVIOR },
  }));
}

/** The Stripe Checkout shipping options for an order: SHIPPING_RATES, Standard free from FREE_SHIPPING_FROM_CENTS. */
export function checkoutShippingOptions(order: OrderWithItems) {
  return SHIPPING_RATES.map((rate, index) => ({
    shipping_rate_data: {
      display_name: rate.name,
      type: "fixed_amount" as const,
      fixed_amount: { amount: index === 0 && order.totalCents >= FREE_SHIPPING_FROM_CENTS ? 0 : rate.cents, currency: order.currency },
      delivery_estimate: {
        minimum: { unit: "business_day" as const, value: rate.days.min },
        maximum: { unit: "business_day" as const, value: rate.days.max },
      },
      tax_behavior: TAX_BEHAVIOR,
    },
  }));
}
