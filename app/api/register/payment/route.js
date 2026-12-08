// POST /api/register/payment (JSON). The provider is chosen on the SERVER (lib/server/payments):
//  - Razorpay: { action: "order", reference, phone } -> what Razorpay Checkout needs;
//              { action: "verify", reference, orderId, paymentId, signature } -> marks it Paid after
//              the signature and the amount are checked (the webhook does the same if this never arrives).
//  - TEST MODE: { action: "simulate", reference, phone, outcome } (no money moves).
import { db } from "@/lib/server/db";
import { paymentProvider } from "@/lib/server/payments";
import { payActionSchema, codeFor } from "@/lib/server/validate";
import { ipOf, json } from "@/lib/server/request";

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

  if (provider.id === "test") {
    if (v.action !== "simulate") return json({ ok: false, error: "invalid" }, 400);
    const res = await provider.confirmPayment(client, { reference: v.reference, phone: v.phone, simulate: v.outcome });
    return res.ok ? json(res) : json({ ok: false, error: res.error }, status(res.error));
  }

  if (v.action === "order") {
    const res = await provider.createOrder(client, { reference: v.reference, phone: v.phone });
    return res.ok ? json(res) : json({ ok: false, error: res.error }, status(res.error));
  }
  if (v.action === "verify") {
    const res = await provider.verifyCheckout(client, v);
    return res.ok ? json(res) : json({ ok: false, error: res.error }, status(res.error));
  }
  return json({ ok: false, error: "invalid" }, 400);
}
