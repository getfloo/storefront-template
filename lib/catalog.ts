import "server-only";
import { type ImageType, deleteProductImage, putProductImage } from "@/lib/images";
import { type Product, getProduct, updateProduct } from "@/lib/orders";

/** Stores a new photo, points the product at it, then deletes the old one. Undefined when no product has this id. */
export async function replaceProductImage(id: string, type: ImageType, bytes: Uint8Array): Promise<Product | undefined> {
  const existing = await getProduct(id);
  if (!existing) return undefined;
  const image = await putProductImage(id, type, bytes);
  const product = await updateProduct(id, { image });
  await deleteProductImage(existing.image);
  return product;
}
