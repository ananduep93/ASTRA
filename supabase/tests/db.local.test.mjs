// Local test of the migrations on PGlite (real Postgres compiled to WASM, runs inside Node) with a
// small Supabase stand-in: roles anon / authenticated / service_role, auth.users, and the request
// headers the Next.js server sends (x-astra-actor / x-astra-ip). Run: npm run test:db
//
// PGlite has ONE connection, so the "20 requests for the last seat" test here is sequential.
// The truly parallel version runs against Supabase through the site: npm run test:live.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readColleges, runImport } from "../../scripts/import-colleges.mjs";
import { indexColleges, searchColleges } from "../../lib/collegeSearch.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIG = process.argv[2] ?? fileURLToPath(new URL("../migrations/", import.meta.url));
const db = new PGlite({ extensions: { pgcrypto } });
let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(`  ${cond ? "PASS" : "FAIL"} ${msg}`); };
const tryq = async (sql, params) => { try { return { rows: (await db.query(sql, params)).rows }; } catch (e) { return { err: e.message }; } };
const one = async (sql, params) => (await db.query(sql, params)).rows[0];

async function as(role, headers, fn) {
  await db.query("select set_config('request.headers', $1, false)", [JSON.stringify(headers ?? {})]);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec("reset role"); }
}
const server = (fn, headers = { "x-astra-ip": "203.0.113.9" }) => as("service_role", headers, fn);

await db.exec(`
  create schema extensions; create schema auth;
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text);
  -- Supabase grants everything on new public objects to these roles by default; mimic that.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`);

const files = fs.readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
for (let i = 0; i < 2; i++) {
  for (const f of files) await db.exec(fs.readFileSync(path.join(MIG, f), "utf8"));
  console.log(`migrations applied (run ${i + 1}): ${files.join(", ")}`);
}

console.log("\n# seed");
const n = await one("select count(*)::int c, count(*) filter (where registration_open or fee_confirmed)::int o from public.programs");
ok(n.c === 19 && n.o === 0, `19 programs, none open or confirmed (got ${n.c}, ${n.o})`);
const added = await db.query("select slug, fee_paise, is_team, min_team, max_team, capacity, registration_open, prize_first, prize_second from public.programs where slug in ('reverse-marketing','shark-tank','best-social-worker','marketing-game') order by slug");
ok(added.rows.length === 4, "the 4 programs added 2026-12-08 exist (after running every migration twice)");
ok(added.rows.every((r) => r.fee_paise === null && r.is_team === null && r.min_team === null && r.capacity === null && r.registration_open === false), "added programs: fee, team size and capacity NULL, closed");
ok(JSON.stringify(added.rows.map((r) => [r.slug, r.prize_first, r.prize_second])) === JSON.stringify([["best-social-worker", 2000, null], ["marketing-game", 2000, null], ["reverse-marketing", 2000, 1000], ["shark-tank", 2000, 1000]]), "added programs: prizes as given (Best Social Worker, Marketing Game 1st only)");
ok((await one("select needs_confirmation from public.programs where slug='e-sports'")).needs_confirmation.includes("OPEN"), "e-sports BGMI/E-Football question flagged");
ok((await one("select count(*)::int c from public.programs where is_team is not null and min_team is not null")).c === 12, "2026 entry type + team size synced for 12 programs");
ok(!!(await tryq("update public.programs set registration_open = true where slug = 'photography'")).err, "cannot open with a draft fee / no team size");
const pub = await server(async () => (await db.query("select * from public.get_public_programs()")).rows);
ok(pub.length === 19 && pub.every((p) => p.fee_paise === null && p.prize_first === null && p.open_now === false), "public list hides draft fees and prizes, all closed");

