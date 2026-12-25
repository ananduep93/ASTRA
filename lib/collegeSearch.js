/**
 * Search in the college list (components/Register/CollegeField.jsx). Pure: no browser, no imports,
 * so npm run test:unit checks it.
 *
 * Order of the results: the name starts with the query, then a word in the name starts with it, then
 * any other match (inside a word, the district, an alias), then close spellings (Mampetta / Mampatta).
 */
export const MIN_QUERY = 2;
export const MAX_RESULTS = 8;

/** Lower case, no accents, no punctuation: "St. Joseph's (Autonomous)" -> "st josephs autonomous". */
export const normalise = (v) =>
  String(v ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/\b([a-z0-9])\.(?=[a-z0-9]\b)/g, "$1") // initials: "m.e.s." is typed "mes"
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Prepare the list once: [{ id, name, district, aliases }] -> the same with its search texts. */
export function indexColleges(list) {
  return list.map((c) => {
    const name = normalise(c.name);
    const rest = normalise([c.district, ...(c.aliases ?? [])].join(" "));
    return { ...c, key: name, all: `${name} ${rest}`, words: [...new Set(`${name} ${rest}`.split(" "))] };
  });
}

/** How many typing mistakes a word of this length may have. Short words must be right. */
const allowed = (n) => (n < 4 ? 0 : n < 8 ? 1 : 2);

/**
 * Edits (a wrong, missing, extra or swapped letter) from `q` to the closest beginning of `word`, so a
 * half-typed word is found too. More than `max` = Infinity.
 */
export function editsToPrefix(q, word, max) {
  if (word.length < q.length - max) return Infinity;
  const w = word.slice(0, q.length + max);
  let before = [];
  let prev = Array.from({ length: w.length + 1 }, (_, j) => j);
  for (let i = 1; i <= q.length; i++) {
    const row = [i];
    for (let j = 1; j <= w.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (q[i - 1] === w[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && q[i - 1] === w[j - 2] && q[i - 2] === w[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = prev;
    prev = row;
  }
  const best = Math.min(...prev);
  return best <= max ? best : Infinity;
}

const startsWord = (text, t) => ` ${text}`.includes(` ${t}`);

/** -> { results: the best MAX_RESULTS colleges, total }. `index` comes from indexColleges. */
export function searchColleges(index, query, max = MAX_RESULTS) {
  const q = normalise(query);
  if (q.replace(/ /g, "").length < MIN_QUERY) return { results: [], total: 0 };
  const tokens = q.split(" ");
  const cost = tokens.map(() => new Map()); // the same words come back in many names: work each out once
  const closest = (i, words) => {
    const t = tokens[i];
    const limit = allowed(t.length);
    let best = Infinity;
    for (const w of words) {
      let d = cost[i].get(w);
      if (d === undefined) cost[i].set(w, (d = w.includes(t) ? 0 : limit ? editsToPrefix(t, w, limit) : Infinity));
      if (d < best) best = d;
    }
    return best;
  };
  const hits = [];
  for (const c of index) {
    let rank;
    if (c.key.startsWith(q)) rank = 0;
    else if (startsWord(c.key, q)) rank = 1;
    else if (tokens.every((t) => startsWord(c.key, t))) rank = 2;
    else if (tokens.every((t) => c.all.includes(t))) rank = 3;
    else {
      let edits = 0;
      for (let i = 0; i < tokens.length && edits < Infinity; i++) edits += closest(i, c.words);
      if (edits === Infinity) continue;
      rank = 3 + edits;
    }
    hits.push({ c, rank });
  }
  hits.sort((a, b) => a.rank - b.rank || a.c.key.localeCompare(b.c.key) || a.c.id - b.c.id);
  return { results: hits.slice(0, max).map((h) => h.c), total: hits.length };
}
