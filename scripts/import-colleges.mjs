/**
 * Import the Kerala college list (AISHE) into public.colleges, matched by aishe_code.
 *
 *   npm run import:colleges -- "C:/path/to/kerala-colleges.csv"            preview: writes NOTHING
 *   npm run import:colleges -- "C:/path/to/kerala-colleges.csv" --apply    really write
 *
 * Safe to run again: unchanged rows are skipped. On a college already in the database only name,
 * district, university and college_type are updated; aliases and is_active are never touched.
 * Colleges missing from the CSV are left alone. Needs SUPABASE_URL and SUPABASE_SECRET_KEY (.env.local).
 * --expect=N: how many colleges the CSV must hold (default 1737), so a cut-off file is never imported.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const COLUMNS = ["aishe_code", "name", "district", "university", "college_type", "aliases"];
const UPDATED = ["name", "district", "university", "college_type"]; // never aliases / is_active
const READ = 1000; // Supabase returns at most 1000 rows per request
const WRITE = 500;

/** Small CSV reader: quoted cells, "" inside quotes, CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (quoted) throw new Error("The CSV ends inside a quoted cell: the file looks cut off.");
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

// Old Windows quote marks saved as control characters (one name in the AISHE file has one).
const clean = (v) =>
  String(v ?? "").replace(/[\u0091\u0092]/g, "'").replace(/[\u0093\u0094]/g, '"').replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim();

/** CSV text -> rows for the table. Throws on a wrong header, a missing or repeated code, or a bad name. */
export function readColleges(text) {
  const [head, ...body] = parseCsv(text);
  if (JSON.stringify(head) !== JSON.stringify(COLUMNS)) throw new Error(`Unexpected CSV columns: ${head?.join(", ")}`);
  const seen = new Set();
  return body.map((cells, i) => {
    const line = `CSV row ${i + 2}`;
    if (cells.length !== COLUMNS.length) throw new Error(`${line}: ${cells.length} cells instead of ${COLUMNS.length}`);
    const r = Object.fromEntries(COLUMNS.map((k, j) => [k, clean(cells[j])]));
    if (!/^[A-Z]-\d{1,10}$/.test(r.aishe_code)) throw new Error(`${line}: bad aishe_code "${r.aishe_code}"`);
    if (seen.has(r.aishe_code)) throw new Error(`${line}: aishe_code ${r.aishe_code} is repeated`);
    seen.add(r.aishe_code);
    if (r.name.length < 2 || r.name.length > 160 || /[<>]/.test(r.name)) throw new Error(`${line}: bad name`);
    for (const k of ["district", "university", "college_type"]) r[k] ||= null;
    r.aliases = r.aliases.split(/[;|]/).map((a) => a.trim()).filter(Boolean);
    return r;
  });
}

/** Compare the CSV with the database: what to insert, update and skip. */
export function planImport(rows, existing) {
  const have = new Map(existing.map((e) => [e.aishe_code, e]));
  const plan = { insert: [], update: [], skipped: 0, onlyInDb: 0 };
  for (const r of rows) {
    const e = have.get(r.aishe_code);
    if (!e) plan.insert.push(r);
    else if (UPDATED.some((k) => (e[k] ?? null) !== r[k])) plan.update.push(Object.fromEntries(["aishe_code", ...UPDATED].map((k) => [k, r[k]])));
    else plan.skipped++;
    have.delete(r.aishe_code);
  }
  plan.onlyInDb = have.size;
  return plan;
}

export async function runImport(client, rows, { apply = false } = {}) {
  const existing = [];
  for (;;) {
    const { data, error } = await client.from("colleges").select(["id", "aishe_code", ...UPDATED].join(", ")).not("aishe_code", "is", null)
      .order("id").range(existing.length, existing.length + READ - 1);
    if (error) throw new Error(`Could not read colleges (${error.code || "network"}). Is migration 015 applied?`);
    if (!data.length) break;
    existing.push(...data);
  }
  const plan = planImport(rows, existing);
  const done = { inserted: 0, updated: 0, skipped: plan.skipped, onlyInDb: plan.onlyInDb, toInsert: plan.insert.length, toUpdate: plan.update.length };
  if (!apply) return done;
  for (const [key, list] of [["inserted", plan.insert], ["updated", plan.update]]) {
    for (let i = 0; i < list.length; i += WRITE) {
      const part = list.slice(i, i + WRITE);
      const { error } = await client.from("colleges").upsert(part, { onConflict: "aishe_code" });
      if (error) throw new Error(`Stopped after ${done.inserted} inserted, ${done.updated} updated (${error.code || "network"}). It is safe to run again.`);
      done[key] += part.length;
    }
  }
  return done;
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const expect = Number(args.find((a) => a.startsWith("--expect="))?.slice(9) ?? 1737);
  const file = args.find((a) => !a.startsWith("--")) ?? "college names/kerala-colleges.csv";
  if (!fs.existsSync(file)) throw new Error(`CSV not found: ${file}`);
  const rows = readColleges(fs.readFileSync(file, "utf8"));
  console.log(`CSV: ${rows.length} colleges (expected ${expect})`);
  if (rows.length !== expect) throw new Error("Wrong number of colleges: nothing was written.");
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.");
  console.log(`Database: ${new URL(url).host}`);
  const { createClient } = await import("@supabase/supabase-js");
  const r = await runImport(createClient(url, key, { auth: { persistSession: false } }), rows, { apply });
  if (apply) console.log(`Done. Inserted ${r.inserted}, updated ${r.updated}, skipped (unchanged) ${r.skipped}. Total ${r.inserted + r.updated + r.skipped}.`);
  else console.log(`PREVIEW, nothing written. Would insert ${r.toInsert}, update ${r.toUpdate}, skip (unchanged) ${r.skipped}. Add --apply to write.`);
  if (r.onlyInDb) console.log(`${r.onlyInDb} college(s) in the database are not in this CSV: left as they are.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
