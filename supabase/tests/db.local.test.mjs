// Local test of the v2 migrations on PGlite (real Postgres compiled to WASM, runs inside Node)
// with a small Supabase stand-in: roles anon / authenticated / service_role, auth.users, and the
// request headers PostgREST passes (the Next.js server sends x-astra-actor / x-astra-ip).
// Run: npm run test:db
//
// PGlite has ONE connection, so the "20 requests for the last seat" test here is sequential.
// The parallel version runs against Supabase through the API: npm run test:live (docs/BACKEND.md).
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIG = process.argv[2] ?? fileURLToPath(new URL("../migrations/", import.meta.url));
const db = new PGlite({ extensions: { pgcrypto } });
let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(`  ${cond ? "PASS" : "FAIL"} ${msg}`); };
const tryq = async (sql, params) => { try { return { rows: (await db.query(sql, params)).rows }; } catch (e) { return { err: e.message }; } };

/** Run fn as a role, with the headers the server would send. */
async function as(role, headers, fn) {
  await db.query("select set_config('request.headers', $1, false)", [JSON.stringify(headers ?? {})]);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec("reset role"); }
}
const server = (fn, headers = { "x-astra-ip": "203.0.113.9" }) => as("service_role", headers, fn);
const one = async (sql, params) => (await db.query(sql, params)).rows[0];

