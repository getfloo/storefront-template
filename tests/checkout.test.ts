import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ getDb: () => { throw new Error("tests never open a database"); } }));

import { checkoutLineItems, checkoutShippingOptions, type OrderWithItems } from "../lib/orders";
import { FREE_SHIPPING_FROM_CENTS, SHIPPING_RATES, TAX_BEHAVIOR } from "../lib/store";

const order = (totalCents: number): OrderWithItems => ({
  id: "8d2f0c9e-1b3a-4c5d-9e7f-6a5b4c3d2e1f", status: "pending", cartId: "5d1c8f7a-3b2e-4c6d-9a8b-7e6f5d4c3b2a",
  holdUntil: null, checkoutSessionId: null, customerId: null, email: null, totalCents, currency: "usd", shipping: null,
  shippingMethod: null, shippingCents: null, taxCents: null, createdAt: new Date(), paidAt: null, fulfilledAt: null,
  items: [{ orderId: "8d2f0c9e-1b3a-4c5d-9e7f-6a5b4c3d2e1f", productId: "0b8f3c2e-6a1d-4f5b-9c7e-2d4a6b8c0e1f", name: "Canvas tote", unitCents: totalCents, quantity: 1 }],
});

const amounts = (totalCents: number) =>
  checkoutShippingOptions(order(totalCents)).map((option) => [option.shipping_rate_data.display_name, option.shipping_rate_data.fixed_amount.amount]);

describe("checkout shipping", () => {
  it("offers every rate at its price below the free-shipping line", () => {
    expect(amounts(FREE_SHIPPING_FROM_CENTS - 1)).toEqual(SHIPPING_RATES.map((rate) => [rate.name, rate.cents]));
  });

  it("makes only the first rate free from the free-shipping line up", () => {
    const [first, ...rest] = SHIPPING_RATES;
    expect(amounts(FREE_SHIPPING_FROM_CENTS)).toEqual([[first.name, 0], ...rest.map((rate) => [rate.name, rate.cents])]);
  });

  it("gives items and shipping the same tax behavior, so Stripe Tax treats them alike", () => {
    expect(checkoutLineItems(order(2400))[0].price_data.tax_behavior).toBe(TAX_BEHAVIOR);
    expect(checkoutShippingOptions(order(2400))[0].shipping_rate_data.tax_behavior).toBe(TAX_BEHAVIOR);
  });
});
