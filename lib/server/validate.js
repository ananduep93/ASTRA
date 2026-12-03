/**
 * Server-side input checks (zod). The database checks everything again; these give early,
 * specific error codes and strip anything we did not ask for (including any price or status
 * a tampered request might send).
 */
import "server-only";
import { z } from "zod";
import { extraFieldsFor } from "@/data/registration-forms";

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
const optionalText = (max) => z.union([z.literal(""), text(1, max)]).optional();

export const registerSchema = z.object({
  idempotency_key: z.uuid(),
  program_slug: z.string().regex(/^[a-z0-9-]{1,60}$/),
  student_name: text(2, 80),
  phone,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  college_name: text(2, 160),
  student_id: text(1, 40),
  course: text(1, 60),
  year: text(1, 20),
  team_name: optionalText(80),
  team_members: z
    .array(z.object({ name: text(2, 80), phone: optionalPhone, student_id: optionalText(40) }))
    .max(19)
    .default([]),
  extra: z.record(z.string(), z.string().max(200)).default({}),
  website: z.string().max(200).optional(), // honeypot
});

/** The program's extra fields, checked against data/registration-forms.js (unknown keys dropped). */
export function cleanExtra(slug, extra) {
  const out = {};
  for (const f of extraFieldsFor(slug)) {
    const v = clean(extra?.[f.key]);
    if (!v) {
      if (f.required) return null;
      continue;
    }
    if (f.type === "select" ? !f.options.includes(v) : v.length > 120 || /[<>]/.test(v)) return null;
    out[f.key] = v;
  }
  return out;
}

export const paymentSchema = z.object({
  reference: z.string().trim().toUpperCase().regex(/^AST27-[23456789A-HJ-NP-Z]{6}$/),
  phone,
  utr: z.string().transform((v) => v.replace(/\s/g, "").toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]{8,30}$/)),
  // Self-reported by the participant; the admin checks them against the bank / UPI statement.
  payer_upi_id: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,30}$/),
  payer_name: text(2, 80),
});

export const lookupSchema = z.object({
  reference: z.string().trim().toUpperCase().max(20),
  phone,
});

/** First zod issue -> one of our error codes. */
export function codeFor(error) {
  const field = String(error?.issues?.[0]?.path?.[0] ?? "");
  return (
    {
      phone: "invalid_phone",
      email: "invalid_email",
      student_name: "invalid_name",
      college_name: "invalid_college",
      student_id: "invalid_student_id",
      course: "invalid_course",
      year: "invalid_course",
      team_members: "invalid_team",
      payer_upi_id: "invalid_upi",
      payer_name: "invalid_payer",
      team_name: "invalid_team",
      utr: "invalid_utr",
      reference: "not_found",
    }[field] ?? "invalid"
  );
}
