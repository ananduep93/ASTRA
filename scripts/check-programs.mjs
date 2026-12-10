// Program data checks (npm run test:programs; also runs before every build).
// Fails (exit 1) when the prize amounts, counts or slugs drift from what the organisers gave.
import { programs, SQUADS, TBA } from "../data/programs.js";
import { prizeRows, prizeTotal } from "../lib/prizes.js";
import { programForms } from "../data/registration-forms.js";

let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`  ${c ? "PASS" : "FAIL"} ${m}`); };
const byId = Object.fromEntries(programs.map((p) => [p.id, p]));
const total = (...ids) => ids.reduce((s, id) => s + prizeTotal(byId[id]), 0);

console.log("# programs");
ok(programs.length === 19, `19 programs (got ${programs.length})`);
ok(new Set(programs.map((p) => p.id)).size === programs.length, "every slug is unique");
ok(programs.every((p) => /^[a-z0-9-]{1,60}$/.test(p.id)), "every slug fits the database check ^[a-z0-9-]{1,60}$");
ok(programs.every((p) => SQUADS.includes(p.squad)), "every program is in a listed category");
ok(SQUADS.every((c) => programs.some((p) => p.squad === c)), "every category has at least one program");
ok(byId["best-social-worker"]?.squad === "Social Work", "Best Social Worker is in the new Social Work category");
ok(["reverse-marketing", "shark-tank", "marketing-game"].every((id) => byId[id]?.squad === "Business"), "Reverse Marketing, Shark Tank and Marketing Game are Business");
ok(byId["reverse-marketing"]?.name === "Reverse Marketing" && byId["marketing-game"]?.name === "Marketing Game", "Reverse Marketing and Marketing Game are two separate programs");
ok(programs.slice(-4).map((p) => p.id).join() === "reverse-marketing,shark-tank,best-social-worker,marketing-game", "the 4 new programs come after the existing 15");
ok(byId["fashion-show-group"]?.squad === "Arts", "Fashion Show Group stays in Arts");
ok(byId["shark-tank"]?.subtitle === "Business Idea Presentation", "Shark Tank subtitle");

console.log("\n# event day and venue (set for every mission: January 12, Don Bosco College, Mampetta)");
ok(programs.every((p) => p.date === "January 12"), "every program is on January 12");
ok(programs.every((p) => typeof p.venue === "string" && p.venue.startsWith("Don Bosco College, Mampetta")), "every program is at Don Bosco College, Mampetta");

console.log("\n# new programs: nothing invented");
for (const id of ["reverse-marketing", "shark-tank", "best-social-worker", "marketing-game"]) {
  const p = byId[id];
  ok(p && ["fee", "team", "rules", "time", "contact"].every((k) => p[k] === TBA), `${id}: fee, team, rules, time, contact are TBA`);
}

console.log("\n# hosted by");
ok(byId["best-social-worker"].hostedBy === "Department of Social Work", "Best Social Worker hosted by the Department of Social Work");
ok(byId["fashion-show-group"].hostedBy === "Department of Social Work", "Fashion Show Group hosted by the Department of Social Work");
for (const id of ["best-manager", "business-quiz", "marketing-game"]) ok(byId[id].hostedBy === "Department of Commerce", `${id} hosted by the Department of Commerce`);
ok(programs.filter((p) => p.hostedBy).length === 5, "no other program has a host");

console.log("\n# prizes (rupees)");
ok(total("corporate-walk", "reverse-marketing", "face-painting", "shark-tank") === 16000, `Corporate Walk + Reverse Marketing + Face Painting + Shark Tank = 16,000 (got ${total("corporate-walk", "reverse-marketing", "face-painting", "shark-tank")})`);
ok(total("fashion-show-group") === 8000, `Fashion Show Group = 8,000 (got ${total("fashion-show-group")})`);
ok(total("best-social-worker") === 2000, `Best Social Worker = 2,000 (got ${total("best-social-worker")})`);
ok(prizeRows(byId["best-social-worker"]).length === 1, "Best Social Worker: 1st prize row only (no 2nd row)");
ok(prizeRows(byId["shark-tank"]).length === 2, "Shark Tank: 1st and 2nd rows");
ok(prizeRows(byId["best-manager"]).length === 1 && prizeRows(byId["marketing-game"]).length === 1, "Best Manager and Marketing Game: 1st prize row only");
ok(total("best-manager", "business-quiz", "marketing-game") === 7000, `Department of Commerce (Best Manager + Business Quiz + Marketing Game) = 7,000 (got ${total("best-manager", "business-quiz", "marketing-game")})`);
ok(total("photography") === 3000 && total("scavenger-hunt") === 12000 && total("corporate-walk") === 7000, "posters (2026-12-08): Photography 3,000, Scavenger Hunt 12,000, Corporate Walk 7,000");
ok(total("business-quiz") === 3000, `Business Quiz = 3,000 (got ${total("business-quiz")})`);
const grand = programs.reduce((s, p) => s + prizeTotal(p), 0);
ok(grand === 48000, `grand total of all known prizes = 48,000 (got ${grand})`);
const withPrizes = programs.filter((p) => prizeRows(p).length).map((p) => p.id).sort();
const expected = ["best-manager", "best-social-worker", "business-quiz", "corporate-walk", "face-painting", "fashion-show-group", "marketing-game", "photography", "reverse-marketing", "scavenger-hunt", "shark-tank"];
ok(JSON.stringify(withPrizes) === JSON.stringify(expected), `only these show prizes: ${expected.join(", ")} (got ${withPrizes.join(", ")})`);
ok(programs.filter((p) => !prizeRows(p).length).length === 8, "the other 8 show \"Prizes announced soon\"");

console.log("\n# registration forms");
ok(programs.every((p) => programForms[p.id]), "every program has a registration form (data/registration-forms.js)");
ok(Object.keys(programForms).every((id) => byId[id]), "no form for a program that does not exist");
for (const id of ["reverse-marketing", "shark-tank", "best-social-worker", "marketing-game"]) {
  const f = programForms[id];
  ok(f?.mode === "individual" && f.minTeam === 1 && f.maxTeam === 1 && f.fields.length === 0, `${id}: individual, shared fields only`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
