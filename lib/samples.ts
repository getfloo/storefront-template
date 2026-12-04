// The six sample products a store outside prod starts with (scripts/samples.ts).
// Their pictures are files in public/products/.
export const SAMPLES = [
  { slug: "canvas-tote", name: "Canvas tote", priceCents: 2400, stock: 40, description: "Heavy natural canvas with a long strap. Holds a week of groceries or a laptop and a lunch." },
  { slug: "enamel-mug", name: "Enamel mug", priceCents: 1800, stock: 60, description: "A 12 oz steel mug with a speckled enamel finish, for the stove, the campfire, or the desk." },
  { slug: "linen-notebook", name: "Linen notebook", priceCents: 1600, stock: 80, description: "A5, 160 dot-grid pages, linen cover, lies flat." },
  { slug: "wool-socks", name: "Wool socks", priceCents: 1400, stock: 3, description: "Merino blend, cushioned sole. Three pairs left." },
  { slug: "ceramic-planter", name: "Ceramic planter", priceCents: 3200, stock: 25, description: "Glazed stoneware with a drainage hole and saucer, 6 inches across." },
  { slug: "cotton-cap", name: "Cotton cap", priceCents: 2200, stock: 0, description: "Six-panel washed cotton with a brass buckle. Back soon." },
].map((sample) => ({ ...sample, image: `/products/${sample.slug}.svg` }));
