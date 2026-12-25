// Unit tests for the server-side switches. Run: npm run test:unit
// (node --conditions=react-server so the "server-only" guard resolves the way it does on the server)
import { isTestMode } from "../../lib/server/testMode.js";
import { readFilters, registrationsQuery, readAllRows, readCollegeRows } from "../../lib/server/adminQueries.js";
import { buildRegisterSchema, payActionSchema, paymentSchema, codeFor } from "../../lib/server/validate.js";
import { rowFor } from "../../lib/server/sheetsRow.js";
import { hmacOk, razorpay } from "../../lib/server/payments/razorpay.js";
import { signDevice, knownDevice, loginLimits } from "../../lib/server/session.js";
import { env } from "../../lib/server/env.js";
import crypto from "node:crypto";
import { indexColleges, normalise, searchColleges } from "../../lib/collegeSearch.js";
import { collegeOf, collegeWithDistrict } from "../../lib/collegeName.js";
import { readAllColleges } from "../../lib/server/colleges.js";
import { parseCsv, readColleges, planImport } from "../../scripts/import-colleges.mjs";
import { formFor } from "../../data/registration-forms.js";
import { programs } from "../../data/programs.js";

let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`  ${c ? "PASS" : "FAIL"} ${m}`); };

console.log("# test mode switch");
const warn = console.warn; let warned = 0; console.warn = () => warned++;
ok(isTestMode({ ASTRA_TEST_MODE: "true", NODE_ENV: "development" }) === true, "on: ASTRA_TEST_MODE=true + next dev");
ok(isTestMode({ ASTRA_TEST_MODE: "true", NODE_ENV: "production" }) === false, "IGNORED when NODE_ENV=production (npm start / any production build)");
ok(isTestMode({ ASTRA_TEST_MODE: "true", NODE_ENV: "development", VERCEL_ENV: "production" }) === false, "IGNORED on Vercel production even if NODE_ENV looked like dev");
ok(isTestMode({ ASTRA_TEST_MODE: "true", NODE_ENV: "production", VERCEL_ENV: "preview" }) === false, "IGNORED on a Vercel preview build (NODE_ENV=production)");
ok(warned === 1, `a production run with the flag logs ONE warning (got ${warned})`);
ok(isTestMode({ NODE_ENV: "development" }) === false, "off when the variable is missing");
ok(isTestMode({ ASTRA_TEST_MODE: "1", NODE_ENV: "development" }) === false, "only the exact value true turns it on");
console.warn = warn;

console.log("\n# admin list / export filters");
/** A fake query builder that records the calls. */
function fake() {
  const calls = [];
  const b = new Proxy({}, { get: (_, k) => (k === "calls" ? calls : (...args) => (calls.push([k, ...args]), b)) });
  return { from: () => b, calls };
}
const admin = { scope: null };
const run = (sp) => { const c = fake(); registrationsQuery(c, admin, readFilters(sp)); return c.calls; };
const has = (calls, name, ...args) => calls.some(([k, ...a]) => k === name && JSON.stringify(a) === JSON.stringify(args));
ok(has(run({ test: "hide" }), "eq", "is_test", false), "test=hide -> is_test = false (what the real CSV export uses)");
ok(has(run({ test: "only" }), "eq", "is_test", true), "test=only -> is_test = true (the separate test export)");
ok(!run({}).some(([k, col]) => k === "eq" && col === "is_test"), "default list shows both (test rows carry a TEST badge)");
ok(readFilters({ test: "bogus" }).test === "", "unknown test filter value ignored");

