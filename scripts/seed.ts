// Sample products for an empty store, added through the store's own agent API so it
// works against any environment without database access:
//
//   STORE_URL=https://<app>.getfloo.app STORE_API_KEY=<app API key> npm run seed
//
// Mint the key as in README.md ("Run the store with an agent"). Never run on deploy.
// Images are in public/products/.
const SAMPLES = [
  { slug: "canvas-tote", name: "Canvas tote", priceCents: 2400, stock: 40, description: "Heavy natural canvas with a long strap. Holds a week of groceries or a laptop and a lunch." },
  { slug: "enamel-mug", name: "Enamel mug", priceCents: 1800, stock: 60, description: "A 12 oz steel mug with a speckled enamel finish, for the stove, the campfire, or the desk." },
  { slug: "linen-notebook", name: "Linen notebook", priceCents: 1600, stock: 80, description: "A5, 160 dot-grid pages, linen cover, lies flat." },
  { slug: "wool-socks", name: "Wool socks", priceCents: 1400, stock: 3, description: "Merino blend, cushioned sole. Three pairs left." },
  { slug: "ceramic-planter", name: "Ceramic planter", priceCents: 3200, stock: 25, description: "Glazed stoneware with a drainage hole and saucer, 6 inches across." },
  { slug: "cotton-cap", name: "Cotton cap", priceCents: 2200, stock: 0, description: "Six-panel washed cotton with a brass buckle. Back soon." },
].map((sample) => ({ ...sample, image: `/products/${sample.slug}.svg` }));

const url = process.env.STORE_URL?.replace(/\/$/, "");
const key = process.env.STORE_API_KEY;
if (!url || !key) throw new Error("Set STORE_URL to the store's URL and STORE_API_KEY to an app API key with the api scope.");
const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

const existing = await fetch(`${url}/api/products`, { headers });
if (!existing.ok) throw new Error(`GET /api/products answered ${existing.status}: ${await existing.text()}`);
const { products } = await existing.json() as { products: unknown[] };
if (products.length > 0) {
  console.log("The store already has products; seed only fills an empty store.");
} else {
  for (const sample of SAMPLES) {
    const response = await fetch(`${url}/api/products`, { method: "POST", headers, body: JSON.stringify(sample) });
    if (!response.ok) throw new Error(`Adding ${sample.slug} answered ${response.status}: ${await response.text()}`);
  }
  console.log(`Added ${SAMPLES.length} sample products.`);
}

// A module, so the top-level awaits above are allowed.
export {};
