// POST /api/payments/razorpay: Razorpay's webhook (set it in the Razorpay dashboard -> Webhooks,
// events "payment.captured" and "order.paid", with the secret in RAZORPAY_WEBHOOK_SECRET).
// It marks a registration Paid even when the student closed the tab before the site heard back.
// The signature covers the raw body, so the body is read as text, never re-serialised.
import { db } from "@/lib/server/db";
import { razorpay } from "@/lib/server/payments/razorpay";
import { ipOf, json } from "@/lib/server/request";
import { backupLater } from "@/lib/server/sheetsBackup";

const MAX_BYTES = 256 * 1024;

export async function POST(request) {
  const raw = await request.text().catch(() => "");
  if (!raw || raw.length > MAX_BYTES) return json({ ok: false }, 400);
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  const res = await razorpay.handleWebhook(db({ ip: ipOf(request), action: "razorpay.webhook" }), raw, signature);
  if (res.paidReference) backupLater(res.paidReference, "Paid online");
  return json(res.body, res.status);
}
