// POST /api/register: create a registration and hold a seat for 15 minutes.
// Price, capacity and status are decided in the database (public.create_registration), never here.
import { db, rpc } from "@/lib/server/db";
import { getUpi } from "@/lib/server/publicData";
import { registerSchema, cleanExtra, codeFor } from "@/lib/server/validate";
import { ipOf, json } from "@/lib/server/request";

export async function POST(request) {
  const ip = ipOf(request);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  if (body?.website) return json({ ok: false, error: "invalid" }, 400); // honeypot

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: codeFor(parsed.error) }, 400);
  const v = parsed.data;
  const extra = cleanExtra(v.program_slug, v.extra);
  if (!extra) return json({ ok: false, error: "invalid_extra" }, 400);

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
    },
  });
  if (!res?.ok) return json({ ok: false, error: res?.error ?? "server" }, res?.error === "rate_limited" ? 429 : 400);

  const upi = await getUpi(ip);
  return json({
    ok: true,
    reference: res.reference,
    status: res.status,
    amountPaise: res.amount_paise,
    holdExpiresAt: res.held_until ?? null,
    ...upi,
  });
}
