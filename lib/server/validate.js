/**
 * Server-side input checks (zod). The database checks everything again; these give early,
 * specific error codes and REJECT anything we did not ask for (including any price or status a
 * tampered request might send).
 */
import "server-only";
import { z } from "zod";
import { formFor } from "@/data/registration-forms";

/** Indian mobile: keep digits, drop +91 / 0, must be 10 digits starting 6-9. */
export function normPhone(v) {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const text = (min, max) =>
  z.string().transform(clean).pipe(z.string().min(min).max(max).regex(/^[^<>\p{Cc}]*$/u));
const phone = z.string().max(20).transform(normPhone).pipe(z.string());
const optionalPhone = z.union([z.literal(""), phone]).optional();
const reference = z.string().trim().toUpperCase().regex(/^AST27-[23456789A-HJ-NP-Z]{6}$/);
const optionalText = (max) => z.union([z.literal(""), text(1, max)]).optional();

/**
 * The registration schema for ONE program, built from data/registration-forms.js.
 * Strict at every level: a key that is not in the shared fields or in this program's config is an
 * error ("unknown_field"), so a tampered request cannot slip in a price, a status or anything else.
 * Team sizes from the config are checked here; the database checks the authoritative ones again.
 */
export function buildRegisterSchema(slug) {
  const form = formFor(slug);
  const extra = {};
  for (const f of form.fields ?? []) {
    let t =
      f.type === "select" ? z.enum(f.options)
      : f.type === "tel" ? phone
      : text(1, f.max ?? 120);
    if (!f.required) t = z.union([z.literal(""), t]).optional();
    extra[f.key] = t;
  }
  const maxMembers = form.mode === "individual" ? 0 : form.maxTeam ? form.maxTeam - 1 : 19;
  const minMembers = form.mode === "team" && form.minTeam ? form.minTeam - 1 : 0;
  const schema = z.strictObject({
    idempotency_key: z.uuid(),
    program_slug: z.literal(slug),
    student_name: text(2, 80),
    phone,
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    // Exactly one (checked below). Never a college NAME for a listed college: the database reads it from the id.
    college_id: z.number().int().positive().optional(),
    college_other: text(3, 120).optional(),
    // No longer asked on the form (2026-12-11); an older open tab may still send it.
    student_id: optionalText(40),
    course: text(1, 60),
    year: text(1, 20),
    team_name: form.mode === "team" && form.teamNameRequired ? text(1, 80) : optionalText(80),
    team_members: z
      .array(z.strictObject({ name: text(2, 80), phone: optionalPhone, student_id: optionalText(40) }))
      .min(minMembers)
      .max(maxMembers)
      .default([]),
    extra: z.strictObject(extra).default({}),
    website: z.string().max(200).optional(), // honeypot
    // Back from the pay step: the reference being edited. It proves the registration is theirs.
    prior_reference: reference.optional(),
  });
  return schema.refine((v) => (v.college_id === undefined) !== (v.college_other === undefined), { path: ["college_id"] });
}

/** Drop empty optional extras before saving. */
export const compactExtra = (extra) => Object.fromEntries(Object.entries(extra ?? {}).filter(([, v]) => v !== "" && v != null));

/**
 * The UTR form (multipart, /api/register/payment): sent after the student paid the college UPI QR.
 * payer_upi_id and payer_name are self-reported; the admin checks them against the bank statement.
 */
export const paymentSchema = z.object({
  reference,
  phone,
  utr: z.string().transform((v) => v.replace(/\s/g, "").toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]{8,30}$/)),
  payer_upi_id: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,30}$/),
  payer_name: text(2, 80),
});

/** The other actions of /api/register/payment (JSON). One of these; anything else is rejected. */
export const payActionSchema = z.discriminatedUnion("action", [
  // Open (or re-open) Razorpay Checkout for an Unpaid registration (the fee comes from the database).
  z.strictObject({ action: z.literal("order"), reference, phone }),
  // Razorpay Checkout's success callback (the server checks the signature, then asks Razorpay).
  z.strictObject({
    action: z.literal("verify"),
    reference,
    orderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/),
    paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
    signature: z.string().regex(/^[0-9a-f]{64}$/i),
  }),
  // "I'll pay cash at the desk": the row stays Unpaid, marked cash; the site shows the QR pass.
  z.strictObject({ action: z.literal("cash"), reference, phone }),
  // The QR screen's auto-refresh: is this pass Paid yet?
  z.strictObject({ action: z.literal("pass"), reference, phone }),
  // TEST MODE only (the route refuses it otherwise).
  z.strictObject({ action: z.literal("simulate"), reference, phone, outcome: z.enum(["success", "failure"]) }),
]);

export const lookupSchema = z.object({
  reference: z.string().trim().toUpperCase().max(20),
  phone,
});

/** First zod issue -> one of our error codes. */
export function codeFor(error) {
  const issue = error?.issues?.[0];
  if (issue?.code === "unrecognized_keys") return "unknown_field";
  const field = String(issue?.path?.[0] ?? "");
  return (
    {
      phone: "invalid_phone",
      email: "invalid_email",
      student_name: "invalid_name",
      college_id: "invalid_college",
      college_other: "invalid_college",
      student_id: "invalid_student_id",
      course: "invalid_course",
      year: "invalid_course",
      team_members: "invalid_team",
      payer_upi_id: "invalid_upi",
      payer_name: "invalid_payer",
      team_name: "invalid_team_name",
      extra: "invalid_extra",
      utr: "invalid_utr",
      reference: "not_found",
    }[field] ?? "invalid"
  );
}
