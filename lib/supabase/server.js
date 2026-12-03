/**
 * Server-side Supabase client for Server Components and Route Handlers.
 * Reads the signed-in user's session from cookies. Still uses the publishable
 * key: the database decides what this user may see (RLS + admin_profiles).
 * No secret / service_role key is used anywhere in this app.
 */
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function getServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: cookies are read-only there. proxy.js refreshes them.
        }
      },
    },
  });
}

/** The signed-in admin ({ user, role }) or null. Checked on the server, against the database. */
export async function getAdmin() {
  const sb = await getServerSupabase();
  if (!sb) return { sb: null, admin: null };
  const { data: auth } = await sb.auth.getUser();
  if (!auth?.user) return { sb, admin: null };
  const { data: profile } = await sb.from("admin_profiles").select("role").eq("user_id", auth.user.id).maybeSingle();
  if (!profile) return { sb, admin: null, user: auth.user };
  return { sb, admin: { user: auth.user, role: profile.role } };
}