await db.exec(`
  create schema extensions; create schema auth;
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text);
  -- Supabase grants everything on new public tables to these roles by default; mimic that.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);

const files = fs.readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
for (let i = 0; i < 2; i++) {
  for (const f of files) await db.exec(fs.readFileSync(path.join(MIG, f), "utf8"));
  console.log(`migrations applied (run ${i + 1}): ${files.join(", ")}`);
}

console.log("\n# seed + defaults");
const n = await one("select count(*)::int c, count(*) filter (where registration_open or fee_confirmed)::int o from public.programs");
ok(n.c === 15 && n.o === 0, `15 programs, none open or confirmed (got ${n.c}, ${n.o})`);
ok((await one("select fee_paise from public.programs where slug='e-sports'")).fee_paise === 20000, "e-sports draft fee 200");
ok(!!(await tryq("update public.programs set registration_open = true where slug = 'photography'")).err, "cannot open with an unconfirmed fee / no team size");
const pub = await server(async () => (await db.query("select * from public.get_public_programs()")).rows);
ok(pub.length === 15 && pub.every((p) => p.fee_paise === null && p.open_now === false), "public list hides draft fees, all closed");

console.log("\n# anon and authenticated get nothing");
for (const role of ["anon", "authenticated"]) {
  await as(role, {}, async () => {
    const denied = [];
    for (const t of ["programs", "site_settings", "colleges", "registrations", "registration_members", "registration_holds", "payments", "admin_profiles", "audit_logs", "rate_limits"]) {
      if ((await tryq(`select * from public.${t} limit 1`)).err) denied.push(t);
    }
    ok(denied.length === 10, `${role}: all 10 tables denied (${denied.length})`);
    ok(!!(await tryq("select public.get_public_programs()")).err, `${role}: cannot call get_public_programs`);
    ok(!!(await tryq("select public.register('{}'::jsonb)")).err, `${role}: cannot call register`);
    ok(!!(await tryq("select public.admin_review_payment(gen_random_uuid(), true, null)")).err, `${role}: cannot call admin functions`);
    ok(!!(await tryq("update public.registrations set status = 'confirmed'")).err, `${role}: cannot update registrations`);
  });
}

// Test programs (as the owner, i.e. a migration / SQL editor).
await db.exec(`
  insert into public.programs (slug, name, fee_paise, fee_confirmed, is_team, min_team, max_team, capacity, registration_open)
  values ('test-cap1', 'Test Cap 1', 10000, true, false, 1, 1, 1, true),
         ('test-team', 'Test Team', 50000, true, true, 2, 4, null, true),
         ('test-other', 'Test Other', 10000, true, false, 1, 1, null, true);`);
const reg = (over = {}) => ({
  idempotency_key: crypto.randomUUID(), program_slug: "test-cap1", contact_name: "Test Person",
  phone: "9876543210", email: "t@example.com", college_name: "Test College", members: [], extra: {}, website: "", ...over,
});
const register = (p) => server(async () => (await one("select public.register($1::jsonb) r", [JSON.stringify(p)])).r);

console.log("\n# master switch");
ok((await register(reg({ phone: "9700000000" }))).error === "closed", "closed while site_settings.registration_open = false");
await db.exec("update public.site_settings set registration_open = true where id = 1");

console.log("\n# validation (server-side, in the database)");
ok((await register(reg({ phone: "12345" }))).error === "invalid_phone", "bad phone");
ok((await register(reg({ phone: "9700000001", email: "nope" }))).error === "invalid_email", "bad email");
ok((await register(reg({ phone: "9700000002", contact_name: "<b>x</b>" }))).error === "invalid_name", "html in name");
ok((await register(reg({ phone: "9700000003", website: "x" }))).error === "invalid", "honeypot");
ok((await register(reg({ phone: "9700000004", program_slug: "photography" }))).error === "closed", "program not open");
ok((await register(reg({ phone: "9700000005", program_slug: "test-team" }))).error === "invalid_team", "team below min");
ok((await register(reg({ phone: "9700000006", program_slug: "test-team", members: [1, 2, 3, 4].map((i) => ({ name: "Member " + i })) }))).error === "invalid_team", "team above max");
ok((await register(reg({ phone: "9700000007", extra: [1] }))).error === "invalid", "extra must be an object");
const tampered = await register(reg({ phone: "9700000008", program_slug: "test-other", amount_paise: 1, fee_paise: 1 }));
ok(tampered.ok && tampered.amount_paise === 10000, "fee in the request is ignored (amount from programs.fee_paise)");

console.log("\n# capacity: 20 requests for the last seat (sequential here)");
const results = [];
for (let i = 0; i < 20; i++) results.push(await register(reg({ phone: "98765432" + String(i).padStart(2, "0") })));
ok(results.filter((r) => r.ok).length === 1 && results.filter((r) => r.error === "sold_out").length === 19, "exactly 1 seat, 19 sold_out");
const winner = results.find((r) => r.ok);
ok(/^AST27-[2-9A-HJ-NP-Z]{6}$/.test(winner.reference) && winner.status === "held", `reference ${winner.reference}, held`);

console.log("\n# idempotency, duplicates, team");
const key = crypto.randomUUID();
const tp = { idempotency_key: key, program_slug: "test-team", phone: "9000000001", members: [{ name: "Member Two", phone: "+91 90000 00002" }], extra: { course_year: "BCom 2" } };
const a = await register(reg(tp)), b = await register(reg(tp));
ok(a.ok && b.ok && a.reference === b.reference, "same key -> same reference");
ok((await one("select count(*)::int c from public.registrations where idempotency_key=$1", [key])).c === 1, "one row for that key");
ok((await register(reg({ ...tp, idempotency_key: crypto.randomUUID() }))).error === "duplicate", "same phone + program blocked");
ok((await one("select m.phone, r.extra from public.registration_members m join public.registrations r on r.id=m.registration_id where r.reference=$1", [a.reference])).phone === "9000000002", "member phone normalised, extra stored");

console.log("\n# payment");
const pay = (ref, phone, utr) => server(async () => (await one("select public.submit_payment($1,$2,$3) r", [ref, phone, utr])).r);
ok((await pay(a.reference, "9999999999", "123456789012")).error === "not_found", "wrong phone cannot pay");
ok((await pay(a.reference, "9000000001", "12")).error === "invalid_utr", "bad UTR");
const p1 = await pay(a.reference, "9000000001", "123456789012");
ok(p1.ok && p1.payment_id, "payment submitted");
ok((await one("select amount_paise from public.payments where id=$1", [p1.payment_id])).amount_paise === 50000, "payment amount from the program");
ok((await pay(winner.reference, "9876543200", "123456789012")).error === "utr_used", "UTR reuse blocked");
ok((await server(async () => (await one("select public.set_payment_screenshot($1, 'x/y.png') r", [p1.payment_id])).r)) === true, "screenshot path set once");

console.log("\n# hold expiry");
await db.exec(`update public.registration_holds set expires_at = now() - interval '1 minute' where released_at is null`);
ok((await pay(winner.reference, "9876543200", "999988887777")).error === "expired", "late payment -> expired");
ok((await register(reg({ phone: "9800000099" }))).ok, "seat free again");

console.log("\n# lookup + rate limit");
const look = (ref, phone) => server(async () => (await one("select public.lookup_registration($1,$2) r", [ref, phone])).r);
ok((await look(a.reference.toLowerCase(), "9000000001")).status === "payment_submitted", "lookup needs reference + phone");
ok((await look(a.reference, "9000000003")).error === "not_found", "wrong phone -> not_found");
let rl; for (let i = 0; i < 12; i++) rl = await look("AST27-AAAAAA", "9000000004");
ok(rl.error === "rate_limited", "lookup rate-limited per phone");
const peek = await server(async () => {
  for (let i = 0; i < 5; i++) await db.query("select public.rate_limit('login-fail:x', 5, 900)");
  return (await one("select public.rate_limit('login-fail:x', 5, 900, true) r")).r;
});
ok(peek === false, "login lockout: 5 failures -> locked (peek)");

console.log("\n# admin roles");
const ids = { sa: "11111111-1111-1111-1111-111111111111", co: "22222222-2222-2222-2222-222222222222", vi: "33333333-3333-3333-3333-333333333333", off: "44444444-4444-4444-4444-444444444444" };
const other = (await one("select id from public.programs where slug='test-other'")).id;
await db.query(`insert into auth.users values ($1,'sa@x.in'),($2,'co@x.in'),($3,'vi@x.in'),($4,'off@x.in')`, Object.values(ids));
await db.query(`insert into public.admin_profiles (user_id, full_name, role, program_ids, is_active) values
  ($1,'Super','super_admin',null,true), ($2,'Coord','coordinator',array[$5::uuid],true),
  ($3,'View','viewer',null,true), ($4,'Gone','super_admin',null,false)`, [...Object.values(ids), other]);
const asAdmin = (who, sql, params) => server(async () => (await one(sql, params)).r, { "x-astra-actor": ids[who], "x-astra-actor-email": who + "@x.in", "x-astra-ip": "198.51.100.7" });
const review = (who, approve, reason = null) => asAdmin(who, "select public.admin_review_payment($1,$2,$3) r", [p1.payment_id, approve, reason]);
ok((await review("vi", true)).error === "forbidden", "viewer cannot approve");
ok((await review("co", true)).error === "forbidden", "coordinator cannot act on another program");
ok((await review("off", true)).error === "forbidden", "deactivated admin cannot act");
ok((await server(async () => (await one("select public.admin_review_payment($1,true,null) r", [p1.payment_id])).r)).error === "forbidden", "no actor header -> forbidden");
ok((await review("sa", false)).error === "reason_required", "reject needs a reason");
ok((await review("sa", true)).ok, "super_admin approves");
ok((await review("sa", true)).error === "already_reviewed", "cannot approve twice");
ok((await look(a.reference, "9000000001")).status === "confirmed", "participant sees confirmed");
const audit = await one("select actor, actor_email, action, ip, before->>'status' b, after->>'status' a from public.audit_logs where action='payment.approve' and entity='payments'");
ok(audit?.actor === ids.sa && audit.b === "submitted" && audit.a === "verified" && audit.ip === "198.51.100.7", "audit: actor, before/after, ip recorded");

const coReg = tampered.reference;
const coId = (await one("select id from public.registrations where reference=$1", [coReg])).id;
ok((await asAdmin("co", "select public.admin_set_status($1,'cancelled','test') r", [coId])).ok, "coordinator acts on own program");
ok((await asAdmin("vi", "select public.admin_check_in($1, false) r", [[coId]])).error === "forbidden", "viewer cannot check in");
const ci = await asAdmin("sa", "select public.admin_check_in($1, false) r", [[(await one("select id from public.registrations where reference=$1", [a.reference])).id]]);
ok(ci.ok && ci.count === 1, "check-in confirmed registration");
ok((await asAdmin("co", "select public.admin_merge_colleges(array['test college'], 'Test College, Kozhikode') r")).error === "forbidden", "coordinator cannot merge colleges");
ok((await asAdmin("sa", "select public.admin_merge_colleges(array['test college'], 'Test College, Kozhikode') r")).count > 0, "super_admin merges colleges");
const dash = await asAdmin("sa", "select public.admin_dashboard(null) r");
ok(dash.totals.confirmed === 1 && dash.revenue.confirmed_paise === 50000 && dash.programs.length === 18, "dashboard totals and revenue");
const dashCo = await asAdmin("co", "select public.admin_dashboard($1) r", [[other]]);
ok(dashCo.programs.length === 1, "dashboard scoped to the coordinator's program");

console.log("\n# audit log is append-only");
await server(async () => {
  ok(!!(await tryq("update public.audit_logs set action='x'")).err, "service_role cannot update audit_logs");
  ok(!!(await tryq("delete from public.audit_logs")).err, "service_role cannot delete audit_logs");
});
ok(!!(await tryq("delete from public.audit_logs")).err, "even the owner cannot delete (trigger)");
ok(!!(await tryq("truncate public.audit_logs")).err, "truncate blocked");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
