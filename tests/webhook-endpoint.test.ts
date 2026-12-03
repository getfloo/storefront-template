import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WEBHOOK_EVENTS, ensureWebhookEndpoint } from "../lib/webhook-endpoint";

const URL = "https://shop.getfloo.app/webhooks/stripe";
const stored = { endpointId: "we_1", secret: "whsec_1" };
const endpoint = (overrides: Partial<Stripe.WebhookEndpoint> = {}) => ({
  id: "we_1", url: URL, status: "enabled", enabled_events: [...WEBHOOK_EVENTS], api_version: Stripe.API_VERSION, ...overrides,
}) as Stripe.WebhookEndpoint;
const missing = () => new Stripe.errors.StripeInvalidRequestError({ type: "invalid_request_error", code: "resource_missing", message: "No such webhook endpoint" });

const api = { retrieve: vi.fn(), update: vi.fn(), del: vi.fn(), create: vi.fn() };
const stripe = { webhookEndpoints: api } as unknown as Stripe;

beforeEach(() => {
  vi.clearAllMocks();
  api.create.mockResolvedValue({ id: "we_2", secret: "whsec_2" });
});

describe("ensureWebhookEndpoint", () => {
  it("creates an endpoint for the store's events and API version when none is stored", async () => {
    expect(await ensureWebhookEndpoint(stripe, URL, undefined)).toEqual({ endpointId: "we_2", secret: "whsec_2" });
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ url: URL, enabled_events: [...WEBHOOK_EVENTS], api_version: Stripe.API_VERSION }));
  });

  it("leaves an endpoint that already matches alone", async () => {
    api.retrieve.mockResolvedValue(endpoint({ enabled_events: [...WEBHOOK_EVENTS].reverse() }));
    expect(await ensureWebhookEndpoint(stripe, URL, stored)).toBe(stored);
    expect(api.update).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });

  it.each([
    ["a new URL, such as a custom domain", { url: "https://old.getfloo.app/webhooks/stripe" }],
    ["changed events", { enabled_events: ["checkout.session.completed"] }],
    ["Stripe disabled it after failed deliveries", { status: "disabled" }],
  ])("corrects the stored endpoint in place for %s, keeping its secret", async (_label, overrides) => {
    api.retrieve.mockResolvedValue(endpoint(overrides));
    expect(await ensureWebhookEndpoint(stripe, URL, stored)).toBe(stored);
    expect(api.update).toHaveBeenCalledWith("we_1", { url: URL, enabled_events: [...WEBHOOK_EVENTS], disabled: false });
  });

  it("replaces an endpoint on another API version, which Stripe cannot change in place", async () => {
    api.retrieve.mockResolvedValue(endpoint({ api_version: "2024-06-20" }));
    expect(await ensureWebhookEndpoint(stripe, URL, stored)).toEqual({ endpointId: "we_2", secret: "whsec_2" });
    expect(api.del).toHaveBeenCalledWith("we_1");
  });

  it("creates a new endpoint when the stored one was deleted in the Dashboard", async () => {
    api.retrieve.mockRejectedValue(missing());
    expect(await ensureWebhookEndpoint(stripe, URL, stored)).toEqual({ endpointId: "we_2", secret: "whsec_2" });
    expect(api.del).not.toHaveBeenCalled();
  });

  it("stops the deploy on any other Stripe error, such as a key without webhook access", async () => {
    api.retrieve.mockRejectedValue(new Stripe.errors.StripePermissionError({ type: "invalid_request_error", message: "no access" }));
    await expect(ensureWebhookEndpoint(stripe, URL, stored)).rejects.toThrow("no access");
    expect(api.create).not.toHaveBeenCalled();
  });
});