console.log("\n# CSV export and college counts read every registration");
{
  // 2500 registrations; every third is a test row. The fake server never returns more than `cap` rows.
  const table = Array.from({ length: 2500 }, (_, i) => ({ id: i, program_slug: i % 2 ? "photography" : "e-sports", is_test: i % 3 === 0 }));
  const capped = (cap, failAt = Infinity) => {
    const requests = [];
    const from = () => {
      let rows = table;
      const order = [];
      const q = {
        select: () => q,
        eq: (k, v) => ((rows = rows.filter((r) => r[k] === v)), q),
        in: (k, v) => ((rows = rows.filter((r) => v.includes(r[k]))), q),
        order: (k) => (order.push(k), q),
        range: async (a, b) => {
          requests.push({ from: a, order });
          return requests.length >= failAt ? { data: null, error: { code: "X" } } : { data: rows.slice(a, Math.min(b + 1, a + cap)), error: null };
        },
      };
      return q;
    };
    return { from, requests };
  };
  const exportRows = (c, a, sp) => readAllRows(() => registrationsQuery(c, a, readFilters(sp), { paged: false, select: "*" }));
  const sameIds = (got, want) => JSON.stringify(got.map((r) => r.id)) === JSON.stringify(want.map((r) => r.id));
  const scoped = { scope: ["photography"] };
  for (const cap of [1000, 400]) {
    let c = capped(cap);
    ok(sameIds((await exportRows(c, admin, {})).data, table), `export: all 2500 rows, once each, with a server limit of ${cap}`);
    ok(c.requests.every((r) => r.order.at(-1) === "id"), "export: every page is ordered, with the unique id last");
    c = capped(cap);
    ok(sameIds((await exportRows(c, scoped, { test: "hide" })).data, table.filter((r) => r.program_slug === "photography" && !r.is_test)), "export: filters and the admin's programs hold on every page");
    c = capped(cap);
    ok(sameIds((await readCollegeRows(c, admin)).data, table) && c.requests.every((r) => r.order.at(-1) === "id"), "colleges: all 2500 rows, in a fixed order");
    ok(sameIds((await readCollegeRows(capped(cap), scoped)).data, table.filter((r) => r.program_slug === "photography")), "colleges: only the admin's programs");
  }
  const broken = await exportRows(capped(1000, 2), admin, {});
  ok(broken.error && broken.data === null, "an error on a later page is an error, never a half-complete file");
  ok((await exportRows(capped(1000), { scope: [] }, {})).data.length === 0, "no matching rows: an empty list");
}

console.log("\n# registration validation knows every program (incl. the 4 added 2026-12-08)");
const body = (slug, more = {}) => ({
  idempotency_key: "3f1c2a8e-6b7d-4c1e-9a2b-5d6e7f8a9b0c",
  program_slug: slug,
  student_name: "Test Student",
  phone: "9876543210",
  email: "student@example.com",
  college_other: "Test College",
  student_id: "R123",
  course: "BCom",
  year: "2nd year",
  ...more,
});
for (const slug of ["reverse-marketing", "shark-tank", "best-social-worker", "marketing-game"]) {
  ok(programs.some((p) => p.id === slug), `${slug}: in data/programs.js (the API's slug check)`);
  ok(buildRegisterSchema(slug).safeParse(body(slug)).success, `${slug}: a valid individual entry passes`);
  ok(!buildRegisterSchema(slug).safeParse(body(slug, { team_members: [{ name: "Second Person" }] })).success, `${slug}: team members rejected (individual by default)`);
  ok(!buildRegisterSchema(slug).safeParse(body(slug, { extra: { alt_phone: "9876543211" } })).success, `${slug}: no extra fields accepted`);
  ok(!buildRegisterSchema(slug).safeParse(body(slug, { fee_paise: 0 })).success, `${slug}: a tampered price is rejected`);
}
ok(buildRegisterSchema("photography").safeParse(body("photography", { extra: {} })).success, "an existing program still validates as before");
ok(programs.every((p) => !(formFor(p.id).fields ?? []).some((f) => f.key === "alt_phone")), "no program asks for an alternative phone");
ok(buildRegisterSchema("e-sports").safeParse(body("e-sports", { extra: { game: "BGMI", entry_type: "Solo" } })).success, "e-sports keeps its own two questions");

console.log("\n# UPI QR payment form (UTR)");
const good = { reference: "ast27-abcdef", phone: "98765 43210", utr: "4123 4567 8901", payer_upi_id: "Anu@OkAxis", payer_name: "Anu Test" };
const pf = paymentSchema.safeParse(good);
ok(pf.success && pf.data.reference === "AST27-ABCDEF" && pf.data.utr === "412345678901" && pf.data.payer_upi_id === "anu@okaxis", "a valid UTR form passes and is normalised (spaces out, upper-case UTR, lower-case UPI id)");
const why = (over) => { const r = paymentSchema.safeParse({ ...good, ...over }); return r.success ? "ok" : codeFor(r.error); };
ok(why({ utr: "123" }) === "invalid_utr", "a short UTR is rejected");
ok(why({ utr: "12345678901!" }) === "invalid_utr", "a UTR with symbols is rejected");
ok(why({ payer_upi_id: "no-at-sign" }) === "invalid_upi", "a UPI id without @ is rejected");
ok(why({ payer_name: "A" }) === "invalid_payer", "a one-letter payer name is rejected");
ok(why({ phone: "12345" }) === "invalid_phone", "a bad phone is rejected");
ok(why({ reference: "AST27-0O1I1L" }) === "not_found", "a reference with look-alike characters is rejected");

