import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ getDb: () => { throw new Error("tests never open a database"); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const requestHeaders = { current: new Headers() };
vi.mock("next/headers", () => ({ headers: async () => requestHeaders.current }));
vi.mock("@/lib/catalog", () => ({ replaceProductImage: vi.fn() }));
vi.mock("@/lib/orders", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/orders")>()),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  fulfillOrder: vi.fn(),
}));

import { addProduct, saveProduct, shipOrder, uploadPhoto } from "../app/admin/actions";
import { replaceProductImage } from "../lib/catalog";
import { Conflict, ProductInput, createProduct, fulfillOrder, parse, updateProduct } from "../lib/orders";
import { SAMPLES } from "../lib/samples";

const member = new Headers({
  "X-Floo-Auth-Method": "session",
  "X-Floo-User-Id": "user-1",
  "X-Floo-User-Email": "owner@example.com",
  "X-Floo-User-Role": "admin",
});
const productId = "0b8f3c2e-6a1d-4f5b-9c7e-2d4a6b8c0e1f";

function form(fields: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  requestHeaders.current = member;
});

describe("owner actions", () => {
  it("refuse a request without a floo identity, as a server action posted to the shop would be", async () => {
    requestHeaders.current = new Headers();
    await expect(shipOrder({}, form({ id: "order-1" }))).rejects.toThrow(/X-Floo-User-Id/);
    expect(fulfillOrder).not.toHaveBeenCalled();
  });

  it("refuse an app API key: the owner page is for people", async () => {
    requestHeaders.current = new Headers({ "X-Floo-Auth-Method": "api_key", "X-Floo-Api-Consumer-Id": "c", "X-Floo-Api-Key-Id": "k", "X-Floo-Api-Key-Scopes": "api" });
    await expect(shipOrder({}, form({ id: "order-1" }))).rejects.toThrow(/app members/);
  });

  it("ship a paid order and report a refused one", async () => {
    vi.mocked(fulfillOrder).mockResolvedValueOnce({ id: "order-1" } as Awaited<ReturnType<typeof fulfillOrder>>);
    expect(await shipOrder({}, form({ id: "order-1" }))).toEqual({ done: "Marked shipped." });
    vi.mocked(fulfillOrder).mockRejectedValueOnce(new Conflict("Order is fulfilled; only a paid order can be fulfilled."));
    expect(await shipOrder({}, form({ id: "order-1" }))).toEqual({ error: "Order is fulfilled; only a paid order can be fulfilled." });
  });

  it("add a product with its price in dollars", async () => {
    vi.mocked(createProduct).mockImplementationOnce(async (input) => ({ ...input, id: productId }) as Awaited<ReturnType<typeof createProduct>>);
    const state = await addProduct({}, form({ slug: "linen-apron", name: "Linen apron", description: "Cross-back straps.", price: "$32.50", stock: "12" }));
    expect(state).toEqual({ done: "Added Linen apron." });
    expect(createProduct).toHaveBeenCalledWith({ slug: "linen-apron", name: "Linen apron", description: "Cross-back straps.", priceCents: 3250, stock: 12 });
  });

  it("refuse a price that is not an amount", async () => {
    const state = await addProduct({}, form({ slug: "a", name: "A", description: "A", price: "twelve", stock: "1" }));
    expect(state).toEqual({ error: "Price must be an amount like 24.00." });
    expect(createProduct).not.toHaveBeenCalled();
  });

  it("take a product out of the shop when the box is unticked", async () => {
    vi.mocked(updateProduct).mockResolvedValueOnce({ id: productId } as Awaited<ReturnType<typeof updateProduct>>);
    await saveProduct({}, form({ id: productId, name: "Mug", description: "Steel.", price: "18", stock: "4" }));
    expect(updateProduct).toHaveBeenCalledWith(productId, { name: "Mug", description: "Steel.", priceCents: 1800, stock: 4, active: false });
  });

  it("store a photo, and refuse an SVG, which can carry script", async () => {
    vi.mocked(replaceProductImage).mockResolvedValueOnce({ id: productId } as Awaited<ReturnType<typeof replaceProductImage>>);
    const png = new File([new Uint8Array([137, 80, 78, 71])], "cap.png", { type: "image/png" });
    expect(await uploadPhoto({}, form({ id: productId, photo: png }))).toEqual({ done: "Photo updated." });
    expect(replaceProductImage).toHaveBeenCalledWith(productId, "image/png", new Uint8Array([137, 80, 78, 71]));

    const svg = new File(["<svg/>"], "x.svg", { type: "image/svg+xml" });
    expect((await uploadPhoto({}, form({ id: productId, photo: svg }))).error).toMatch(/must be one of/);
    expect(replaceProductImage).toHaveBeenCalledTimes(1);
  });
});

describe("sample products", () => {
  it("each pass the rules the API and the owner page apply", () => {
    for (const sample of SAMPLES) expect(parse(ProductInput, sample)).toEqual(sample);
  });
});
