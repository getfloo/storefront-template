import "server-only";
import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { requiredEnv } from "@/lib/env";

// Product photos live in the private bucket floo provisions for [managed.images] in
// floo.app.toml; dev and prod each have their own. The app serves them itself at
// /images/<key> (app/images/[...key]/route.ts), so the bucket never needs to be public.
// Seed images are files in public/products/ and never touch the bucket.

/** The types a product photo may have, and the extension each is stored under. SVG is left out: it can carry script. */
export const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" } as const;
export type ImageType = keyof typeof IMAGE_TYPES;

/** The URL path prefix that marks a product image as one in the bucket. */
export const IMAGE_PATH_PREFIX = "/images/";

// Every key is products/<product id>/<random id>.<ext>. A new photo gets a new key, so
// a served image never changes and browsers may cache it forever.
const KEY = /^products\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|avif)$/;

const s3Global = globalThis as typeof globalThis & { flooImages?: S3Client };

// Created on first use for the same reason as getStripe(): next build has no secrets.
function s3(): S3Client {
  return s3Global.flooImages ??= new S3Client({
    endpoint: requiredEnv("STORAGE_S3_ENDPOINT_IMAGES"),
    region: requiredEnv("STORAGE_S3_REGION_IMAGES"),
    credentials: {
      accessKeyId: requiredEnv("STORAGE_S3_ACCESS_KEY_ID_IMAGES"),
      secretAccessKey: requiredEnv("STORAGE_S3_SECRET_ACCESS_KEY_IMAGES"),
    },
    // floo's S3 interface rejects the optional checksums recent SDKs send by default.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

/** Stores a product photo and returns the path to save as the product's image. */
export async function putProductImage(productId: string, type: ImageType, bytes: Uint8Array): Promise<string> {
  const key = `products/${productId}/${randomUUID()}.${IMAGE_TYPES[type]}`;
  await s3().send(new PutObjectCommand({ Bucket: requiredEnv("STORAGE_BUCKET_IMAGES"), Key: key, Body: bytes, ContentType: type }));
  return IMAGE_PATH_PREFIX + key;
}

/** Removes a photo the bucket holds. A path under public/ is left alone. */
export async function deleteProductImage(path: string | null): Promise<void> {
  if (!path?.startsWith(IMAGE_PATH_PREFIX)) return;
  await s3().send(new DeleteObjectCommand({ Bucket: requiredEnv("STORAGE_BUCKET_IMAGES"), Key: path.slice(IMAGE_PATH_PREFIX.length) }));
}

/** A stored photo's bytes and type, or undefined when the key is not one this store wrote or the object is gone. */
export async function getProductImage(key: string): Promise<{ body: ReadableStream; type: string } | undefined> {
  if (!KEY.test(key)) return undefined;
  try {
    const object = await s3().send(new GetObjectCommand({ Bucket: requiredEnv("STORAGE_BUCKET_IMAGES"), Key: key }));
    if (!object.Body || !object.ContentType) throw new Error(`Image ${key} came back without a body or content type.`);
    return { body: object.Body.transformToWebStream(), type: object.ContentType };
  } catch (error) {
    if (error instanceof NoSuchKey) return undefined;
    throw error;
  }
}
