// LIVE test against your Supabase project and a running site (npm run build && npm start).
// Needs the v2 migrations applied and SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY / SUPABASE_SECRET_KEY
// in .env.local. Run: npm run test:live   (SITE=http://localhost:3000 by default)
//
// It creates two hidden test programs (slugs zz-live-*, not in data/programs.js so the site never
// shows them), opens the master switch for the run, and puts everything back at the end:
// test registrations are deleted, the master switch is restored. Nothing else is touched.
//
// Proves: the publishable key reads NOTHING through the REST API; 20 parallel registrations for the
// last seat give exactly 1; the same idempotency key gives one row; bad phone / email / team size are
// rejected by the server; a fee sent in the request is ignored; /admin redirects when signed out.
import { createClient } from "@supabase/supabase-js";

const SITE = process.env.SITE ?? "http://localhost:3000";
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: pub, SUPABASE_SECRET_KEY: secret } = process.env;
if (!url || !pub || !secret) {
  console.log("Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY in .env.local first.");
  process.exit(1);
}
const admin = createClient(url, secret, { auth: { persistSession: false } });
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { c ? pass++ : fail++; console.log(`  ${c ? "PASS" : "FAIL"} ${m}${x ? `  (${x})` : ""}`); };
const phone = () => "9" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");

console.log("# 1. publishable key, straight to the Supabase REST API (as an attacker would)");
for (const t of ["programs", "site_settings", "registrations", "payments", "registration_members", "registration_holds", "admin_profiles", "audit_logs", "rate_limits", "colleges"]) {
  const r = await fetch(`${url}/rest/v1/${t}?select=*&limit=1`, { headers: { apikey: pub, Authorization: `Bearer ${pub}` } });
  const body = await r.text();
  ok(r.status === 401 || r.status === 403 || (r.status === 200 && body === "[]"), `anon read ${t}`, `HTTP ${r.status} ${body.slice(0, 60)}`);
}
for (const fn of ["register", "get_public_programs", "admin_review_payment"]) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: pub, Authorization: `Bearer ${pub}`, "Content-Type": "application/json" }, body: "{}" });
  ok(r.status === 401 || r.status === 403 || r.status === 404, `anon call ${fn}()`, `HTTP ${r.status}`);
}
{
  const r = await fetch(`${url}/rest/v1/registrations?id=not.is.null`, { method: "PATCH", headers: { apikey: pub, Authorization: `Bearer ${pub}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ status: "confirmed" }) });
  ok(r.status === 401 || r.status === 403, "anon update registration status", `HTTP ${r.status}`);
}

console.log("\n# setup (secret key, server side)");
const { data: settings } = await admin.from("site_settings").select("registration_open").eq("id", 1).single();
await admin.from("programs").upsert([
  { slug: "zz-live-cap1", name: "TEST last seat", fee_paise: 100, fee_confirmed: true, is_team: false, min_team: 1, max_team: 1, capacity: 1, registration_open: true },
  { slug: "zz-live-team", name: "TEST team", fee_paise: 5000, fee_confirmed: true, is_team: true, min_team: 2, max_team: 3, capacity: null, registration_open: true },
], { onConflict: "slug" });
const { data: tp } = await admin.from("programs").select("id, slug").like("slug", "zz-live-%");
const ids = tp.map((p) => p.id);
await admin.from("registrations").update({ status: "cancelled", status_reason: "test reset" }).in("program_id", ids).neq("status", "cancelled");
await admin.from("site_settings").update({ registration_open: true }).eq("id", 1);

const body = (slug, over = {}) => ({
  idempotency_key: crypto.randomUUID(), program_slug: slug, contact_name: "Live Test", phone: phone(), email: "live-test@example.com",
  college_name: "Test College", course_year: "BSc 1", members: [], extra: {}, website: "", ...over,
});
const post = (b) => fetch(`${SITE}/api/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());

try {
  console.log("\n# 2. 20 parallel registrations for the last seat (through the site API)");
  const res = await Promise.all(Array.from({ length: 20 }, () => post(body("zz-live-cap1"))));
  const tally = res.reduce((m, r) => ((m[r.ok ? "ok" : r.error] = (m[r.ok ? "ok" : r.error] ?? 0) + 1), m), {});
  ok(tally.ok === 1 && tally.sold_out === 19, "exactly one seat", JSON.stringify(tally));
  const { count } = await admin.from("registrations").select("id", { count: "exact", head: true }).eq("program_id", tp.find((p) => p.slug === "zz-live-cap1").id).neq("status", "cancelled");
  ok(count === 1, "one live row in the database", `rows=${count}`);

  console.log("\n# 3. idempotency + validation + tampering");
  const same = body("zz-live-team", { members: [{ name: "Member Two", phone: "" }] });
  const twins = await Promise.all([post(same), post(same), post(same)]);
  ok(twins.every((r) => r.ok) && new Set(twins.map((r) => r.reference)).size === 1, "same key x3 -> one reference");
  const { count: rows } = await admin.from("registrations").select("id", { count: "exact", head: true }).eq("idempotency_key", same.idempotency_key);
  ok(rows === 1, "same key -> one row", `rows=${rows}`);
  ok((await post(body("zz-live-team", { phone: "12345", members: [{ name: "M Two" }] }))).error === "invalid_phone", "bad phone rejected");
  ok((await post(body("zz-live-team", { email: "nope", members: [{ name: "M Two" }] }))).error === "invalid_email", "bad email rejected");
  ok((await post(body("zz-live-team"))).error === "invalid_team", "team below minimum rejected");
  ok((await post(body("zz-live-team", { members: [1, 2, 3].map((i) => ({ name: `Member ${i}x` })) }))).error === "invalid_team", "team above maximum rejected");
  const t = await post(body("zz-live-team", { members: [{ name: "M Two" }], amount_paise: 1, fee_paise: 1, amountPaise: 1 }));
  ok(t.ok && t.amountPaise === 5000, "fee in the request is ignored", `amount=${t.amountPaise}`);

  console.log("\n# 4. admin is protected");
  const r = await fetch(`${SITE}/admin/payments`, { redirect: "manual" });
  ok([302, 303, 307, 308].includes(r.status) && (r.headers.get("location") ?? "").includes("/admin/login"), "signed out -> redirected to login", `HTTP ${r.status} ${r.headers.get("location")}`);
  const e = await fetch(`${SITE}/admin/export`, { redirect: "manual" });
  ok(e.status !== 200, "CSV export refused when signed out", `HTTP ${e.status}`);
} finally {
  console.log("\n# clean-up");
  await admin.from("site_settings").update({ registration_open: settings?.registration_open ?? false }).eq("id", 1);
  const { data: regs } = await admin.from("registrations").select("id").in("program_id", ids);
  // Test rows only (hidden zz-live programs): payments / members / holds go with them.
  if (regs?.length) await admin.from("registrations").delete().in("id", regs.map((x) => x.id));
  await admin.from("programs").delete().in("id", ids);
  console.log(`  master switch restored to ${settings?.registration_open ?? false}; test programs and their rows removed`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
