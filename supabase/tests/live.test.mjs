// NOTE 2026-12-08: sections 3-5 still test the OLD hold + UPI flow; migration 009 (live) replaced it. Rewrite before running.
// LIVE test against the Supabase project and a running site (npm run build && npm start).
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY in .env.local, and the site
// started with ALLOW_TEST_PROGRAMS=1 (lets the API accept the hidden zz-live-* programs; never set
// it in production).
// Run: npm run test:live      (SITE=http://localhost:3000 by default)
//
// It creates two hidden test programs (slugs zz-live-*, not in data/programs.js, so the site never
// shows them), turns the master switch on for the run, and puts everything back at the end:
// test rows are deleted, the master switch is restored. Nothing else is touched.
import { UPI_QR_ON } from "../../data/site.js";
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

console.log("# 1. publishable key straight to the Supabase REST API (what an attacker would try)");
const H = { apikey: pub, Authorization: `Bearer ${pub}` };
for (const t of ["registrations", "programs", "site_settings", "admins", "audit_log", "rate_limits"]) {
  const r = await fetch(`${url}/rest/v1/${t}?select=*&limit=1`, { headers: H });
  const body = await r.text();
  ok(r.status === 401 || r.status === 403 || (r.status === 200 && body === "[]"), `anon read ${t}`, `HTTP ${r.status} ${body.slice(0, 70)}`);
}
for (const fn of ["create_registration", "get_public_programs", "admin_review_payment", "rls_auto_enable"]) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: "{}" });
  ok([401, 403, 404].includes(r.status), `anon call ${fn}()`, `HTTP ${r.status}`);
}
{
  const r = await fetch(`${url}/rest/v1/registrations?id=not.is.null`, { method: "PATCH", headers: { ...H, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ status: "confirmed" }) });
  ok(r.status === 401 || r.status === 403, "anon update registration status", `HTTP ${r.status}`);
}

console.log("\n# setup (secret key, server side)");
const { data: settings } = await admin.from("site_settings").select("registration_open").eq("id", 1).single();
const TEST = ["zz-live-cap1", "zz-live-team"];
await admin.from("registrations").delete().in("program_slug", TEST);
const { error: upErr } = await admin.from("programs").upsert([
  { slug: "zz-live-cap1", name: "TEST last seat", fee_paise: 100, fee_confirmed: true, is_team: false, min_team: 1, max_team: 1, capacity: 1, registration_open: true },
  { slug: "zz-live-team", name: "TEST team", fee_paise: 5000, fee_confirmed: true, is_team: true, min_team: 2, max_team: 3, capacity: null, registration_open: true },
], { onConflict: "slug" });
if (upErr) { console.log("setup failed:", upErr.message); process.exit(1); }
await admin.from("site_settings").update({ registration_open: true }).eq("id", 1);

