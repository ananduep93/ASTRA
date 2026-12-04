/**
 * Runs before every /admin request (Next.js 16 "proxy", formerly "middleware"):
 *  - refreshes the admin's Supabase session cookies (httpOnly),
 *  - signs out after 30 minutes without activity (signed idle cookie, lib/server/session.js),
 *  - sends signed-out visitors to /admin/login,
 *  - adds X-Robots-Tag: noindex.
 * The pages and actions still check the admin's role and scope themselves (lib/server/auth.js).
 */
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { IDLE_COOKIE, AUTH_COOKIE_OPTIONS, signSeen, checkSeen } from "@/lib/server/session";

const PUBLIC = new Set(["/admin/login"]);

export async function proxy(request) {
  let response = NextResponse.next({ request });
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const path = request.nextUrl.pathname;
  const finish = (res) => {
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  if (!url || !key) return finish(response);

  const sb = createServerClient(url, key, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, { ...options, ...AUTH_COOKIE_OPTIONS }));
      },
    },
  });
  // Verifies the token locally (public key, cached) and refreshes the session cookies when needed.
  const { data: claimsData } = await sb.auth.getClaims();
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null;

  if (PUBLIC.has(path)) return finish(response);

  const toLogin = async (reason) => {
    const target = new URL("/admin/login", request.url);
    if (reason) target.searchParams.set("reason", reason);
    const res = NextResponse.redirect(target);
    // carry over any refreshed cookies, then end the session
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    if (user) {
      await sb.auth.signOut({ scope: "local" }).catch(() => {});
      request.cookies.getAll().filter((c) => c.name.startsWith("sb-")).forEach((c) => res.cookies.delete(c.name));
    }
    res.cookies.delete(IDLE_COOKIE);
    return finish(res);
  };

  if (!user) return toLogin(null);
  if (!(await checkSeen(request.cookies.get(IDLE_COOKIE)?.value, user.id))) return toLogin("idle");

  const seen = await signSeen(user.id);
  if (seen) response.cookies.set(IDLE_COOKIE, seen, { ...AUTH_COOKIE_OPTIONS, maxAge: 60 * 60 * 12 });
  return finish(response);
}

export const config = { matcher: ["/admin/:path*"] };
