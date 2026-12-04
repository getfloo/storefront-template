import { errorResponse, jsonBody } from "@/lib/api";
import { replaceProductImage } from "@/lib/catalog";
import { callerFrom } from "@/lib/identity";
import { ImageUpload, parse } from "@/lib/orders";

/** Replaces a product's photo. */
export async function PUT(request: Request, { params }: RouteContext<"/api/products/[id]/image">): Promise<Response> {
  callerFrom(request.headers);
  try {
    const { contentType, data } = parse(ImageUpload, await jsonBody(request, '{"contentType": "image/jpeg", "data": "<base64>"}'));
    const product = await replaceProductImage((await params).id, contentType, Buffer.from(data, "base64"));
    if (!product) return Response.json({ error: "No product has this id." }, { status: 404 });
    return Response.json({ product });
  } catch (error) {
    return errorResponse(error);
  }
}