console.log("\n# anon and authenticated get nothing");
for (const role of ["anon", "authenticated"]) {
  await as(role, {}, async () => {
    let denied = 0;
    for (const t of ["programs", "site_settings", "registrations", "admins", "audit_log", "rate_limits"]) if ((await tryq(`select * from public.${t} limit 1`)).err) denied++;
    ok(denied === 6, `${role}: all 6 tables denied (${denied})`);
    ok(!!(await tryq("select public.create_registration('{}'::jsonb)")).err, `${role}: cannot call create_registration`);
    ok(!!(await tryq("select public.get_public_programs()")).err, `${role}: cannot call get_public_programs`);
    ok(!!(await tryq("select public.admin_review_payment(gen_random_uuid(), true, null)")).err, `${role}: cannot call admin functions`);
    ok(!!(await tryq("select public.submit_upi_payment('x', 'x', '123456789012', 'a@b', 'Name')")).err, `${role}: cannot send a UTR`);
    ok(!!(await tryq("select public.admin_collect_cash(gen_random_uuid())")).err, `${role}: cannot collect cash`);
    ok(!!(await tryq("select public.confirm_gateway_payment('order_AAAAAAAA1', 'x', 'pay_AAAAAAAA1', 1, null)")).err, `${role}: cannot mark a Razorpay payment paid`);
    ok(!!(await tryq("select public.set_gateway_order('x', 'x', 'order_AAAAAAAA1', 1)")).err, `${role}: cannot set a Razorpay order`);
    ok(!!(await tryq("select public.get_payable_registration('x', 'x')")).err, `${role}: cannot read a payable registration`);
    ok(!!(await tryq("update public.registrations set status = 'confirmed'")).err, `${role}: cannot update registrations`);
  });
}

await db.exec(`
  insert into public.programs (slug, name, fee_paise, fee_confirmed, is_team, min_team, max_team, capacity, registration_open) values
    ('test-cap1', 'Test Cap 1', 10000, true, false, 1, 1, 1, true),
    ('test-team', 'Test Team', 50000, true, true, 2, 4, null, true),
    ('test-other', 'Test Other', 10000, true, false, 1, 1, null, true);`);
const reg = (over = {}) => ({
  idempotency_key: crypto.randomUUID(), program_slug: "test-cap1", student_name: "Test Person", phone: "9876543210",
  email: "t@example.com", college_name: "Test College", student_id: "R123", course: "BCom", year: "2",
  team_members: [], extra: {}, website: "", ...over,
});
const register = (p) => server(async () => (await one("select public.create_registration($1::jsonb) r", [JSON.stringify(p)])).r);

console.log("\n# master switch");
ok((await register(reg({ phone: "9700000000" }))).error === "closed", "closed while the master switch is off");
await db.exec("update public.site_settings set registration_open = true where id = 1");

console.log("\n# validation in the database");
ok((await register(reg({ phone: "12345" }))).error === "invalid_phone", "bad phone");
ok((await register(reg({ phone: "9700000001", email: "nope" }))).error === "invalid_email", "bad email");
ok((await register(reg({ phone: "9700000002", student_name: "<b>x</b>" }))).error === "invalid_name", "html in name");
ok((await register(reg({ phone: "9700000003", student_id: "" }))).error === "invalid_student_id", "student ID required");
ok((await register(reg({ phone: "9700000004", website: "x" }))).error === "invalid", "honeypot");
ok((await register(reg({ phone: "9700000005", program_slug: "photography" }))).error === "closed", "program not open");
ok((await register(reg({ phone: "9700000006", program_slug: "test-team" }))).error === "invalid_team", "team below min");
ok((await register(reg({ phone: "9700000007", program_slug: "test-team", team_members: [1, 2, 3, 4].map((i) => ({ name: "Member " + i })) }))).error === "invalid_team", "team above max");
const tampered = await register(reg({ phone: "9700000008", program_slug: "test-other", amount_paise: 1, fee_paise: 1, status: "confirmed" }));
ok(tampered.ok && tampered.amount_paise === 10000 && tampered.status === "pending_payment", "fee / status in the request ignored (new = Unpaid)");
ok(!("held_until" in tampered), "no seat hold any more");

console.log("\n# seats = PAID registrations only");
for (const fn of ["set_gateway_order(text,text,text,integer)", "get_payable_registration(text,text)", "confirm_gateway_payment(text,text,text,integer,text)"]) {
  ok(!!(await one("select to_regprocedure($1) p", ["public." + fn])).p, "Razorpay function back (migration 012): " + fn.split("(")[0]);
}
const r1 = await register(reg({ phone: "9876543201" }));
const r2 = await register(reg({ phone: "9876543202" }));
ok(r1.ok && r2.ok && r1.status === "pending_payment", "capacity 1: two UNPAID registrations are both fine (seats count paid only)");
ok(/^AST27-[2-9A-HJ-NP-Z]{6}$/.test(r1.reference), `reference ${r1.reference}`);
// r1 gets Paid. (The UTR and the admin approval are tested in the UPI and admin sections below; a direct update stands in here.)
await db.query("update public.registrations set status='confirmed', payment_method='cash', payment_provider='cash', paid_at=now() where reference=$1", [r1.reference]);
ok((await register(reg({ phone: "9876543203" }))).error === "sold_out", "full program refuses new registrations");
ok((await register(reg({ phone: "9876543201" }))).error === "duplicate", "Paid: the same phone + program cannot register again");

