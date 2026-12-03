/**
 * Runs only for /admin: keeps the admin's Supabase login cookies fresh.
 * (Next.js 16 calls this file "proxy"; older versions called it "middleware".)
 * The real access check happens on the server page and in the database.
 */
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function proxy(request) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const sb = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await sb.auth.getUser(); // refreshes the session if needed
  return response;
}

export const config = { matcher: ["/admin/:path*"] };
