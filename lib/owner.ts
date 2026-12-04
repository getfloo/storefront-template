import "server-only";
import { headers } from "next/headers";
import { type User, callerFrom } from "@/lib/identity";

/**
 * The app member using the owner page. The gateway signs members in on /admin and
 * strips any X-Floo-* header a browser sends, so a shopper, or a server action posted
 * to a public path, carries no identity and is refused here.
 */
export async function requireOwner(): Promise<User> {
  const caller = callerFrom(await headers());
  if (caller.kind !== "user") throw new Error("The owner page is for app members signed in with floo.");
  return caller;
}
