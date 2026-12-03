import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const send = vi.hoisted(() => vi.fn());
vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-s3")>();
  return { ...actual, S3Client: vi.fn(function () { return { send }; }) };
});

import { NoSuchKey } from "@aws-sdk/client-s3";
import { GET as imageRoute } from "../app/images/[...key]/route";
import { deleteProductImage, putProductImage } from "../lib/images";

const productId = "0b8f3c2e-6a1d-4f5b-9c7e-2d4a6b8c0e1f";
const key = ["products", productId, "8d2f0c9e-1b3a-4c5d-9e7f-6a5b4c3d2e1f.webp"];
const serve = (segments: string[]) => imageRoute(new Request("http://app/images"), { params: Promise.resolve({ key: segments }) });

beforeEach(() => {
  vi.clearAllMocks();
  for (const [name, value] of Object.entries({
    STORAGE_BUCKET_IMAGES: "bucket", STORAGE_S3_ENDPOINT_IMAGES: "https://storage.example",
    STORAGE_S3_REGION_IMAGES: "auto", STORAGE_S3_ACCESS_KEY_ID_IMAGES: "id", STORAGE_S3_SECRET_ACCESS_KEY_IMAGES: "secret",
  })) vi.stubEnv(name, value);
});

describe("storing photos", () => {
  it("puts each photo under a new key in the product's folder", async () => {
    const first = await putProductImage(productId, "image/png", new Uint8Array([1]));
    const second = await putProductImage(productId, "image/png", new Uint8Array([1]));
    expect(first).toMatch(new RegExp(`^/images/products/${productId}/[0-9a-f-]{36}\\.png$`));
    expect(second).not.toBe(first);
    expect(send.mock.calls[0][0].input).toMatchObject({ Bucket: "bucket", Key: first.slice("/images/".length), ContentType: "image/png" });
  });

  it("deletes only photos the bucket holds", async () => {
    await deleteProductImage("/products/canvas-tote.svg");
    await deleteProductImage(null);
    expect(send).not.toHaveBeenCalled();
    await deleteProductImage(`/images/${key.join("/")}`);
    expect(send.mock.calls[0][0].input).toEqual({ Bucket: "bucket", Key: key.join("/") });
  });
});

describe("serving photos", () => {
  it("streams a stored photo with its type and a cache that never revalidates", async () => {
    send.mockResolvedValue({ ContentType: "image/webp", Body: { transformToWebStream: () => new Blob(["pixels"]).stream() } });
    const response = await serve(key);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("pixels");
  });

  it("answers 404 for a missing photo, and for a key this store never writes without asking the bucket", async () => {
    send.mockRejectedValue(new NoSuchKey({ message: "gone", $metadata: {} }));
    expect((await serve(key)).status).toBe(404);
    send.mockClear();
    expect((await serve(["..", "secrets.txt"])).status).toBe(404);
    expect((await serve(["products", productId, "x.svg"])).status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });
});
