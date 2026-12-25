/**
 * The active colleges, for the form's search. Read with the PUBLISHABLE key: the database's own rule
 * (RLS policy colleges_public_read) decides what comes back, and the secret key is not involved.
 */
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env, hasAuth } from "./env.js";

const PAGE = 1000; // Supabase returns at most 1000 rows per request

/** Every row, page by page. Moves on by what really came back, so a lower server limit works too. */
export async function readAllColleges(client) {
  const all = [];
  for (;;) {
    const { data, error } = await client.from("colleges").select("id, name, district, aliases").eq("is_active", true).order("id").range(all.length, all.length + PAGE - 1);
    if (error) throw error;
    if (!data.length) return all;
    all.push(...data);
  }
}

export async function getColleges() {
  if (!hasAuth()) return null;
  try {
    const client = createClient(env.url, env.publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    return await readAllColleges(client);
  } catch (e) {
    console.error(`[db] colleges failed: ${e?.code || `network: ${String(e?.message ?? "").slice(0, 160)}`}`);
    return null;
  }
}
