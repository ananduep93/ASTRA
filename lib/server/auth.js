/**
 * Admin authentication and authorisation, server-only.
 *
 * Login session: Supabase Auth via @supabase/ssr ON THE SERVER, stored in httpOnly, SameSite=Lax
 * (Secure in production) cookies. The browser has no Supabase client and no key.
 * Every admin page and every action calls requireAdmin(): it re-reads the session AND the
 * admins row (is_active, role, program scope) from the database on each request, so
 * deactivating someone takes effect on their next click. Hidden buttons are never the protection.
 */
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { env, hasAuth } from "./env";
import { db } from "./db";
import { clientIp } from "./request";
import { AUTH_COOKIE_OPTIONS } from "./session";

export const ROLES = ["super_admin", "coordinator", "viewer"];
export const ROLE_LABEL = { super_admin: "Super admin", coordinator: "Coordinator", viewer: "Viewer" };

/** Supabase Auth client bound to this request's cookies (publishable key, server only). */
export async function authClient() {
  // Read cookies FIRST, always: this makes every admin page render per request (never a static
  // build-time snapshot), even when the env vars are missing at build time.
  const store = await cookies();
  if (!hasAuth()) return null;
  return createServerClient(env.url, env.publishableKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, { ...options, ...AUTH_COOKIE_OPTIONS }));
        } catch {
          // Server Components cannot set cookies; proxy.js refreshes the session instead.
        }
      },
    },
  });
}

/**
 * The current admin, or a reason why not.
 * { state: "ok", user, profile, scope, ip, db(action) } | { state: "anon" } | { state: "denied" } | { state: "unavailable" }
 * scope: null = all programs, else an array of program slugs.
 */
// cache(): the page frame and the page share ONE check per request (was two).
export const getAdmin = cache(async function getAdmin() {
  // Request time only: the token check reads the clock, which Next.js must never prerender.
  await connection();
  const sb = await authClient();
  if (!sb || !db()) return { state: "unavailable" };
  // getClaims() verifies the login token's signature LOCALLY with the project's public key
  // (ES256, fetched once and cached): no network trip to the Auth server on every click.
  // Whether the person may still act is decided by the admins row below, read on every request.
  const { data: claimsData } = await sb.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) return { state: "anon" };
  const user = { id: claims.sub, email: claims.email ?? null };
  const ip = await clientIp();
  const { data: profile, error } = await db({ ip })
    .from("admins")
    .select("user_id, full_name, role, program_slugs, is_active")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) return { state: "unavailable" };
  if (!profile || !profile.is_active) return { state: "denied", user };
  const scope = profile.role === "super_admin" ? null : profile.program_slugs ?? null;
  return {
    state: "ok",
    user,
    profile,
    scope,
    ip,
    /** Data client that records this admin as the actor in the audit log. */
    db: (action) => db({ ip, actor: user.id, email: user.email ?? undefined, action }),
  };
});

/** For pages: the admin if allowed by role, otherwise the state to render. */
export async function requireAdmin(roles = ROLES) {
  const a = await getAdmin();
  if (a.state !== "ok") return a;
  if (!roles.includes(a.profile.role)) return { ...a, state: "forbidden" };
  return a;
}

/** May this admin see / act on this program? */
export const inScope = (a, slug) => a.scope == null || a.scope.includes(slug);
export const canWrite = (a) => a.profile.role === "super_admin" || a.profile.role === "coordinator";
