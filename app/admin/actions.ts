"use server";

import { revalidatePath } from "next/cache";
import { replaceProductImage } from "@/lib/catalog";
import { IMAGE_TYPES, type ImageType } from "@/lib/images";
import { requireOwner } from "@/lib/owner";
import { MAX_IMAGE_BYTES, ProductInput, ProductPatch, UserError, createProduct, fulfillOrder, parse, updateProduct } from "@/lib/orders";

export type OwnerFormState = { error?: string; done?: string };

// Every action starts with requireOwner(): Next.js accepts a server action posted to any
// path, including the public shop, and only /admin requests carry a floo identity.

const PRICE = /^\d+(\.\d{1,2})?$/;

/** "24" or "24.00" in the store's currency, as cents. */
function priceCents(value: FormDataEntryValue | null): number {
  const text = String(value ?? "").trim().replace(/^\$/, "");
  if (!PRICE.test(text)) throw new UserError("Price must be an amount like 24.00.");
  return Math.round(Number(text) * 100);
}

function productFields(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    priceCents: priceCents(formData.get("price")),
    stock: Number(formData.get("stock")),
  };
}

async function run(work: () => Promise<string>): Promise<OwnerFormState> {
  await requireOwner();
  try {
    const done = await work();
    revalidatePath("/", "layout");
    return { done };
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

export async function addProduct(_state: OwnerFormState, formData: FormData): Promise<OwnerFormState> {
  return run(async () => {
    const input = parse(ProductInput, { ...productFields(formData), slug: String(formData.get("slug") ?? "") });
    const product = await createProduct(input);
    return `Added ${product.name}.`;
  });
}

export async function saveProduct(_state: OwnerFormState, formData: FormData): Promise<OwnerFormState> {
  return run(async () => {
    const patch = parse(ProductPatch, { ...productFields(formData), active: formData.get("active") === "on" });
    const product = await updateProduct(String(formData.get("id")), patch);
    if (!product) throw new UserError("This product no longer exists.");
    return "Saved.";
  });
}

export async function uploadPhoto(_state: OwnerFormState, formData: FormData): Promise<OwnerFormState> {
  return run(async () => {
    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a photo first.");
    if (!(file.type in IMAGE_TYPES)) throw new UserError(`The photo must be one of ${Object.keys(IMAGE_TYPES).join(", ")}.`);
    if (file.size > MAX_IMAGE_BYTES) throw new UserError(`The photo must be at most ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`);
    const product = await replaceProductImage(String(formData.get("id")), file.type as ImageType, new Uint8Array(await file.arrayBuffer()));
    if (!product) throw new UserError("This product no longer exists.");
    return "Photo updated.";
  });
}

export async function shipOrder(_state: OwnerFormState, formData: FormData): Promise<OwnerFormState> {
  return run(async () => {
    const order = await fulfillOrder(String(formData.get("id")));
    if (!order) throw new UserError("This order no longer exists.");
    return "Marked shipped.";
  });
}
