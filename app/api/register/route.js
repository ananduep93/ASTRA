// POST /api/register: create a registration and hold a seat for 15 minutes.
// Price, capacity and status are decided in the database (public.create_registration), never here.
import { db, rpc } from "@/lib/server/db";
import { paymentProvider } from "@/lib/server/payments";
import { isTestMode } from "@/lib/server/testMode";
import { buildRegisterSchema, compactExtra, codeFor } from "@/lib/server/validate";
import { programs } from "@/data/programs";
import { REGISTRATION_OPEN } from "@/data/site";
import { ipOf, json } from "@/lib/server/request";

export async function POST(request) {
  // The code master switch (data/site.js), checked here too: while it is false the API refuses,
  // even if the database switches were opened in /admin. Same rule as the UI (lib/livePrograms.js):
  // local TEST MODE may pass (never in production, lib/server/testMode.js).
  if (!REGISTRATION_OPEN && !isTestMode()) return json({ ok: false, error: "closed" }, 400);
  const ip = ipOf(request);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  if (body?.website) return json({ ok: false, error: "invalid" }, 400); // honeypot

  // One schema per program, generated from data/registration-forms.js: unknown fields are rejected.
  const slug = typeof body?.program_slug === "string" ? body.program_slug : "";
  // Hidden zz-live-* programs exist only for npm run test:live, and only when the server has
  // ALLOW_TEST_PROGRAMS=1 (never set it in production).
  const testSlug = process.env.ALLOW_TEST_PROGRAMS === "1" && /^zz-live-[a-z0-9-]+$/.test(slug);
  if (!testSlug && !programs.some((p) => p.id === slug)) return json({ ok: false, error: "not_found" }, 400);
  const parsed = buildRegisterSchema(slug).safeParse(body);
  if (!parsed.success) return json({ ok: false, error: codeFor(parsed.error) }, 400);
  const v = parsed.data;
  const extra = compactExtra(v.extra);

  const res = await rpc(db({ ip }), "create_registration", {
    p: {
      idempotency_key: v.idempotency_key,
      program_slug: v.program_slug,
      student_name: v.student_name,
      phone: v.phone,
      email: v.email,
      college_name: v.college_name,
      student_id: v.student_id,
      course: v.course,
      year: v.year,
      team_name: v.team_name || "",
      team_members: v.team_members.map((m) => ({ name: m.name, phone: m.phone || "", student_id: m.student_id || "" })),
      extra,
      website: "",
      // Only this server can ask for a test registration, and only in test mode (never in production).
      ...(isTestMode() ? { test: "true" } : {}),
    },
  });
  if (!res?.ok) return json({ ok: false, error: res?.error ?? "server" }, res?.error === "rate_limited" ? 429 : 400);

  // What the payment step shows comes from the active provider (test or UPI QR).
  const payment = await paymentProvider().createPayment({ reference: res.reference, amountPaise: res.amount_paise }, { ip });
  return json({
    ok: true,
    reference: res.reference,
    status: res.status,
    amountPaise: res.amount_paise,
    holdExpiresAt: res.held_until ?? null,
    isTest: Boolean(res.is_test),
    payment,
    upiId: payment.upiId ?? null,
    upiPayee: payment.upiPayee ?? null,
  });
}
