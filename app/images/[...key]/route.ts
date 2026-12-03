import { getProductImage } from "@/lib/images";

// Product photos from the images bucket. Public, like the shop: the "/" route in
// floo.app.toml covers it. Keys are never reused, so a response can be cached forever.
export async function GET(_request: Request, { params }: RouteContext<"/images/[...key]">): Promise<Response> {
  const image = await getProductImage((await params).key.join("/"));
  if (!image) return new Response("Not found", { status: 404 });
  return new Response(image.body, {
    headers: {
      "Content-Type": image.type,
      "Cache-Control": "public, max-age=31536000, immutable",
      // The upload API accepts only image types; this stops a browser from guessing otherwise.
      "X-Content-Type-Options": "nosniff",
    },
  });
}
