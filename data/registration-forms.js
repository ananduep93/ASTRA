/**
 * Registration form for EVERY program (key = slug = the `id` in data/programs.js).
 *
 * Source: the ASTRA 2026 Google Forms (read 2026-12-04, signed in, nothing submitted) and the
 * 2026 site. Everything here is DRAFT for 2027 until the organisers confirm it.
 *   source: "form-2026"  = questions, entry type and team size taken from that program's 2026 form
 *           "missing"    = the 2026 form could not be opened; only the shared fields are asked
 *           "new-2027"   = a program new in 2027 (no 2026 form): only the shared fields are asked
 *
 * One component renders these (components/Register/RegisterForm.jsx) and the SERVER builds its
 * validation from the same config (lib/server/validate.js buildRegisterSchema): any field not
 * listed here is rejected. The DATABASE stays the authority for team size and price
 * (programs.min_team / max_team / fee_paise): /admin/programs changes win over this file.
 *
 * Kept from the 2026 forms on purpose: the "Alternative phone (optional)" question (every form had
 * it). Replaced: "Name of participants" free text -> one row per member; "No of participants" ->
 * counted from the rows; "Upload payment proof" (required in 2026) -> UPI transaction ID required +
 * screenshot optional on our payment step.
 * `rules2026` is reference text for the organisers: it is NOT shown to the public (the site shows
 * "TBA" until rules are entered in /admin/programs).
 */

/** Asked of everyone (the contact person is member 1). */
export const BASE_FIELDS = [
  { key: "student_name", label: "Student name", type: "text", required: true, min: 2, max: 80, autoComplete: "name" },
  { key: "phone", label: "Mobile number", type: "tel", required: true, autoComplete: "tel-national", hint: "10-digit Indian mobile. You need it to check your status." },
  { key: "email", label: "Email", type: "email", required: true, max: 254, autoComplete: "email" },
  { key: "college_name", label: "College", type: "text", required: true, min: 2, max: 160, autoComplete: "organization" },
  // suggest: the phone's keyboard offers these as you type (a <datalist>); anything else can still be typed.
  { key: "course", label: "Course", type: "text", required: true, min: 1, max: 60, placeholder: "e.g. BCom", autoComplete: "off",
    suggest: ["BCom", "BBA", "BCA", "BSc", "BA", "BVoc", "MCom", "MBA", "MCA", "MSc", "MA"] },
  // chips: one tap fills the box; the box stays for anything else (e.g. "5th year").
  { key: "year", label: "Year", type: "text", required: true, min: 1, max: 20, placeholder: "e.g. 2nd year",
    chips: ["1st year", "2nd year", "3rd year", "PG"] },
];

/** On every 2026 form, so on every 2027 form. Stored in registrations.extra. */
const ALT_PHONE = { key: "alt_phone", label: "Alternative phone (optional)", type: "tel", required: false };

const individual = (rules2026, more = {}) => ({ source: "form-2026", mode: "individual", minTeam: 1, maxTeam: 1, fields: [ALT_PHONE], rules2026, ...more });
const team = (min, max, rules2026, more = {}) => ({
  source: "form-2026", mode: "team", minTeam: min, maxTeam: max, teamLabel: "Team name", teamNameRequired: true, fields: [ALT_PHONE], rules2026, ...more,
});

/** A 2027-only program: shared fields, individual by default, team size TBA. */
const newProgram = () => ({
  source: "new-2027",
  mode: "individual",
  minTeam: 1,
  maxTeam: 1,
  fields: [],
  rules2026: null,
  needsConfirmation: ["team size TBA (individual by default)", "fee, rules, date, venue TBA"],
});

