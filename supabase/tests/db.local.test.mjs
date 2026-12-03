// Local SQL test of the ASTRA migrations on PGlite (real Postgres compiled to WASM,
// runs inside Node, no install) with a small Supabase stand-in (roles anon /
// authenticated, auth.users, auth.uid()). Run: npm run test:db
//
// PGlite has ONE connection, so the 20-request capacity test here is sequential.
// The truly parallel test runs against Supabase: npm run test:live (see docs/BACKEND.md).
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIG = process.argv[2] ?? fileURLToPath(new URL("../migrations/", import.meta.url));
const db = new PGlite({ extensions: { pgcrypto } });
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log("  PASS", msg); } else { fail++; console.log("  FAIL", msg); } };
const as = async (role, sub, fn) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${role};`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const tryq = async (sql, params) => { try { return { rows: (await db.query(sql, params)).rows }; } catch (e) { return { err: e.message }; } };

await db.exec(`
  create schema extensions; create schema auth;
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated;
  -- Supabase grants everything on new public tables to anon by default; mimic that.
  alter default privileges in schema public grant all on tables to anon, authenticated;
`);

const files = fs.readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
for (let i = 0; i < 2; i++) {
  for (const f of files) await db.exec(fs.readFileSync(path.join(MIG, f), "utf8"));
  console.log(`migrations applied (run ${i + 1}): ${files.join(", ")}`);
}

console.log("\n# seed");
const n = (await db.query("select count(*)::int c, count(*) filter (where registration_open)::int o from public.programs")).rows[0];
ok(n.c === 15 && n.o === 0, `15 programs seeded, 0 open (got ${n.c}, ${n.o})`);
const es = (await db.query("select fee_paise from public.programs where slug='e-sports'")).rows[0];
ok(es.fee_paise === null, "e-sports fee left NULL");
const bad = await tryq("update public.programs set registration_open = true where slug = 'photography'");
ok(!!bad.err, "cannot open a program without team size (check constraint)");

// open a test program: capacity 1, individual
await db.exec(`insert into public.programs (slug, name, fee_paise, is_team, min_team, max_team, capacity, registration_open)
  values ('test-cap1', 'Test Cap 1', 10000, false, 1, 1, 1, true),
         ('test-team', 'Test Team', 50000, true, 2, 4, null, true);`);

console.log("\n# anon permissions");
await as("anon", null, async () => {
  ok((await tryq("select slug from public.programs")).rows?.length === 17, "anon can read programs");
  ok((await tryq("select * from public.get_programs()")).rows?.length === 17, "anon can call get_programs()");
  for (const t of ["registrations", "payments", "registration_members", "registration_holds", "admin_profiles", "audit_logs", "rate_limits"]) {
    ok(!!(await tryq(`select * from public.${t}`)).err, `anon cannot read ${t}`);
  }
  ok(!!(await tryq("update public.registrations set status='confirmed'")).err, "anon cannot update registrations");
  ok(!!(await tryq("insert into public.registrations (reference) values ('x')")).err, "anon cannot insert registrations directly");
  ok(!!(await tryq("update public.programs set fee_paise = 0")).err, "anon cannot change fees");
  ok(!!(await tryq("select public.admin_review_payment(gen_random_uuid(), true, null)")).err, "anon cannot call admin_review_payment");
  ok(!!(await tryq("select private.release_expired_holds(null)")).err, "anon cannot call private functions");
});

const reg = (over = {}) => ({
  idempotency_key: crypto.randomUUID(), program_slug: "test-cap1", contact_name: "Test Person",
  contact_phone: "9876543210", contact_email: "t@example.com", college_name: "Test College", members: [], website: "", ...over,
});
const call = (fn, sqlArgs, params) => as("anon", null, async () => (await db.query(`select public.${fn}(${sqlArgs}) r`, params)).rows[0].r);
const register = (p) => call("register", "$1::jsonb", [JSON.stringify(p)]);

console.log("\n# validation");
ok((await register(reg({ contact_phone: "12345" }))).error === "invalid_phone", "bad phone rejected");
ok((await register(reg({ contact_phone: "9700000001",  contact_email: "nope" }))).error === "invalid_email", "bad email rejected");
ok((await register(reg({ contact_phone: "9700000002",  contact_name: "<script>" }))).error === "invalid_name", "html in name rejected");
ok((await register(reg({ contact_phone: "9700000003",  website: "spam" }))).error === "invalid", "honeypot rejects bots");
ok((await register(reg({ contact_phone: "9700000004",  program_slug: "photography" }))).error === "closed", "closed program rejected");
ok((await register(reg({ contact_phone: "9700000005",  program_slug: "test-team" }))).error === "invalid_team", "team below min_team rejected");
ok((await register(reg({ contact_phone: "9700000006",  program_slug: "test-team", members: [1, 2, 3, 4].map((i) => ({ name: "M" + i + "x" })) }))).error === "invalid_team", "team above max_team rejected");
ok((await register(reg({ contact_phone: "9700000007",  members: [{ name: "Extra" }] }))).error === "invalid_team", "members on individual program rejected");

console.log("\n# capacity (20 requests for the last seat; sequential here, parallel test runs on Supabase)");
const results = [];
for (let i = 0; i < 20; i++) results.push(await register(reg({ contact_phone: "98765432" + String(i).padStart(2, "0") })));
const okCount = results.filter((r) => r.ok).length;
ok(okCount === 1 && results.filter((r) => r.error === "sold_out").length === 19, `exactly 1 seat given, 19 sold_out (got ${okCount})`);
const winner = results.find((r) => r.ok);
ok(/^AST27-[2-9A-HJ-NP-Z]{6}$/.test(winner.reference) && winner.status === "held" && winner.amount_paise === 10000, `reference ${winner.reference}, held, amount from DB`);

console.log("\n# idempotency + duplicates (team program)");
const key = crypto.randomUUID();
const tp = { idempotency_key: key, program_slug: "test-team", contact_phone: "9000000001", members: [{ name: "Member One", phone: "+91 90000 00002" }] };
const a = await register(reg(tp)), b = await register(reg(tp));
ok(a.ok && b.ok && a.reference === b.reference, "same idempotency key returns same reference");
ok((await db.query("select count(*)::int c from public.registrations where idempotency_key=$1", [key])).rows[0].c === 1, "only one row for that key");
ok((await register(reg({ ...tp, idempotency_key: crypto.randomUUID() }))).error === "duplicate", "same phone + program blocked");
ok((await db.query("select phone from public.registration_members m join public.registrations r on r.id=m.registration_id where r.reference=$1", [a.reference])).rows[0].phone === "9000000002", "member phone normalised");
ok((await register(reg({ ...tp, contact_phone: "9111111111" }))).error === "invalid", "same key with another phone refused");

console.log("\n# payment");
const pay = (ref, phone, utr) => call("submit_payment", "$1,$2,$3", [ref, phone, utr]);
ok((await pay(a.reference, "9999999999", "123456789012")).error === "not_found", "wrong phone cannot submit payment");
ok((await pay(a.reference, "9000000001", "12")).error === "invalid_utr", "bad UTR rejected");
const p1 = await pay(a.reference, "9000000001", "123456789012");
ok(p1.ok && p1.status === "payment_submitted", "payment submitted");
ok((await pay(a.reference, "9000000001", "123456789012")).ok, "re-submitting is idempotent");
ok((await db.query("select amount_paise from public.payments")).rows[0].amount_paise === 50000, "payment amount taken from program fee");
ok((await pay(winner.reference, "9876543200", "123456789012")).error === "utr_used", "same UTR cannot be reused");

console.log("\n# hold expiry frees the seat");
await db.exec(`update public.registration_holds set expires_at = now() - interval '1 minute' where released_at is null`);
ok((await pay(winner.reference, "9876543200", "999988887777")).error === "expired", "payment after hold expiry -> expired");
const again = await register(reg({ contact_phone: "9800000099" }));
ok(again.ok, "seat available again after expiry");
await db.exec(`update public.registration_holds set expires_at = now() - interval '1 minute' where released_at is null`);
const again2 = await register(reg({ contact_phone: "9800000098" }));
ok(again2.ok, "expired hold released inside register() (no cron needed)");

console.log("\n# lookup");
const look = (ref, phone) => call("lookup_registration", "$1,$2", [ref, phone]);
const l1 = await look(a.reference.toLowerCase(), "9000000001");
ok(l1.ok && l1.status === "payment_submitted" && l1.program === "Test Team", "lookup with reference + phone works");
ok((await look(a.reference, "9000000003")).error === "not_found", "lookup with wrong phone -> not_found");
let rl;
for (let i = 0; i < 12; i++) rl = await look("AST27-AAAAAA", "9000000004");
ok(rl.error === "rate_limited", "lookup rate-limited per phone");

console.log("\n# admin");
const adminId = "11111111-1111-1111-1111-111111111111", userId = "22222222-2222-2222-2222-222222222222";
await db.exec(`insert into auth.users values ('${adminId}','admin@example.com'),('${userId}','user@example.com');
  insert into public.admin_profiles (user_id, role) values ('${adminId}', 'admin');`);
await as("authenticated", userId, async () => {
  ok((await tryq("select * from public.registrations")).rows?.length === 0, "signed-in non-admin sees 0 registrations");
  const r = (await db.query("select public.admin_review_payment('00000000-0000-0000-0000-000000000000', true, null) r")).rows[0].r;
  ok(r.error === "forbidden", "non-admin cannot review payments");
});
const payId = (await db.query("select id from public.payments where status='submitted'")).rows[0].id;
await as("authenticated", adminId, async () => {
  ok((await tryq("select * from public.registrations")).rows?.length > 0, "admin can read registrations");
  ok((await db.query("select public.admin_review_payment($1, false, null) r", [payId])).rows[0].r.error === "reason_required", "reject needs a reason");
  ok((await db.query("select public.admin_review_payment($1, true, null) r", [payId])).rows[0].r.ok, "admin verifies payment");
  ok((await db.query("select public.admin_review_payment($1, true, null) r", [payId])).rows[0].r.error === "already_reviewed", "cannot verify twice");
  ok((await tryq("select * from public.audit_logs where action='payment.verify'")).rows?.length === 1, "verification written to audit_logs");
  ok(!!(await tryq("delete from public.audit_logs")).err, "audit_logs cannot be deleted");
});
ok((await db.query("select status from public.registrations where reference=$1", [a.reference])).rows[0].status === "confirmed", "registration now confirmed");
ok((await look(a.reference, "9000000001")).status === "confirmed", "participant sees confirmed");
ok(!!(await tryq("update public.audit_logs set action='x'")).err, "audit_logs cannot be updated (even by owner)");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