console.log("\n# idempotency, resubmit while Unpaid, team");
const tp = { idempotency_key: crypto.randomUUID(), program_slug: "test-team", phone: "9000000001", team_name: "Team A", team_members: [{ name: "Member Two", phone: "+91 90000 00002", student_id: "R9" }] };
const a = await register(reg(tp)), b = await register(reg(tp));
ok(a.ok && b.ok && a.reference === b.reference, "same key -> same reference");
ok((await one("select count(*)::int c from public.registrations where idempotency_key=$1", [tp.idempotency_key])).c === 1, "one row for that key");
const a2 = await register(reg({ ...tp, idempotency_key: crypto.randomUUID(), team_name: "Team A2", prior_reference: a.reference }));
ok(a2.ok && a2.reference === a.reference && a2.resubmitted, "same phone + program while Unpaid: details updated, same reference");
ok((await one("select count(*)::int c from public.registrations where phone='9000000001' and program_slug='test-team'")).c === 1, "still one row");
const row = await one("select team_members, team_name, is_team, program_name, student_id, course, year from public.registrations where reference=$1", [a.reference]);
ok(row.team_members[0].phone === "9000000002" && row.team_name === "Team A2" && row.is_team && row.program_name === "Test Team", "one wide row: team jsonb normalised, program name copied");

// Migrations 013 + 014: a phone number, even with the email, cannot change someone's Unpaid registration.
// (Its own phone: one number may only send 5 forms per window.)
const own = { ...tp, phone: "9000000011" };
const o1 = await register(reg({ ...own, idempotency_key: crypto.randomUUID() }));
const hijack = await register(reg({ ...own, idempotency_key: crypto.randomUUID(), student_name: "Someone Else", email: "other@example.com" }));
ok(hijack.error === "duplicate" && !hijack.reference, "same phone, another email, no reference: refused, no reference leaked");
const both = await register(reg({ ...own, idempotency_key: crypto.randomUUID(), student_name: "Someone Else" }));
ok(both.error === "duplicate" && !both.reference, "same phone AND same email, no reference: refused, no reference leaked");
ok((await register(reg({ ...own, idempotency_key: crypto.randomUUID(), email: "other@example.com", prior_reference: "AST27-ZZZZZZ" }))).error === "duplicate", "a wrong reference is refused");
ok((await one("select student_name from public.registrations where reference=$1", [o1.reference])).student_name === "Test Person", "the first student's details are untouched");
const edit = await register(reg({ ...own, idempotency_key: crypto.randomUUID(), email: "new@example.com", prior_reference: o1.reference.toLowerCase() }));
ok(edit.ok && edit.resubmitted && edit.reference === o1.reference, "with its reference, even the email can be corrected (Back from the pay step)");

console.log("\n# UPI QR: send the UTR from an Unpaid registration, an admin verifies");
const pay = (ref, phone, utr, upi = "anu@okaxis", name = "Anu Test") => server(async () => (await one("select public.submit_upi_payment($1,$2,$3,$4,$5) r", [ref, phone, utr, upi, name])).r);
ok((await pay(a.reference, "9999999999", "123456789012")).error === "not_found", "wrong phone cannot pay");
ok((await pay(a.reference, "9000000001", "12")).error === "invalid_utr", "bad UTR");
ok((await pay(a.reference, "9000000001", "123456789012", "no-at-sign")).error === "invalid_upi", "bad payer UPI id");
ok((await pay(a.reference, "9000000001", "123456789012", "anu@okaxis", "A")).error === "invalid_payer", "bad payer name");
const p1 = await pay(a.reference, "9000000001", "123456789012");
ok(p1.ok && p1.status === "payment_submitted", "UTR sent from an Unpaid registration: Awaiting verification");
const sub = await one("select status, payment_method, payment_provider, payment_mode, utr, payer_upi_id, payer_name, paid_at from public.registrations where reference=$1", [a.reference]);
ok(sub.payment_method === "upi_qr" && sub.payment_provider === "upi_qr" && sub.payment_mode === "upi" && sub.utr === "123456789012" && sub.payer_upi_id === "anu@okaxis" && sub.payer_name === "Anu Test" && sub.paid_at, "UTR, payer and time stored on the row");
ok((await pay(a.reference, "9000000001", "123456789012")).ok, "sending it again is harmless");
ok((await pay(r2.reference, "9876543202", "123456789012")).error === "utr_used", "UTR reuse blocked");
ok((await server(async () => (await one("select public.set_payment_screenshot($1, 'x/y.png') r", [p1.id])).r)) === true, "screenshot path set once");
ok((await pay(r2.reference, "9876543202", "999988887777")).ok, "a registration of a full program can still send its UTR (the admin decides; no seat is held)");