console.log("\n# razorpay signatures");
const sig = (msg, key) => crypto.createHmac("sha256", key).update(msg).digest("hex");
ok(hmacOk("order_A1b2C3d4|pay_Z9y8X7w6", sig("order_A1b2C3d4|pay_Z9y8X7w6", "k1"), "k1"), "a correct checkout signature passes");
ok(!hmacOk("order_A1b2C3d4|pay_Z9y8X7w6", sig("order_A1b2C3d4|pay_Z9y8X7w6", "k2"), "k1"), "a signature made with another secret fails");
ok(!hmacOk("order_A1b2C3d4|pay_OTHER123", sig("order_A1b2C3d4|pay_Z9y8X7w6", "k1"), "k1"), "a signature for another payment fails");
ok(!hmacOk("x", "zz", "k1") && !hmacOk("x", sig("x", "k1"), ""), "junk signature or missing secret fails");
ok(hmacOk('{"event":"payment.captured"}', sig('{"event":"payment.captured"}', "wh"), "wh"), "webhook body signature passes");
ok(!hmacOk('{"event":"payment.captured" }', sig('{"event":"payment.captured"}', "wh"), "wh"), "a changed webhook body fails");

console.log("\n# razorpay: what counts as Paid (fake Razorpay and database, no network)");
{
  Object.assign(env, { razorpayKeyId: "rzp_test_UNITTEST00", razorpayKeySecret: "unit-test-secret-0000", razorpayWebhookSecret: "unit-test-hook" });
  const O = "order_A1b2C3d4", P = "pay_Z9y8X7w6";
  const good = { id: P, order_id: O, status: "captured", amount: 10000, currency: "INR", method: "upi", notes: { reference: "AST27-VVVVVV" } };
  // The database knows `stored` as the current order; any other order only matches by receipt.
  const world = (payment, { stored = O, receipt = "AST27-ABCDEF" } = {}) => {
    const calls = [];
    const client = { rpc: async (_, a) => (calls.push(a), { data: a.p_order_id === stored || a.p_receipt === "AST27-ABCDEF" ? { ok: true, reference: "AST27-ABCDEF", status: "confirmed" } : { ok: false, error: "not_found" } }) };
    const api = { payments: { fetch: async () => payment }, orders: { fetch: async (id) => ({ id, receipt }) } };
    return { calls, client, api };
  };
  const verify = async (over, opt, signature = sig(`${O}|${P}`, env.razorpayKeySecret)) => {
    const w = world({ ...good, ...over }, opt);
    return { ...(await razorpay.verifyCheckout(w.client, { orderId: O, paymentId: P, signature }, w.api)), calls: w.calls };
  };
  let r = await verify();
  ok(r.ok && r.status === "confirmed" && r.calls[0].p_amount === 10000, "captured INR payment is recorded with Razorpay's amount");
  r = await verify({}, {}, "a".repeat(64));
  ok(r.error === "bad_signature" && !r.calls.length, "a forged checkout signature never reaches the database");
  r = await verify({ status: "authorized" });
  ok(r.status === "processing" && !r.calls.length, "authorized but not captured: not Paid");
  r = await verify({ status: "failed" });
  ok(r.error === "not_paid" && !r.calls.length, "a failed payment: not Paid");
  r = await verify({ currency: "USD" });
  ok(r.error === "amount_mismatch" && !r.calls.length, "another currency: not Paid");
  r = await verify({ order_id: "order_OTHER123" });
  ok(r.error === "bad_signature" && !r.calls.length, "a payment of another order: refused");
  r = await verify({}, { stored: "order_NEWER999" });
  ok(r.ok && r.calls.length === 2 && r.calls[1].p_receipt === "AST27-ABCDEF", "an older order is matched by the receipt our server wrote");
  const hook = async (over, opt, event = "payment.captured", secret = env.razorpayWebhookSecret) => {
    const w = world(null, opt);
    const raw = JSON.stringify({ event, payload: { payment: { entity: { ...good, ...over } } } });
    return { ...(await razorpay.handleWebhook(w.client, raw, sig(raw, secret), w.api)), calls: w.calls };
  };
  r = await hook();
  ok(r.status === 200 && r.paidReference === "AST27-ABCDEF", "webhook: a captured payment is recorded");
  r = await hook({}, {}, "payment.captured", "wrong");
  ok(r.status === 400 && !r.calls.length, "webhook: a wrong signature is refused");
  r = await hook({ status: "authorized" });
  ok(r.body.ignored && !r.calls.length, "webhook: not captured is ignored");
  r = await hook({ currency: "USD" });
  ok(r.body.ignored && !r.calls.length, "webhook: another currency is ignored");
  r = await hook({}, { stored: "order_NEWER999", receipt: "AST27-QQQQQQ" });
  ok(!r.paidReference && r.calls.every((c) => c.p_receipt !== "AST27-VVVVVV"), "webhook: a reference in the browser's notes never picks the registration");
}

