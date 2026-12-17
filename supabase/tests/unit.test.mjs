// Unit tests for the server-side switches. Run: npm run test:unit
// (node --conditions=react-server so the "server-only" guard resolves the way it does on the server)
import { isTestMode } from "../../lib/server/testMode.js";
import { readFilters, registrationsQuery } from "../../lib/server/adminQueries.js";
import { buildRegisterSchema, payActionSchema, paymentSchema, codeFor } from "../../lib/server/validate.js";
import { rowFor } from "../../lib/server/sheetsRow.js";
import { hmacOk } from "../../lib/server/payments/razorpay.js";
import crypto from "node:crypto";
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

console.log("\n# registration validation knows every program (incl. the 4 added 2026-12-08)");
const body = (slug, more = {}) => ({
  idempotency_key: "3f1c2a8e-6b7d-4c1e-9a2b-5d6e7f8a9b0c",
  program_slug: slug,
  student_name: "Test Student",
  phone: "9876543210",
  email: "student@example.com",
  college_name: "Test College",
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
ok(buildRegisterSchema("photography").safeParse(body("photography", { extra: { alt_phone: "" } })).success, "an existing program still validates as before");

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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