console.log("\n# lookup + rate limit");
const look = (ref, phone) => server(async () => (await one("select public.lookup_registration($1,$2) r", [ref, phone])).r);
ok((await look(a.reference.toLowerCase(), "9000000001")).status === "payment_submitted", "lookup needs reference + phone");
ok((await look(a.reference, "9000000003")).error === "not_found", "wrong phone -> not_found");
let rl; for (let i = 0; i < 12; i++) rl = await look("AST27-AAAAAA", "9000000004");
ok(rl.error === "rate_limited", "lookup rate-limited per phone");
ok((await server(async () => { for (let i = 0; i < 5; i++) await db.query("select public.rate_limit('login-fail:x', 5, 900)"); return (await one("select public.rate_limit('login-fail:x', 5, 900, true) r")).r; })) === false, "login lockout after 5 failures");

console.log("\n# admins");
const ids = { sa: "11111111-1111-1111-1111-111111111111", co: "22222222-2222-2222-2222-222222222222", vi: "33333333-3333-3333-3333-333333333333", off: "44444444-4444-4444-4444-444444444444" };
await db.query(`insert into auth.users values ($1,'sa@x.in'),($2,'co@x.in'),($3,'vi@x.in'),($4,'off@x.in')`, Object.values(ids));
await db.query(`insert into public.admins (user_id, full_name, role, program_slugs, is_active) values
  ($1,'Super','super_admin',null,true), ($2,'Coord','coordinator',array['test-other'],true), ($3,'View','viewer',null,true), ($4,'Gone','super_admin',null,false)`, Object.values(ids));
const asAdmin = (who, sql, params) => server(async () => (await one(sql, params)).r, { "x-astra-actor": ids[who], "x-astra-actor-email": `${who}@x.in`, "x-astra-ip": "198.51.100.7" });
const review = (who, approve, reason = null) => asAdmin(who, "select public.admin_review_payment($1,$2,$3) r", [p1.id, approve, reason]);
ok((await review("vi", true)).error === "forbidden", "viewer cannot approve");
ok((await review("co", true)).error === "forbidden", "coordinator cannot act on another program");
ok((await review("off", true)).error === "forbidden", "deactivated admin cannot act");
ok((await server(async () => (await one("select public.admin_review_payment($1,true,null) r", [p1.id])).r)).error === "forbidden", "no actor header -> forbidden");
ok((await review("sa", false)).error === "reason_required", "reject needs a reason");
ok((await review("sa", true)).ok, "super_admin approves");
ok((await review("sa", true)).error === "already_reviewed", "cannot approve twice");
const r2row = await one("select id from public.registrations where reference=$1", [r2.reference]);
ok((await asAdmin("sa", "select public.admin_review_payment($1,true,null) r", [r2row.id])).error === "sold_out", "approving a payment for a full program is refused (never oversell)");
ok((await look(a.reference, "9000000001")).status === "confirmed", "participant sees confirmed");
const audit = await one("select actor, action, ip, before->>'status' b, after->>'status' a from public.audit_log where action='payment.approve'");
ok(audit?.actor === ids.sa && audit.b === "payment_submitted" && audit.a === "confirmed" && audit.ip === "198.51.100.7", "audit: actor, before/after, ip");
const coId = (await one("select id from public.registrations where phone='9700000008'")).id;
ok((await asAdmin("co", "select public.admin_set_status($1,'cancelled','test') r", [coId])).ok, "coordinator acts on own program");
ok((await asAdmin("vi", "select public.admin_check_in($1, false) r", [[p1.id]])).error === "forbidden", "viewer cannot check in");
ok((await asAdmin("sa", "select public.admin_check_in($1, false) r", [[p1.id]])).count === 1, "check-in confirmed registration");
ok((await asAdmin("co", "select public.admin_merge_colleges(array['test college'], 'Test College, Kozhikode') r")).error === "forbidden", "coordinator cannot merge colleges");
const merged = await asAdmin("sa", "select public.admin_merge_colleges(array['test college'], 'Test College, Kozhikode') r");
ok(merged.ok && merged.count > 0 && (await one("select count(*)::int c from public.audit_log where action='college.merge'")).c === merged.count, "merge = bulk UPDATE, one audit row per registration");
const dash = await asAdmin("sa", "select public.admin_dashboard(null) r");
ok(dash.totals.confirmed === 2 && dash.revenue.confirmed_paise === 60000 && dash.programs.length === 22, "dashboard totals and revenue (19 programs + 3 test fixtures, nothing hard-coded)");
ok((await asAdmin("co", "select public.admin_dashboard($1) r", [["test-other"]])).programs.length === 1, "dashboard scoped by program_slugs");

