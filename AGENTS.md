# Storefront on floo

A small store: products, a cookie cart, Stripe Checkout, customer accounts, and an
agent API. A Next.js App Router app on floo with managed Postgres. Keep one web
service, TypeScript, Drizzle with postgres, and Tailwind CSS v4.
floo API calls go to `https://api.getfloo.com` with `Authorization: Bearer $FLOO_KEY`
and `X-Floo-Org-Id: $FLOO_ORG`; reference: `https://api.getfloo.com/openapi.json`.

## Map
- `/`, `/products/[slug]`, `/cart`: the shop. Public.
- `/account`, `/orders`: customer sign-in and order history (User accounts).
- `/thanks`: where Stripe returns the buyer.
- `/images/<key>`: product photos from the `[managed.images]` bucket (`lib/images.ts`).
  Public, cached for a year: a new photo always gets a new key.
- `/sitemap.xml`, `/robots.txt`: built per request from the products table.
- `/admin`: the owner page (orders to ship, products, photos), behind `access = "accounts"`:
  floo signs in the app's members.
- `/webhooks/stripe`: Stripe's webhook. Public; the signature is the check.
- `/api/products`, `/api/products/{id}`, `/api/products/{id}/image`, `/api/orders`,
  `/api/orders/{id}`, `/api/orders/{id}/fulfill`: the agent API, behind `access = "api_key"`.

## Order rules (keep these true)
- `lib/orders.ts` owns every write. Pages, server actions (`app/actions.ts`), the
  webhook (`lib/webhook.ts`), the API and the owner page (`app/admin/actions.ts`) call it.
- An order is created `pending` at checkout with the prices the shopper saw
  (`order_items.unit_cents`), and Stripe charges exactly those (`checkoutLineItems`).
  Never send Stripe a price from anywhere else.
- Only `markPaid` moves an order to `paid`, and only from `pending`, in one
  transaction that also lowers stock and empties the cart. That guard is what makes a
  retried webhook harmless; keep the `status = 'pending'` condition.
- `checkout.session.completed` is not payment: record it only when
  `payment_status` is not `unpaid`. Delayed methods arrive as
  `checkout.session.async_payment_succeeded`.
- The order id travels as the Checkout Session's `client_reference_id`.
- Lock products in ID order and recheck active pending holds before creating an order.
  Only a matching Session with a live hold can consume physical stock. A payment
  without a live hold goes to `payment_review` and must never ship automatically.
- `fulfillOrder` moves only `paid` to `fulfilled`.
- Stripe adds shipping and tax at Checkout; `markPaid` records the method, shipping,
  tax and `amount_total` as `totalCents`. Before payment `totalCents` is the items'
  sum. Line items and shipping rates share `TAX_BEHAVIOR`, so Stripe Tax treats them alike.
- Prices are integers in the smallest currency unit. One currency: `CURRENCY` in
  `lib/store.ts`.

## Callers and identity
- Shoppers carry no floo identity. A signed-in shopper is `currentCustomer()` in
  `lib/customer.ts`, which asks floo's sign-in service at `FLOO_AUTH_URL`. Use its
  `id` as `orders.customer_id`. Never add password storage or your own sessions.
- `/api` callers come from `callerFrom(request.headers)` in `lib/identity.ts`: an app
  API key with the `api` scope, or an app member's own floo key.
- `/admin` pages and every action in `app/admin/actions.ts` start with `requireOwner()`
  (`lib/owner.ts`). Next.js accepts a server action posted to any path, so the route
  alone does not protect an action: the identity check inside it does.
- `/webhooks/stripe` trusts nothing but `stripe.webhooks.constructEvent` on the raw
  body (`request.text()`). Never parse the body first.

## Secrets
- `STRIPE_SECRET_KEY` is `required` in `floo.app.toml`; the user sets it themselves,
  as a secret in the web service's environment variables in the floo dashboard or with
  `floo env set STRIPE_SECRET_KEY --stdin` (`--env prod` for the live key). Never ask
  the user to paste it into the chat.
- There is no webhook secret to set. `migrate_command` runs `scripts/stripe-webhook.ts`,
  which keeps one webhook endpoint per environment pointed at `FLOO_APP_URL` and stores
  its signing secret in `stripe_webhook`; the route reads it with `webhookSecret()`.
  Subscribe to a new event by adding it to `WEBHOOK_EVENTS` in `lib/webhook-endpoint.ts`.
- Read them through `requiredEnv` in `lib/env.ts`, and create the Stripe client
  with `getStripe()` inside a handler. `next build` loads route modules without
  secrets, so a client created at import fails the build. The images bucket's
  `STORAGE_*_IMAGES` values come from `[managed.images]`; nobody sets them.

## Product photos
- `product.image` is a file under `public/` (the samples') or `/images/<key>` in the
  bucket, or null. Pages render it through `ProductImage` in `app/product-image.tsx`.
- Upload only through `replaceProductImage` in `lib/catalog.ts` (the API's `PUT /api/products/{id}/image` and the owner page): it stores the new photo under a
  fresh key, points the product at it, then deletes the old one. Never overwrite a
  key; the year-long cache would keep serving the old photo.
- SVG is not an accepted upload type, because an SVG can run script on the store's origin.

## Where to work
- Tables: `db/schema.ts`. After editing, `npm run db:generate`, commit the SQL and
  `drizzle/meta/`, never edit an applied migration. Migrations run once per deploy
  through `migrate_command`.
- API: a handler at `app/api/<name>/route.ts`, its contract in
  `app/api/<name>/openapi.ts` built from the zod schema in `lib/orders.ts`, listed in
  `app/api/operations.ts`. `scripts/test` fails on an undocumented handler or a
  response that does not match its schema.
- Styles: tokens in `app/globals.css` (`bg-canvas`, `bg-panel`, `text-ink`,
  `text-muted`, `border-line`, `bg-accent`). Store name, shipping countries,
  shipping rates, free-shipping line and tax: `lib/store.ts`.
- Tests: `tests/*.test.ts`, with the database and Stripe mocked. `npm test` runs
  route type generation, typecheck, lint and Vitest.

## Ship
```sh
npm run build && npm test
git add . && git commit -m "Describe the change"
git push
```
`floo status --wait` follows the deploy; `floo logs query` shows runtime logs.
