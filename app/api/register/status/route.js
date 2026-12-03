// POST /api/register/status: reference + phone together. Rate limited per IP and per phone (in the database).
import { db, rpc } from "@/lib/server/db";
import { lookupSchema } from "@/lib/server/validate";
import { ipOf, json } from "@/lib/server/request";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  const parsed = lookupSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: "not_found" }, 400);
  const res = await rpc(db({ ip: ipOf(request) }), "lookup_registration", {
    p_reference: parsed.data.reference,
    p_phone: parsed.data.phone,
  });
  if (!res?.ok) return json({ ok: false, error: res?.error ?? "server" }, res?.error === "rate_limited" ? 429 : 404);
  return json({
    ok: true,
    reference: res.reference,
    status: res.status,
    program: res.program,
    amountPaise: res.amount_paise,
    holdExpiresAt: res.hold_expires_at,
    checkedIn: res.checked_in,
    reason: res.reason ?? null,
  });
}