console.log("\n# editing a saved registration");
{
  const body = { idempotency_key: crypto.randomUUID(), program_slug: "photography", student_name: "Asha K", phone: "9876543210", email: "a@example.com", college_other: "Test College", course: "BCA", year: "2" };
  const s = buildRegisterSchema("photography");
  ok(s.safeParse(body).success, "a new registration needs no reference");
  ok(s.safeParse({ ...body, prior_reference: "ast27-abcdef" }).data?.prior_reference === "AST27-ABCDEF", "an edit carries its reference");
  ok(!s.safeParse({ ...body, prior_reference: "x' or 1=1" }).success, "a malformed reference is rejected");
}

console.log("\n# college: exactly one of college_id / college_other");
{
  const { college_other: _, ...none } = body("photography");
  const code = (more) => { const r = buildRegisterSchema("photography").safeParse({ ...none, ...more }); return r.success ? "ok" : codeFor(r.error); };
  ok(code({ college_id: 12 }) === "ok", "a college id passes");
  ok(code({ college_other: "  Some   New College " }) === "ok", "a typed college passes");
  ok(code({}) === "invalid_college", "neither is rejected");
  ok(code({ college_id: 12, college_other: "Some College" }) === "invalid_college", "both are rejected");
  ok(["12", 0, -1, 1.5, null].every((v) => code({ college_id: v }) === "invalid_college"), "a malformed id is rejected");
  ok(code({ college_other: " ab " }) === "invalid_college" && code({ college_other: "x".repeat(121) }) === "invalid_college", "typed: 3 to 120 characters after trimming");
  ok(code({ college_other: "abc" }) === "ok" && code({ college_other: "x".repeat(120) }) === "ok", "typed: 3 and 120 pass");
  ok(code({ college_other: "<b>College</b>" }) === "invalid_college", "typed: no html");
  ok(code({ college_id: 12, college_name: "Fake Name" }) === "unknown_field", "a college name from the browser is rejected");
}

console.log("\n# college search");
{
  // Real rows of the AISHE list.
  const rows = [
    ["Don Bosco Arts & Science College, Angadikkadavu", "Kannur"], ["Don Bosco College, Kottiyam", "Kollam"],
    ["Don Bosco College, Mampetta, Mukkam, Thamarassery", "Kozhikode"], ["Don Bosco College, Mannuthy", "Thrissur"],
    ["KMCT College of Nursing, Mampatta, Kozhikkode", "Kozhikode"], ["KMCT Dental College, Mampatta, Kozhikkode", "Kozhikode"],
    ["MES Mampad College (Autonomous)", "Malappuram"], ["Christ College", "Idukki"], ["Christ College", "Thiruvananthapuram"],
    ["St. Joseph's College (Autonomous), Devagiri", "Kozhikode"], ["Government College of Nursing", "Alappuzha"],
  ].map(([name, district], i) => ({ id: i + 1, name, district }));
  rows[6].aliases = ["Mampad Kovilakam"];
  const index = indexColleges(rows);
  const find = (q) => searchColleges(index, q).results.map((c) => c.name);
  ok(find("don bosco").length === 4 && find("don bosco").includes(rows[2].name), "don bosco finds Mampetta");
  ok(find("mampetta")[0] === rows[2].name && find("mampetta").length === 3, "mampetta: the exact one first, then the two spelled Mampatta");
  ok(find("mampatta").slice(-1)[0] === rows[2].name, "mampatta also finds Mampetta");
  ok(find("DON-BOSCO, mampetta!")[0] === rows[2].name, "case and punctuation ignored");
  ok(find("st josephs")[0] === rows[9].name && find("st. joseph's")[0] === rows[9].name, "apostrophes and dots ignored");
  ok(find("d").length === 0 && find("do").length > 0 && find(" . d").length === 0, "from 2 characters");
  ok(find("christ college").length === 2, "two colleges with one name are both kept");
  ok(find("idukki")[0] === "Christ College" && find("kovilakam")[0] === rows[6].name, "district and aliases are searched");
  ok(find("nursing")[0].includes("Nursing") && find("zzzzqq").length === 0, "a word in the name; nonsense finds nothing");
  const order = searchColleges(indexColleges([{ id: 1, name: "Marian Hall", district: "Kannur" }, { id: 2, name: "St Kannur College", district: "X" }, { id: 3, name: "Kannur College", district: "X" }, { id: 4, name: "Kanner Hall", district: "X" }]), "kannur").results.map((c) => c.id);
  ok(JSON.stringify(order) === "[3,2,1,4]", "order: name start, word start, other match, close spelling");
  const many = searchColleges(indexColleges(Array.from({ length: 30 }, (_, i) => ({ id: i, name: `KMCT ${i}`, district: "X" }))), "kmct");
  ok(many.results.length === 8 && many.total === 30, "at most 8 shown, the total is known");
  ok(normalise("M.E.S. College") === "mes college", "initials with dots");
}

