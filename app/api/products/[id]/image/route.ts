import { errorResponse, jsonBody } from "@/lib/api";
import { callerFrom } from "@/lib/identity";
import { deleteProductImage, putProductImage } from "@/lib/images";
import { ImageUpload, getProduct, parse, updateProduct } from "@/lib/orders";

/** Replaces a product's photo: stores the new one, points the product at it, then deletes the old one. */
export async function PUT(request: Request, { params }: RouteContext<"/api/products/[id]/image">): Promise<Response> {
  callerFrom(request.headers);
  try {
    const { contentType, data } = parse(ImageUpload, await jsonBody(request, '{"contentType": "image/jpeg", "data": "<base64>"}'));
    const id = (await params).id;
    const existing = await getProduct(id);
    if (!existing) return Response.json({ error: "No product has this id." }, { status: 404 });
    const image = await putProductImage(id, contentType, Buffer.from(data, "base64"));
    const product = await updateProduct(id, { image });
    await deleteProductImage(existing.image);
    return Response.json({ product });
  } catch (error) {
    return errorResponse(error);
  }
}
