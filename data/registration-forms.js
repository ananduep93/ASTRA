/**
 * Registration form per program (key = slug = the `id` in data/programs.js).
 *
 * The DATABASE is the source of truth for team mode and size (programs.is_team / min_team /
 * max_team, edited in /admin): a program cannot open until they are set, and the server checks
 * every submission against them. `mode` here is only what we know today, for the docs.
 *
 * Extra fields are added ONLY where the program obviously needs them. Anything we are not sure
 * about is marked `needsConfirmation: true`: confirm with the coordinator before opening.
 * Nothing here invents rules, dates or sizes.
 */

/** Asked of everyone (contact person = member 1). */
export const BASE_FIELDS = [
  { key: "student_name", label: "Student name", type: "text", required: true, min: 2, max: 80, autoComplete: "name" },
  { key: "phone", label: "Mobile number", type: "tel", required: true, autoComplete: "tel-national", hint: "10-digit Indian mobile. You need it to check your status." },
  { key: "email", label: "Email", type: "email", required: true, max: 254, autoComplete: "email" },
  { key: "college_name", label: "College", type: "text", required: true, min: 2, max: 160, autoComplete: "organization" },
  { key: "student_id", label: "College ID / roll number", type: "text", required: true, min: 1, max: 40, autoComplete: "off" },
  { key: "course", label: "Course", type: "text", required: true, min: 1, max: 60, placeholder: "e.g. BCom" },
  { key: "year", label: "Year", type: "text", required: true, min: 1, max: 20, placeholder: "e.g. 2nd year" },
];

export const programForms = {
  "e-sports": {
    mode: null, // unknown: per game? team? (BGMI is usually played in squads)
    fields: [
      {
        key: "game",
        label: "Game",
        type: "select",
        options: ["BGMI", "E-Football"],
        required: true,
        needsConfirmation: true, // 2027 lists two games under one program; one fee or two events?
      },
    ],
  },
  "fashion-show-group": { mode: "team", needsConfirmation: true }, // a group by name; size not stated
  "fashion-show-single": { mode: "individual" }, // individual by name
  "theme-dance": { mode: null, needsConfirmation: true }, // likely a team; size not stated
  "scavenger-hunt": { mode: null, needsConfirmation: true }, // likely a team; size not stated
  "corporate-walk": { mode: null, needsConfirmation: true }, // likely a team; size not stated
};

/** Program-specific extra fields for a slug ([] when none). */
export const extraFieldsFor = (slug) => programForms[slug]?.fields ?? [];