console.log("\n# college shown to admins, list paging, CSV");
{
  ok(collegeOf({ college: { name: "A" }, college_other: "B", college_name: "C" }) === "A" && collegeOf({ college: null, college_other: "B", college_name: "C" }) === "B" && collegeOf({ college_name: "C" }) === "C", "linked name, else typed, else the old text");
  ok(collegeWithDistrict({ college: { name: "Christ College", district: "Idukki" } }) === "Christ College (Idukki)", "the district tells same-named colleges apart");
  const all = Array.from({ length: 1737 }, (_, i) => ({ id: i + 1 }));
  for (const cap of [1000, 400]) {
    const q = { from: () => q, select: () => q, eq: () => q, order: () => q, range: async (a, b) => ({ data: all.slice(a, Math.min(b + 1, a + cap)) }) };
    ok((await readAllColleges(q)).length === 1737, `all 1737 rows with a server limit of ${cap}`);
  }
  ok(JSON.stringify(parseCsv('a,"b, ""c"""\r\nd,\r\n')) === JSON.stringify([["a", 'b, "c"'], ["d", ""]]), "CSV quotes, commas, CRLF");
  const head = "aishe_code,name,district,university,college_type,aliases\n";
  const csv = readColleges(head + "C-1,St Teresa\u0092S Trust,Thrissur,U,T,\nC-2,Christ College,Idukki,U,T,\nC-3,Christ College,Kollam,U,T,\n");
  ok(csv[0].name === "St Teresa'S Trust" && csv.length === 3, "a broken apostrophe is repaired; same names are kept apart");
  const plan = planImport(csv, [{ ...csv[0] }, { ...csv[1], district: "Old" }, { aishe_code: "C-9", name: "Extra" }]);
  ok(plan.insert.length === 1 && plan.update.length === 1 && plan.skipped === 1 && plan.onlyInDb === 1, "insert / update / skip counted");
  ok(!("aliases" in plan.update[0]) && !("is_active" in plan.update[0]), "an update never carries aliases or is_active");
  let threw = 0;
  for (const bad of ["C-1,A B,,,,\nC-1,C D,,,,\n", "X,A B,,,,\n", "C-1,A B\n", 'C-1,"A B']) try { readColleges(head + bad); } catch { threw++; }
  ok(threw === 4, "a repeated code, bad code, short row or cut-off file stops the import");
}

console.log("\n# payment actions");
const pa = (b) => payActionSchema.safeParse(b).success;
ok(pa({ action: "order", reference: "AST27-ABCDEF", phone: "9876543210" }), "Razorpay order action ok");
ok(!pa({ action: "order", reference: "AST27-ABCDEF", phone: "9876543210", amount: 100 }), "an amount from the browser is rejected (the fee comes from the database)");
ok(pa({ action: "verify", reference: "ast27-abcdef", orderId: "order_A1b2C3d4", paymentId: "pay_Z9y8X7w6", signature: "a".repeat(64) }), "verify action ok");
ok(!pa({ action: "verify", reference: "AST27-ABCDEF", orderId: "order_A1b2C3d4", paymentId: "pay_Z9y8X7w6" }), "verify without a signature rejected");
ok(!pa({ action: "verify", reference: "AST27-ABCDEF", orderId: "order_A1b2C3d4", paymentId: "pay_Z9y8X7w6", signature: "zz" }), "a malformed signature rejected");
ok(!pa({ action: "cash", reference: "AST27-ABCDEF", phone: "12345" }), "bad phone rejected");
ok(!pa({ action: "refund", reference: "AST27-ABCDEF" }), "unknown action rejected");

