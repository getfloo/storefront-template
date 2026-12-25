import { beforeEach, describe, expect, it, vi } from "vitest";
import { cancelCheckout, checkout } from "../app/actions";

const f = vi.hoisted(() => ({
  open: vi.fn(), release: vi.fn(), expire: vi.fn(), create: vi.fn(), attach: vi.fn(), reserve: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/lib/cart", () => ({ currentCartId: async () => "cart" }));
vi.mock("@/lib/customer", () => ({ currentCustomer: async () => ({ id: "buyer" }) }));
vi.mock("@/lib/env", () => ({ requiredEnv: () => "https://store.invalid" }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ checkout: { sessions: { create: f.create, expire: f.expire } } }) }));
vi.mock("@/lib/orders", () => ({
  UserError: class extends Error {}, createPendingOrder: f.reserve, attachCheckoutSession: f.attach,
  checkoutLineItems: () => [], checkoutShippingOptions: () => [], openCheckout: f.open, markExpired: f.release,
}));

const form = new FormData();
form.set("orderId", "order");
beforeEach(() => {
  vi.resetAllMocks();
  f.open.mockResolvedValue({ id: "order", session: "cs" });
  f.reserve.mockResolvedValue({ id: "order", holdUntil: new Date(3600000) });
});

describe("checkout hold", () => {
  it("ties the Stripe deadline and request key to the local order before redirecting", async () => {
    f.create.mockResolvedValue({ id: "cs", url: "https://checkout.invalid" });
    await expect(checkout()).rejects.toThrow("redirect");
    expect(f.create).toHaveBeenCalledWith(expect.objectContaining({ expires_at: 3600, client_reference_id: "order" }),
      { idempotencyKey: "order" });
    expect(f.attach).toHaveBeenCalledWith("order", "cs");
    expect(f.release).not.toHaveBeenCalled();
  });
  it("releases an unattached order on setup failure", async () => {
    f.create.mockRejectedValue(new Error("offline"));
    await expect(checkout()).rejects.toThrow("offline");
    expect(f.release).toHaveBeenCalledWith("order", null);
  });
  it("rejects a stale form or an unrelated shopper", async () => {
    f.open.mockResolvedValueOnce({ id: "different", session: "other" }).mockResolvedValueOnce(undefined);
    await cancelCheckout({}, form);
    await cancelCheckout({}, form);
    expect(f.open).toHaveBeenCalledWith("cart", "buyer");
    expect(f.expire).not.toHaveBeenCalled();
    expect(f.release).not.toHaveBeenCalled();
  });
  it("keeps stock reserved when cancellation is uncertain", async () => {
    f.expire.mockRejectedValue(new Error("timeout"));
    expect((await cancelCheckout({}, form)).error).toBeTruthy();
    expect(f.release).not.toHaveBeenCalled();
  });
  it("releases only the attached session after confirmed expiry", async () => {
    f.expire.mockResolvedValue({ status: "expired" });
    await cancelCheckout({}, form);
    expect(f.expire).toHaveBeenCalledWith("cs");
    expect(f.release).toHaveBeenCalledWith("order", "cs");
  });
});
