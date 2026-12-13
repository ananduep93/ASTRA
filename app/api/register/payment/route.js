// POST /api/register/payment (JSON). The provider is chosen on the SERVER (lib/server/payments):
//  - Razorpay: { action: "order", reference, phone } -> what Razorpay Checkout needs;
//              { action: "verify", reference, orderId, paymentId, signature } -> marks it Paid after
//              the signature and the amount are checked (the webhook does the same if this never arrives).
//  - TEST MODE: { action: "simulate", reference, phone, outcome } (no money moves).
//  - Cash at the desk (any mode): { action: "cash", reference, phone } -> stays Unpaid, marked cash;
//              an admin scans the QR pass and saves the cash payment (/admin/scan).
//  - QR screen auto-refresh: { action: "pass", reference, phone } -> { status, paymentMethod }.
import { db, rpc } from "@/lib/server/db";
import { paymentProvider } from "@/lib/server/payments";
import { payActionSchema, codeFor } from "@/lib/server/validate";
import { ipOf, json } from "@/lib/server/request";
import { backupLater } from "@/lib/server/sheetsBackup";

const status = (error) => (error === "rate_limited" ? 429 : error === "unavailable" ? 503 : 400);

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  const parsed = payActionSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: codeFor(parsed.error) }, 400);
  const v = parsed.data;
  const provider = paymentProvider();
  const client = db({ ip: ipOf(request) });

  if (v.action === "cash") {
    const res = await rpc(client, "choose_cash_payment", { p_reference: v.reference, p_phone: v.phone });
    if (!res?.ok) return json({ ok: false, error: res?.error ?? "server" }, status(res?.error));
    if (!res.already) backupLater(res.reference, "Chose cash at desk");
    return json({ ok: true, reference: res.reference, status: res.status, amountPaise: res.amount_paise });
  }
  if (v.action === "pass") {
    const res = await rpc(client, "pass_status", { p_reference: v.reference, p_phone: v.phone });
    if (!res?.ok) return json({ ok: false, error: res?.error ?? "server" }, status(res?.error));
    return json({ ok: true, reference: res.reference, status: res.status, paymentMethod: res.payment_method, paymentMode: res.payment_mode, checkedIn: res.checked_in });
  }

  if (provider.id === "test") {
    if (v.action !== "simulate") return json({ ok: false, error: "invalid" }, 400);
    const res = await provider.confirmPayment(client, { reference: v.reference, phone: v.phone, simulate: v.outcome });
    if (res.ok) backupLater(res.reference, "Paid online (test)");
    return res.ok ? json(res) : json({ ok: false, error: res.error }, status(res.error));
  }

  if (v.action === "order") {
    const res = await provider.createOrder(client, { reference: v.reference, phone: v.phone });
    return res.ok ? json(res) : json({ ok: false, error: res.error }, status(res.error));
  }
  if (v.action === "verify") {
    const res = await provider.verifyCheckout(client, v);
    if (res.ok && res.reference && !res.already) backupLater(res.reference, "Paid online");
    return res.ok ? json({ ok: true, reference: res.reference, status: res.status }) : json({ ok: false, error: res.error }, status(res.error));
  }
  return json({ ok: false, error: "invalid" }, 400);
}
