// Unit tests for the server-side switches. Run: npm run test:unit
// (node --conditions=react-server so the "server-only" guard resolves the way it does on the server)
import { isTestMode } from "../../lib/server/testMode.js";
import { readFilters, registrationsQuery } from "../../lib/server/adminQueries.js";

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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
