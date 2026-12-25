// POST /api/register: save a registration (Unpaid). The student then picks how to pay: the UPI QR
// (pay, then send the UTR: POST /api/register/payment as a form) or cash at the desk
// (POST /api/register/payment { action: "cash" }), or Razorpay Checkout when its keys are set.
// Price, capacity and status are decided in the database (public.create_registration), never here.
import { db, rpc } from "@/lib/server/db";
import { onlinePayment, paymentProvider } from "@/lib/server/payments";
import { backupLater } from "@/lib/server/sheetsBackup";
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
      // One of the two (lib/server/validate.js); the database looks up the name and that it is active.
      ...(v.college_id ? { college_id: v.college_id } : { college_other: v.college_other }),
      // The form no longer asks for a college ID; the database column still needs a value.
      student_id: v.student_id || "Not asked",
      course: v.course,
      year: v.year,
      team_name: v.team_name || "",
      team_members: v.team_members.map((m) => ({ name: m.name, phone: m.phone || "", student_id: m.student_id || "" })),
      extra,
      website: "",
      ...(v.prior_reference ? { prior_reference: v.prior_reference } : {}),
      // Only this server can ask for a test registration, and only in test mode (never in production).
      ...(isTestMode() ? { test: "true" } : {}),
    },
  }, { retryNetwork: true }); // safe: the idempotency_key makes a repeat the same registration
  if (!res?.ok) return json({ ok: false, error: res?.error ?? "server" }, res?.error === "rate_limited" ? 429 : 400);

  backupLater(res.reference, res.resubmitted ? "Details updated" : "Registered");
  const base = { ok: true, reference: res.reference, status: res.status, amountPaise: res.amount_paise, isTest: Boolean(res.is_test) };
  // Free program (fee 0) or already Paid: nothing to pay.
  if (res.status !== "pending_payment") return json({ ...base, payment: null });
  // What the pay step needs: the provider, and for the UPI QR the image path and the UPI id / payee (if set).
  const provider = paymentProvider();
  const payment = provider.createPayment ? await provider.createPayment({ ip }) : { provider: provider.id };
  // Razorpay Checkout as a third way, when its keys are set (the order is made later, on "Pay online").
  return json({ ...base, payment: { ...payment, online: Boolean(onlinePayment()) } });
}
