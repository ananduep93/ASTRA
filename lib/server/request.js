/** Who is asking: the client IP from the proxy headers (Vercel sets x-forwarded-for). */
import "server-only";
import { headers } from "next/headers";

export async function clientIp() {
  const h = await headers();
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (fwd || h.get("x-real-ip") || "unknown").slice(0, 64);
}

/** Same, from a Request (route handlers). */
export function ipOf(request) {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (fwd || request.headers.get("x-real-ip") || "unknown").slice(0, 64);
}

/** JSON response with no caching and no detail beyond what we choose to send. */
export const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