const body = (slug, over = {}) => ({
  idempotency_key: crypto.randomUUID(), program_slug: slug, student_name: "Live Test", phone: phone(), email: "live-test@example.com",
  college_name: "Test College", student_id: "LT-001", course: "BSc", year: "1", team_members: [], extra: {}, website: "", ...over,
});
const post = (b) => fetch(`${SITE}/api/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
const live = async (slug) => (await admin.from("registrations").select("id", { count: "exact", head: true }).eq("program_slug", slug).in("status", ["held", "pending_payment", "payment_submitted", "confirmed"])).count;

try {
  console.log("\n# 2. 20 parallel registrations for the last seat (through the site API)");
  const res = await Promise.all(Array.from({ length: 20 }, () => post(body("zz-live-cap1"))));
  const tally = res.reduce((m, r) => ((m[r.ok ? "ok" : r.error] = (m[r.ok ? "ok" : r.error] ?? 0) + 1), m), {});
  ok(tally.ok === 1 && tally.sold_out === 19, "exactly one seat", JSON.stringify(tally));
  ok((await live("zz-live-cap1")) === 1, "one active row in the database", `rows=${await live("zz-live-cap1")}`);

  console.log("\n# 3. expired hold frees the seat");
  // An hour back (not a minute): a laptop clock can run ahead of the database clock.
  const { error: holdErr, count: holdCount } = await admin.from("registrations").update({ held_until: new Date(Date.now() - 3600000).toISOString() }, { count: "exact" }).eq("program_slug", "zz-live-cap1").eq("status", "held");
  ok(!holdErr && holdCount === 1, "test moved the hold into the past", holdErr ? holdErr.message : `rows=${holdCount}`);
  const again = await post(body("zz-live-cap1"));
  ok(again.ok, "seat available again after the hold ran out", again.ok ? again.reference : again.error);
  const { data: exp } = await admin.from("registrations").select("status").eq("program_slug", "zz-live-cap1").eq("status", "expired");
  ok(exp?.length === 1, "old hold marked expired");

  console.log("\n# 4. idempotency, duplicates, validation, tampering");
  const same = body("zz-live-team", { team_name: "Twins", team_members: [{ name: "Member Two", phone: "", student_id: "LT-002" }] });
  const twins = await Promise.all([post(same), post(same), post(same)]);
  ok(twins.every((r) => r.ok) && new Set(twins.map((r) => r.reference)).size === 1, "same key x3 (parallel) -> one reference", JSON.stringify(twins.map((r) => r.reference ?? r.error)));
  const { count: rows } = await admin.from("registrations").select("id", { count: "exact", head: true }).eq("idempotency_key", same.idempotency_key);
  ok(rows === 1, "same key -> one row", `rows=${rows}`);
  const dup = await post({ ...same, idempotency_key: crypto.randomUUID() });
  ok(dup.error === "duplicate", "same phone + program -> blocked", dup.error);
  ok((await post(body("zz-live-team", { phone: "12345", team_members: [{ name: "M Two" }] }))).error === "invalid_phone", "bad phone rejected");
  ok((await post(body("zz-live-team", { email: "nope", team_members: [{ name: "M Two" }] }))).error === "invalid_email", "bad email rejected");
  ok((await post(body("zz-live-team", { student_id: "" , team_members: [{ name: "M Two" }] }))).error === "invalid_student_id", "missing college ID rejected");
  ok((await post(body("zz-live-team"))).error === "invalid_team", "team below minimum rejected");
  ok((await post(body("zz-live-team", { team_members: [1, 2, 3].map((i) => ({ name: `Member ${i}x` })) }))).error === "invalid_team", "team above maximum rejected");
  const t = await post(body("zz-live-team", { team_members: [{ name: "M Two" }], amount_paise: 1, fee_paise: 1, status: "confirmed" }));
  ok(t.error === "unknown_field", "tampered fee / status in the request -> rejected (unknown field)", t.error);
  const u = await post(body("zz-live-team", { team_members: [{ name: "M Two" }], extra: { shoe_size: "9" } }));
  ok(u.error === "unknown_field", "question not in the program's form -> rejected", u.error);
  const real = await post(body("photography", { team_members: [] , extra: { alt_phone: "", game: "BGMI" } }));
  ok(real.error === "unknown_field", "real program: field from another program's form -> rejected", real.error);
  const fee = await post(body("zz-live-team", { team_members: [{ name: "M Two" }] }));
  ok(fee.ok && fee.amountPaise === 5000, "amount always the database fee", `amount=${fee.amountPaise}`);
  const { data: wide } = await admin.from("registrations").select("program_name, student_id, course, year, is_team, team_name, team_members, amount_paise").eq("idempotency_key", same.idempotency_key).single();
  ok(wide?.program_name === "TEST team" && wide.is_team && wide.team_members?.[0]?.student_id === "LT-002", "one wide row: student + team columns filled", JSON.stringify(wide));

  console.log("\n# 5. payment step (UPI QR + UTR + payer details)");
  const fd = new FormData();
  fd.set("reference", twins[0].reference); fd.set("phone", same.phone); fd.set("utr", String(Date.now()).slice(-12).padStart(12, "7"));
  fd.set("payer_upi_id", "livetest@okaxis"); fd.set("payer_name", "Live Test");
  const pay = await fetch(`${SITE}/api/register/payment`, { method: "POST", body: fd }).then((r) => r.json());
  if (!UPI_QR_ON) {
    ok(pay.ok === false && pay.error === "invalid", "UPI QR is off: the server refuses a UTR", JSON.stringify(pay));
  } else {
  ok(pay.ok && pay.status === "payment_submitted" && !("id" in pay), "payment submitted, no internal id returned", JSON.stringify(pay));
  const { data: paid } = await admin.from("registrations").select("payment_method, payer_upi_id, payer_name, paid_at, held_until").eq("idempotency_key", same.idempotency_key).single();
  ok(paid?.payment_method === "upi_qr" && paid.payer_upi_id === "livetest@okaxis" && paid.paid_at && !paid.held_until, "payment columns on the row", JSON.stringify(paid));
  }

  console.log("\n# 6. admin is protected");
  const r = await fetch(`${SITE}/admin/payments`, { redirect: "manual" });
  ok([302, 303, 307, 308].includes(r.status) && (r.headers.get("location") ?? "").includes("/admin/login"), "signed out -> redirected to login", `HTTP ${r.status} ${r.headers.get("location")}`);
  const e = await fetch(`${SITE}/admin/export`, { redirect: "manual" });
  ok(e.status !== 200, "CSV export refused when signed out", `HTTP ${e.status}`);
} finally {
  console.log("\n# clean-up");
  await admin.from("site_settings").update({ registration_open: settings?.registration_open ?? false }).eq("id", 1);
  const { count } = await admin.from("registrations").delete({ count: "exact" }).in("program_slug", TEST);
  await admin.from("programs").delete().in("slug", TEST);
  console.log(`  master switch restored to ${settings?.registration_open ?? false}; ${count ?? 0} test rows and 2 test programs removed`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