console.log("\n# colleges: list, link, typed name");
{
  await db.exec(`insert into public.colleges (aishe_code, name, district, is_active) values
    ('C-900001', 'Christ College', 'Idukki', true), ('C-900002', 'Christ College', 'Thiruvananthapuram', true), ('C-900003', 'Closed College', 'Kollam', false);`);
  const cid = async (code) => (await one("select id from public.colleges where aishe_code=$1", [code])).id;
  const c1 = await cid("C-900001"), c2 = await cid("C-900002"), off = await cid("C-900003");
  for (const role of ["anon", "authenticated"]) await as(role, {}, async () => {
    const r = await tryq("select aishe_code from public.colleges order by 1");
    ok(r.rows?.length === 2 && !r.rows.some((x) => x.aishe_code === "C-900003"), `${role}: reads active colleges only`);
    ok(!!(await tryq("insert into public.colleges (name) values ('Hacked')")).err && !!(await tryq("update public.colleges set name='Hacked'")).err && !!(await tryq("delete from public.colleges")).err, `${role}: cannot write colleges`);
  });
  const who = { "x-astra-ip": "203.0.113.77" };
  const send = (over) => { const { college_name: _, ...b } = reg({ program_slug: "test-other", ...over }); return server(async () => (await one("select public.create_registration($1::jsonb) r", [JSON.stringify(b)])).r, who); };
  const rowOf = (ref) => one("select college_id, college_other, college_name from public.registrations where reference=$1", [ref]);
  const a1 = await send({ phone: "9400000001", college_id: c1, college_name: undefined });
  let r = await rowOf(a1.reference);
  ok(a1.ok && r.college_id === c1 && r.college_other === null && r.college_name === "Christ College", "college_id: linked, the name read from the table");
  const fake = await register(reg({ phone: "9400000002", program_slug: "test-other", college_id: c2, college_name: "Fake Name" }));
  ok(fake.ok && (await rowOf(fake.reference)).college_name === "Christ College", "a name sent with an id is ignored");
  const t = await send({ phone: "9400000003", college_other: "  New   Typed College " });
  r = await rowOf(t.reference);
  ok(t.ok && r.college_id === null && r.college_other === "New Typed College" && r.college_name === "New Typed College", "college_other: trimmed and saved");
  const bad = [{ college_id: off }, { college_id: 999999 }, { college_id: "1; drop" }, { college_id: c1, college_other: "Both Given" }, { college_other: "ab" }, { college_other: "x".repeat(121) }, {}];
  const codes = [];
  for (const [i, b] of bad.entries()) codes.push((await send({ phone: `940000001${i}`, ...b })).error);
  ok(codes.every((c) => c === "invalid_college"), `inactive, unknown, malformed, both, too short, too long, none: refused (${codes.join(", ")})`);
  const old = await register(reg({ phone: "9400000004", program_slug: "test-other", college_name: "Old Site Text" }));
  r = await rowOf(old.reference);
  ok(old.ok && r.college_name === "Old Site Text" && r.college_id === null && r.college_other === null, "the site before this change (college_name text) still registers");
  const again = await send({ phone: "9400000001", college_other: "Changed My Mind", prior_reference: a1.reference });
  r = await rowOf(a1.reference);
  ok(again.resubmitted && r.college_id === null && r.college_other === "Changed My Mind", "editing from listed to typed clears the link");
  await send({ phone: "9400000001", college_id: c1, prior_reference: a1.reference });
  r = await rowOf(a1.reference);
  ok(r.college_id === c1 && r.college_other === null, "and back again");
  ok(!!(await tryq("update public.registrations set college_other='Both Now' where reference=$1", [a1.reference])).err, "constraint: never both");
  ok(!!(await tryq("delete from public.colleges where id=$1", [c1])).err, "a college in use cannot be deleted");
  const m = await asAdmin("sa", "select public.admin_merge_colleges(array['christ college','new typed college'], 'Merged College') r");
  ok(m.count === 1 && (await rowOf(t.reference)).college_other === "Merged College" && (await rowOf(a1.reference)).college_name === "Christ College", "merge renames typed names, never a linked college");
  const top = (await asAdmin("sa", "select public.admin_dashboard(array['test-other']) r")).top_colleges.filter((x) => x.name === "Christ College");
  ok(top.length === 2 && new Set(top.map((x) => x.district)).size === 2, "dashboard counts two same-named colleges apart");
  await db.exec("delete from public.registrations where phone like '94000000%'; delete from public.colleges;");

  // The import script against this database (a small stand-in for the Supabase client).
  const client = { from: () => ({
    select(cols) { const q = { not: () => q, order: () => q, range: async (from, to) => ({ data: (await db.query(`select ${cols} from public.colleges where aishe_code is not null order by id limit ${Math.min(1000, to - from + 1)} offset ${from}`)).rows }) }; return q; },
    async upsert(part) {
      const cols = Object.keys(part[0]);
      try {
        await db.query(`insert into public.colleges (${cols}) select ${cols} from jsonb_populate_recordset(null::public.colleges, $1::jsonb)
          on conflict (aishe_code) do update set ${cols.map((c) => `${c} = excluded.${c}`)}`, [JSON.stringify(part)]);
        return {};
      } catch (e) { return { error: { code: e.code, message: e.message } }; }
    } }) };
  const file = process.env.COLLEGES_CSV;
  if (!file) console.log("  SKIP the full import (set COLLEGES_CSV to the path of kerala-colleges.csv)");
  else {
    const rows = readColleges(fs.readFileSync(file, "utf8"));
    ok(rows.length === 1737, `CSV holds 1737 colleges (${rows.length})`);
    const count = async () => (await one("select count(*)::int c from public.colleges")).c;
    const dry = await runImport(client, rows);
    ok(dry.toInsert === 1737 && (await count()) === 0, "preview writes nothing");
    const first = await runImport(client, rows, { apply: true });
    ok(first.inserted === 1737 && (await count()) === 1737, `first run inserts ${first.inserted}`);
    await db.exec("update public.colleges set aliases = '{DBC Mampetta}', is_active = false, district = 'Wrong' where aishe_code = 'C-48435'");
    const second = await runImport(client, rows, { apply: true });
    const dbc = await one("select * from public.colleges where aishe_code = 'C-48435'");
    ok(second.inserted === 0 && second.updated === 1 && second.skipped === 1736 && (await count()) === 1737, `second run: ${second.updated} updated, ${second.skipped} skipped`);
    ok(dbc.district === "Kozhikode" && dbc.aliases[0] === "DBC Mampetta" && dbc.is_active === false, "aliases and is_active set in the database are kept");
    const all = (await db.query("select id, name, district, aliases from public.colleges")).rows;
    const find = (q) => searchColleges(indexColleges(all), q);
    ok(find("don bosco").results.some((c) => c.name.includes("Mampetta")), "full list: don bosco shows Mampetta");
    ok(find("mampetta").results[0].name.includes("Don Bosco") && find("mampetta").results.some((c) => c.name.includes("Mampatta")), "full list: mampetta finds Mampetta, then Mampatta");
    ok(find("kmct").results.length === 8 && find("kmct").results.every((c) => /^kmct/i.test(c.name)), `full list: kmct shows 8 of ${find("kmct").total}`);
    const idx = indexColleges(all), t0 = performance.now();
    for (let i = 0; i < 20; i++) searchColleges(idx, "goverment colege");
    console.log(`  full-list search with typing mistakes: ${((performance.now() - t0) / 20).toFixed(1)} ms; mampetta -> ${find("mampetta").results.map((c) => c.name).join(" | ")}`);
  }
}

