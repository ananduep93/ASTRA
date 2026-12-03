// Security + concurrency test against the REAL Supabase project, as an anonymous visitor
// (publishable key only). Run live-setup.sql first, then: npm run test:live
//
// Proves: anon cannot read registrations / payments / admin tables; anon cannot change a
// status; 20 parallel requests for the last seat give exactly 1 seat; 5 parallel requests
// with one idempotency key give one registration.
// Uses ~25 of the 60 registrations per 10 minutes allowed per IP: wait 10 minutes between runs.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (.env.local)");
const sb = createClient(url, key, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (cond, msg, extra = "") => {
  cond ? pass++ : fail++;
  console.log(`  ${cond ? "PASS" : "FAIL"} ${msg}${extra ? `  (${extra})` : ""}`);
};
const phone = () => "9" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
const body = (slug, over = {}) => ({
  p: {
    idempotency_key: crypto.randomUUID(), program_slug: slug, contact_name: "Live Test",
    contact_phone: phone(), contact_email: "live-test@example.com", college_name: "Test College",
    members: [], website: "", ...over,
  },
});

// Without the migrations every table is "not found" (PGRST205), which must never count as a pass.
{
  const { error } = await sb.rpc("get_programs");
  if (error) {
    console.log("Migrations are not applied on this project (get_programs missing):", error.message);
    process.exit(1);
  }
}

console.log("# anonymous access");
for (const t of ["registrations", "payments", "registration_members", "registration_holds", "admin_profiles", "audit_logs", "rate_limits"]) {
  const { data, error } = await sb.from(t).select("*").limit(1);
  ok(Boolean(error) || data.length === 0, `anon cannot read ${t}`, error ? error.code : `${data.length} rows`);
}
{
  const { data, error } = await sb.from("registrations").update({ status: "confirmed" }).neq("status", "confirmed").select();
  ok(Boolean(error) || data.length === 0, "anon cannot update registration status", error ? error.code : `${data.length} rows changed`);
  const r2 = await sb.from("programs").update({ fee_paise: 0 }).eq("slug", "zz-live-cap1").select();
  ok(Boolean(r2.error) || r2.data.length === 0, "anon cannot change a fee", r2.error ? r2.error.code : `${r2.data.length} rows changed`);
  const r3 = await sb.rpc("admin_review_payment", { p_payment_id: crypto.randomUUID(), p_approve: true, p_reason: null });
  ok(Boolean(r3.error) || r3.data?.ok === false, "anon cannot call admin_review_payment", r3.error ? r3.error.code : JSON.stringify(r3.data));
}

console.log("\n# setup check");
const { data: progs, error: pErr } = await sb.rpc("get_programs");
const cap = progs?.find((p) => p.slug === "zz-live-cap1");
if (pErr || !cap || cap.seats_left !== 1) {
  console.log("  Test programs missing or not reset. Run supabase/tests/live-setup.sql first.", pErr?.message ?? "");
  process.exit(1);
}
ok(true, "zz-live-cap1 open with exactly 1 seat");

console.log("\n# 20 parallel requests for the last seat");
const results = await Promise.all(Array.from({ length: 20 }, () => sb.rpc("register", body("zz-live-cap1"))));
const answers = results.map((r) => (r.error ? `error:${r.error.code}` : r.data.ok ? "ok" : r.data.error));
const tally = answers.reduce((m, a) => ((m[a] = (m[a] ?? 0) + 1), m), {});
ok(tally.ok === 1 && tally.sold_out === 19, "exactly 1 seat given, 19 sold_out", JSON.stringify(tally));
const after = (await sb.rpc("get_programs")).data?.find((p) => p.slug === "zz-live-cap1");
ok(after?.seats_left === 0, "seats_left is now 0", `seats_left=${after?.seats_left}`);

console.log("\n# 5 parallel requests with the same idempotency key");
const same = body("zz-live-idem");
const twins = await Promise.all(Array.from({ length: 5 }, () => sb.rpc("register", same)));
const refs = new Set(twins.map((r) => r.data?.reference));
ok(twins.every((r) => r.data?.ok) && refs.size === 1, "all 5 answered with one reference", [...refs].join(","));
const look = await sb.rpc("lookup_registration", { p_reference: [...refs][0], p_phone: same.p.contact_phone });
ok(look.data?.ok && look.data.status === "held", "lookup with reference + phone works", look.data?.status);
const wrong = await sb.rpc("lookup_registration", { p_reference: [...refs][0], p_phone: phone() });
ok(wrong.data?.ok === false, "lookup with another phone fails", wrong.data?.error);

console.log(`\n${pass} passed, ${fail} failed`);
console.log("Row counts: run supabase/tests/live-teardown.sql (it shows them, then cleans up).");
process.exit(fail ? 1 : 0);
