// Store-wide settings. Change these to make the store yours.

export const STORE_NAME = "Corner Goods";

/** What search results and link previews say about the store. */
export const STORE_DESCRIPTION = "Small goods, shipped to the US and Canada.";

/** Every price and order is in this currency; Stripe charges in it. */
export const CURRENCY = "usd";

/** Countries Stripe Checkout lets the shopper ship to (ISO 3166-1 alpha-2). */
export const SHIP_TO_COUNTRIES = ["US", "CA"] as const;

/** The shipping choices Checkout offers, cheapest first. Delivery estimates are business days. */
export const SHIPPING_RATES = [
  { name: "Standard", cents: 500, days: { min: 5, max: 7 } },
  { name: "Express", cents: 1500, days: { min: 1, max: 2 } },
] as const;

/** Standard shipping is free when the items come to at least this much. */
export const FREE_SHIPPING_FROM_CENTS = 5000;

/**
 * Stripe Tax: Checkout adds sales tax, VAT or GST for the shopper's address. Set up
 * Stripe Tax in the Stripe Dashboard first (business address and where you are
 * registered); with this on and Stripe Tax not set up, Checkout refuses to open.
 */
export const COLLECT_TAX = false;

/**
 * Whether prices already include tax. "exclusive" adds tax on top, as US stores show
 * prices; "inclusive" is usual for VAT and GST.
 */
export const TAX_BEHAVIOR: "exclusive" | "inclusive" = "exclusive";

/** Most of one product a single cart may hold. */
export const MAX_PER_PRODUCT = 10;

export function formatMoney(cents: number, currency = CURRENCY): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}