console.log("\n# Razorpay (next to the UPI QR): order, payment, repeats");
{
  const ip = { "x-astra-ip": "203.0.113.50" };
  const order = (ref, phone, id, amt) => server(async () => (await one("select public.set_gateway_order($1,$2,$3,$4) r", [ref, phone, id, amt])).r, ip);
  const payable = (ref, phone) => server(async () => (await one("select public.get_payable_registration($1,$2) r", [ref, phone])).r, ip);
  const confirm = (orderId, receipt, payId, amt, mode = "upi") => server(async () => (await one("select public.confirm_gateway_payment($1,$2,$3,$4,$5) r", [orderId, receipt, payId, amt, mode])).r, ip);
  const g1 = await register(reg({ phone: "9500000001", program_slug: "test-other" }));
  ok(g1.ok && g1.status === "pending_payment", "a new Unpaid registration");
  const pb = await payable(g1.reference, "9500000001");
  ok(pb.ok && pb.amount_paise === 10000 && pb.status === "pending_payment" && pb.is_test === false, "the fee for the order comes from the database");
  ok((await payable(g1.reference, "9999999999")).error === "not_found", "wrong phone cannot read it");
  ok((await order(g1.reference, "9999999999", "order_GGGGGGGG1", 10000)).error === "not_found", "wrong phone cannot create an order");
  ok((await order(g1.reference, "9500000001", "order_GGGGGGGG1", 1)).error === "invalid", "order amount must equal the fee from the database");
  ok((await order(g1.reference, "9500000001", "bad", 10000)).error === "invalid", "order id format checked");
  ok((await order(g1.reference, "9500000001", "order_GGGGGGGG1", 10000)).ok, "order stored");
  ok((await order(g1.reference, "9500000001", "order_GGGGGGGG2", 10000)).ok, "retry: a new order replaces it");
  ok((await confirm("order_GGGGGGGG2", g1.reference, "pay_HHHHHHHH1", 500)).error === "amount_mismatch", "paid amount != fee: refused");
  const mm = await one("select status, admin_notes from public.registrations where reference=$1", [g1.reference]);
  ok(mm.status === "pending_payment" && /does not match/.test(mm.admin_notes), "mismatch: stays Unpaid, note for the admin");
  const c1 = await confirm("order_GGGGGGGG1", g1.reference, "pay_HHHHHHHH2", 10000, "upi");
  ok(c1.ok && c1.status === "confirmed", "payment of an older order of the same registration (found by receipt) = Paid");
  const pr = await one("select provider_payment_id, provider_order_id, payment_provider, payment_method, payment_mode, paid_at from public.registrations where reference=$1", [g1.reference]);
  ok(pr.provider_payment_id === "pay_HHHHHHHH2" && pr.provider_order_id === "order_GGGGGGGG1" && pr.payment_provider === "razorpay" && pr.payment_method === "gateway" && pr.payment_mode === "upi" && pr.paid_at, "payment ids, mode and time stored");
  ok((await confirm("order_GGGGGGGG1", g1.reference, "pay_HHHHHHHH2", 10000)).already === true, "same payment twice (webhook + checkout) = already done");
  const c3 = await confirm("order_GGGGGGGG2", g1.reference, "pay_HHHHHHHH3", 10000);
  ok(c3.ok && c3.already && /refund/.test((await one("select admin_notes from public.registrations where reference=$1", [g1.reference])).admin_notes), "a second payment for a Paid registration: kept Paid once, refund note");
  ok((await order(g1.reference, "9500000001", "order_GGGGGGGG3", 10000)).error === "already_paid", "no new order once Paid");
  ok((await confirm("order_ZZZZZZZZ9", "AST27-ZZZZZZ", "pay_JJJJJJJJ1", 10000)).error === "not_found", "unknown order -> not_found");
  // Opened Razorpay, then sent a UPI UTR as well, then the Razorpay payment lands (webhook).
  const g2 = await register(reg({ phone: "9500000002", program_slug: "test-other" }));
  ok((await order(g2.reference, "9500000002", "order_GGGGGGGG4", 10000)).ok, "second registration: order stored");
  const u2 = await server(async () => (await one("select public.submit_upi_payment($1,$2,$3,$4,$5) r", [g2.reference, "9500000002", "555566667777", "bee@okaxis", "Bee Test"])).r, ip);
  ok(u2.ok, "...then a UPI UTR sent too");
  ok((await order(g2.reference, "9500000002", "order_GGGGGGGG5", 10000)).error === "wrong_status", "no new Razorpay order while a UTR waits for an admin");
  const c4 = await confirm("order_GGGGGGGG4", g2.reference, "pay_HHHHHHHH4", 10000);
  const g2row = await one("select status, payment_provider, admin_notes from public.registrations where reference=$1", [g2.reference]);
  ok(c4.ok && g2row.status === "confirmed" && g2row.payment_provider === "razorpay" && /AFTER sending UPI UTR 555566667777/.test(g2row.admin_notes), "the Razorpay payment still counts; the admin is told to refund the UPI one");
  // A full program takes no Razorpay order (seats = paid). test-cap1 has 1 seat and r1 is Paid.
  const full = await register(reg({ phone: "9500000003", program_slug: "test-cap1" }));
  ok(full.error === "sold_out" || (await order(full.reference, "9500000003", "order_GGGGGGGG6", 10000)).error === "sold_out", "full program: no Razorpay order");
}