export const programForms = {
  photography: individual(
    "Open to all registered students. One photograph per participant, original and on the given theme. Basic editing only (brightness, contrast, cropping). JPEG. Plagiarised or downloaded images disqualified. Submit within the deadline. No offensive content. Judges' decision final."
  ),
  "face-painting": {
    source: "form-2026",
    mode: "team", // the form asked for a team name and the participants' names
    minTeam: null, // team size not stated anywhere
    maxTeam: null,
    teamLabel: "Team name",
    teamNameRequired: true,
    fields: [ALT_PHONE],
    rules2026: "Must follow the designated theme. Teams bring their own props and equipment. Arrive on time. Judges' decision final.",
    needsConfirmation: ["team size (min / max) is not stated in the 2026 form or rules"],
  },
  "theme-dance": team(5, 8, "Group event, 5-8 members. 8-10 minutes. Songs of your choice, on a pen drive shared with the coordinator before the event. Judged on rhythm, formation, sync, expressions, costumes, makeup, setup, overall effect. Report 30 minutes before.", {
    teamLabel: "Group name",
  }),
  "fashion-show-group": team(4, 6, "4-6 participants per team. 15 minutes per team. Theme: Tradition to Trend. Judged on ramp walk, confidence, creativity, coordination, theme presentation."),
  "fashion-show-single": individual("Individual event. 5 minutes per participant. Theme: Tradition to Trend. Judged on ramp walk, confidence, expressions, creativity, theme presentation."),
  "reel-making": team(1, 2, "Open to all registered students. Group of at most 2. Reel 30-60 seconds, original, on the given theme. MP4, good quality. Basic editing only. Copyright-free or credited music. One reel per team/participant. Committee's decision final.", {
    needsConfirmation: ["minimum 1 (solo allowed) is read from \"Each team/participant can submit only one reel\""],
  }),
  "rj-hunt": individual("Individual only. No spot registration unless informed. Language as specified by the judges (Malayalam / English). Fixed time per participant; going over may cost points or disqualify. No outside help. Judges' decision final."),
  "logo-design": individual("Individual only. Original logo, no copyright violations, on the fest's theme. Any design software (Photoshop, Canva). JPEG/PNG, high resolution. One entry each. No late submissions. Judges' decision final."),
  "coding-competition": individual("Individual. Language: C (Turbo C and the custom application only). No internet, mobile phones or external storage. Marked on accuracy, efficiency and execution time. Judges' decision final."),
  "e-sports": {
    source: "form-2026",
    mode: null, // the 2026 form let each entry pick Team or Solo: sizes not stated
    minTeam: null,
    maxTeam: null,
    teamLabel: "Team name",
    teamNameRequired: false,
    fields: [
      { key: "game", label: "Game", type: "select", options: ["BGMI", "E-Football"], required: true },
      { key: "entry_type", label: "Team or solo", type: "select", options: ["Team", "Solo"], required: true },
      ALT_PHONE,
    ],
    rules2026: "No cheating (hacks, scripts, bug exploits, GFX tools, cracked versions). No laptops. Games: BGMI (PUBG) and E-Football.",
    needsConfirmation: [
      "team size for a BGMI team (not stated)",
      "is E-Football solo only?",
      "one fee for both games, or separate events?",
    ],
  },
  "mini-militia": individual("Mini Militia Classic, Classic Mode only. Install before the match. Up to 12 players at a time (rounds if more). 15-minute matches, maps chosen by organisers. No mods, hacks, pro packs, controllers or emulators. Most kills wins; sudden death on a tie. Local Wi-Fi / hotspot, no restarts. Organisers' decision final.", {
    needsConfirmation: ["the form asked for one participant, but rule 8 says \"player/team\""],
  }),
  "best-manager": individual("Individual. Bring a laptop, pen drive and the software for your presentation. Be on time. 15 minutes. Judges' decision final."),
  "business-quiz": team(2, 2, "Teams of two from the same college. Carry valid college ID cards. No electronic gadgets. Report 30 minutes before. Multiple rounds. Quizmaster's decision final.", {
    teamNameRequired: false, // the 2026 form did not ask for a team name
    needsConfirmation: ["the 2026 form collected one name only, though the rules say teams of two"],
  }),
  "corporate-walk": team(5, 10, "5-10 participants per team. Teams bring their own props and equipment. Judges' decision final."),
  "scavenger-hunt": {
    source: "missing", // the 2026 form returned 403 even when signed in
    mode: null,
    minTeam: null,
    maxTeam: null,
    fields: [ALT_PHONE],
    rules2026: null,
    needsConfirmation: ["2026 form could not be opened (403): send a screenshot of its questions", "entry type and team size"],
  },
  // Added 2026-12-08 for 2027 (no 2026 form exists). Only the shared fields; no extra questions
  // were given, so none are made up. Individual by default; team size is TBA (the database
  // keeps is_team / min_team / max_team NULL, so these cannot open until the organisers set them).
  "reverse-marketing": newProgram(),
  "shark-tank": newProgram(),
  "best-social-worker": newProgram(),
  "marketing-game": newProgram(),
};

/** Config for one program ({ fields: [ALT_PHONE] } when the slug is unknown). */
export const formFor = (slug) => programForms[slug] ?? { source: "missing", mode: null, fields: [ALT_PHONE] };

/** Program-specific extra fields for a slug. */
export const extraFieldsFor = (slug) => formFor(slug).fields ?? [];
