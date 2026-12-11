/**
 * Which decorative motif a program uses. The motif key lives on the program in data/programs.js
 * (`motif: "web"`). Components read it through `motifOf`, so the rule is in one place.
 */
export const MOTIF_WEB = "web";

/** The motif key for a program, or null when it has none. */
export const motifOf = (p) => p?.motif ?? null;