console.log("\n# TEST MODE (is_test rows)");
// photography is closed and its fee is a draft: a normal registration is refused ...
ok((await register(reg({ phone: "9600000001", program_slug: "photography" }))).error === "closed", "real flow: closed program refused");
// ... the server's test flag lets it through, same rules otherwise, row marked is_test
const t1 = await register(reg({ phone: "9600000001", program_slug: "photography", test: "true" }));
ok(t1.ok && t1.is_test === true && t1.amount_paise === 10000, "test flag: closed program accepted, is_test, draft fee charged");
ok((await register(reg({ phone: "9600000001", program_slug: "photography", test: "true", prior_reference: t1.reference }))).reference === t1.reference, "test mode keeps one registration per phone + program (resubmit)");
ok((await pay(t1.reference, "9600000001", "123456789013")).error === "wrong_status", "no UPI payment for a test row");
ok((await server(async () => (await one("select public.set_gateway_order($1,$2,$3,$4) r", [t1.reference, "9600000001", "order_TTTTTTTT1", 10000])).r)).error === "wrong_status", "no Razorpay order for a test row");
const tpay = (ref, phone, success) => server(async () => (await one("select public.submit_test_payment($1,$2,$3) r", [ref, phone, success])).r);
ok((await tpay(t1.reference, "9600000001", false)).error === "payment_failed", "simulated failure: nothing recorded");
ok((await one("select status from public.registrations where reference=$1", [t1.reference])).status === "pending_payment", "after failure it stays Unpaid");
const ts = await tpay(t1.reference, "9600000001", true);
ok(ts.ok && ts.status === "confirmed", "simulated success: Paid");
const trow = await one("select status, payment_method, payment_provider, is_test from public.registrations where reference=$1", [t1.reference]);
ok(trow.status === "confirmed" && trow.payment_method === "test" && trow.payment_provider === "test" && trow.is_test, "test payment columns stored");
ok((await tpay(r2.reference, "9876543202", true)).error === "not_found", "test payment refused on a real row");
ok(!!(await tryq("update public.registrations set payment_method='test' where reference=$1", [a.reference])).err, "constraint: a real row can never carry a test payment");
const team = await register(reg({ phone: "9600000002", program_slug: "face-painting", test: "true", team_name: "Painters", team_members: [{ name: "Member Two" }] }));
ok(team.ok, "test mode: team program with unconfirmed size accepted (size not enforced while NULL)");
const dReal = await asAdmin("sa", "select public.admin_dashboard(null) r");
const dAll = await asAdmin("sa", "select public.admin_dashboard(null, true) r");
ok(dReal.totals.all === dAll.totals.all - 2 && dReal.test_rows === 2 && dReal.revenue.confirmed_paise === dAll.revenue.confirmed_paise - 10000, `dashboard excludes test rows (real ${dReal.totals.all}, with test ${dAll.totals.all})`);
const realBefore = (await one("select count(*)::int c from public.registrations where not is_test")).c;
ok((await asAdmin("co", "select public.admin_delete_test_registrations() r")).error === "forbidden", "coordinator cannot delete test rows");
const del = await asAdmin("sa", "select public.admin_delete_test_registrations() r");
const after = await one("select count(*) filter (where is_test)::int t, count(*) filter (where not is_test)::int r from public.registrations");
ok(del.ok && del.count === 2 && after.t === 0 && after.r === realBefore, `delete test: ${del.count} test rows gone, ${after.r} real rows untouched`);
ok((await one("select count(*)::int c from public.audit_log where action in ('test.delete','test.delete_all')")).c === 3, "each deleted test row + the summary audited");

console.log("\n# audit log is append-only");
await server(async () => {
  ok(!!(await tryq("update public.audit_log set action='x'")).err, "server role cannot update audit_log");
  ok(!!(await tryq("delete from public.audit_log")).err, "server role cannot delete audit_log");
});
ok(!!(await tryq("delete from public.audit_log")).err, "even the owner cannot delete (trigger)");
ok(!!(await tryq("truncate public.audit_log")).err, "truncate blocked");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
