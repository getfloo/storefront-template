import "server-only";

type Name =
  | "STRIPE_SECRET_KEY"
  | "STRIPE_WEBHOOK_SECRET"
  | "FLOO_APP_URL"
  | "FLOO_AUTH_URL"
  | "STORAGE_BUCKET_IMAGES"
  | "STORAGE_S3_ENDPOINT_IMAGES"
  | "STORAGE_S3_REGION_IMAGES"
  | "STORAGE_S3_ACCESS_KEY_ID_IMAGES"
  | "STORAGE_S3_SECRET_ACCESS_KEY_IMAGES";

/**
 * Reads a value floo injects. The Stripe secrets are `required` in floo.app.toml, so a
 * deploy without them stops; floo sets the rest itself, the STORAGE_* ones from
 * [managed.images].
 */
export function requiredEnv(name: Name): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Set it with floo env set ${name} --stdin, then redeploy.`);
  }
  return value;
}
