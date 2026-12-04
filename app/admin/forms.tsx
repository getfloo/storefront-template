"use client";

import { useActionState } from "react";
import type { Product } from "@/lib/orders";
import { type OwnerFormState, addProduct, saveProduct, shipOrder, uploadPhoto } from "./actions";

const button = "cursor-pointer rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:cursor-default disabled:opacity-60";
const label = "flex flex-col gap-1 text-sm";

function Status({ state }: { state: OwnerFormState }) {
  if (state.error) return <p role="alert" className="text-sm text-danger">{state.error}</p>;
  if (state.done) return <p role="status" className="text-sm text-success">{state.done}</p>;
  return null;
}

function ProductFields({ product }: { product?: Product }) {
  return (
    <>
      <label className={label}>Name<input name="name" required defaultValue={product?.name} /></label>
      <label className={label}>Price<input name="price" required inputMode="decimal" placeholder="24.00" defaultValue={product ? (product.priceCents / 100).toFixed(2) : undefined} /></label>
      <label className={label}>Stock<input name="stock" type="number" min={0} required defaultValue={product?.stock} /></label>
      <label className={`${label} sm:col-span-3`}>Description<textarea name="description" required rows={2} defaultValue={product?.description} /></label>
    </>
  );
}

export function AddProductForm() {
  const [state, action, pending] = useActionState(addProduct, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3">
      <label className={label}>Slug<input name="slug" required placeholder="canvas-tote" /></label>
      <ProductFields />
      <div className="flex items-center gap-3 sm:col-span-3">
        <button type="submit" disabled={pending} className={button}>Add product</button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function EditProductForm({ product }: { product: Product }) {
  const [state, action, pending] = useActionState(saveProduct, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="id" value={product.id} />
      <ProductFields product={product} />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={product.active} />In the shop</label>
        <button type="submit" disabled={pending} className={button}>Save</button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function PhotoForm({ productId }: { productId: string }) {
  const [state, action, pending] = useActionState(uploadPhoto, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={productId} />
      <input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="Photo" className="text-sm" />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>Upload photo</button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function ShipOrderForm({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(shipOrder, {});
  return (
    <form action={action} className="flex items-center gap-3">
      <input type="hidden" name="id" value={orderId} />
      <button type="submit" disabled={pending} className={button}>Mark shipped</button>
      <Status state={state} />
    </form>
  );
}