ok(pa({ action: "cash", reference: "AST27-ABCDEF", phone: "9876543210" }), "cash action ok");
ok(pa({ action: "pass", reference: "AST27-ABCDEF", phone: "+91 98765 43210" }), "pass (auto-refresh) action ok");
ok(!pa({ action: "cash", reference: "AST27-ABCDEF", phone: "9876543210", status: "confirmed" }), "cash action cannot carry a status");
ok(!pa({ action: "cash", reference: "AST27-ABCDEF" }), "cash action needs the phone");

console.log("\n# google sheets backup row");
const reg = {
  reference: "AST27-ABCDEF", student_name: "Asha K", phone: "9876543210", program_name: "Photography", status: "confirmed",
  payment_method: "cash", payment_provider: "cash", payment_mode: "cash", amount_paise: 15000, college_name: "Don Bosco College",
  course: "BCA", year: "2", team_name: "Pixels", team_members: [{ name: "Ravi M", phone: "9876543211" }, { name: "Neha P" }], is_test: false,
};
const row = rowFor(reg, "Paid cash");
ok(row.length === 14, "a row has the 14 header columns");
ok(row[1] === "Paid cash" && row[2] === "AST27-ABCDEF" && row[3] === "Asha K" && row[4] === "9876543210", "event, reference, name, phone in order");
ok(row[6] === "Paid" && row[7] === "Cash at desk" && row[8] === "150.00", "paid / payment way / amount");
ok(row[13] === "Ravi M 9876543211; Neha P", "team members joined");
ok(rowFor({ ...reg, status: "pending_payment", payment_method: null, payment_provider: null }, "Registered")[6] === "Unpaid", "unpaid shows Unpaid");
ok(rowFor({ ...reg, status: "confirmed", payment_method: "gateway", payment_provider: "razorpay", payment_mode: "upi" }, "Paid online")[7] === "Online (Razorpay, upi)", "an old Razorpay payment is still named");
ok(rowFor({ ...reg, status: "confirmed", payment_method: "upi_qr", payment_provider: "upi_qr", payment_mode: "upi" }, "Verified")[7] === "UPI QR", "a verified UPI QR payment named");
ok(rowFor({ ...reg, status: "payment_submitted", payment_method: "upi_qr", payment_provider: "upi_qr", payment_mode: "upi" }, "UPI payment submitted")[7] === "UPI QR (awaiting verification)", "a UPI QR payment waiting for an admin says so");
ok(!JSON.stringify(row).includes("@"), "no email in the backup row");

console.log("\n# admin login: a stranger cannot lock an admin out");
{
  const had = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_SECRET_KEY ??= "unit-test-only";
  const cookie = await signDevice("admin@example.com");
  const id = await knownDevice(cookie, "admin@example.com");
  ok(Boolean(id), "a device that signed in before is known");
  ok((await knownDevice(cookie, "other@example.com")) === null, "not for another email");
  ok((await knownDevice(`${crypto.randomUUID()}.${cookie.split(".")[1]}`, "admin@example.com")) === null, "a changed device id is refused");
  ok((await knownDevice(undefined, "admin@example.com")) === null && (await knownDevice("junk", "admin@example.com")) === null, "no cookie / junk: unknown");
  ok((await knownDevice(await signDevice("admin@example.com", id), "admin@example.com")) === id, "signing in again keeps the same device");
  const mine = loginLimits({ ip: "1.1.1.1", email: "admin@example.com", device: id }).map((l) => l.bucket);
  const same = loginLimits({ ip: "1.1.1.1", email: "admin@example.com", device: null }).map((l) => l.bucket);
  const far = loginLimits({ ip: "2.2.2.2", email: "admin@example.com", device: null });
  ok(!mine.some((b) => same.includes(b)), "a stranger on the same Wi-Fi does not use up the admin's own tries");
  ok(far[0].max === 5 && far[0].bucket !== same[0] && far[1].bucket === same[1], "strangers: 5 per network, one shared total per email");
  if (had === undefined) delete process.env.SUPABASE_SECRET_KEY;
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
