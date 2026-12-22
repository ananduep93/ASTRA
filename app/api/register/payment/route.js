// POST /api/register/payment. The provider is chosen on the SERVER (lib/server/payments).
//  - UPI QR (a multipart form, because of the optional screenshot): { reference, phone, utr, payer_upi_id,
//    payer_name, screenshot? } -> the registration becomes "Awaiting verification"; an admin checks the
//    UTR against the bank statement in /admin/payments and approves it (Paid).
//  - Cash at the desk (JSON, any mode): { action: "cash", reference, phone } -> stays Unpaid, marked cash;
//    an admin scans the QR pass and saves the cash payment (/admin/scan).
//  - QR screen auto-refresh (JSON): { action: "pass", reference, phone } -> { status, paymentMethod }.
//  - TEST MODE (JSON): { action: "simulate", reference, phone, outcome } (no money moves).
//  - Razorpay (JSON, only when its keys are set): { action: "order", reference, phone } -> what Razorpay
//    Checkout needs (the fee comes from the database, never from the browser);
//    { action: "verify", reference, orderId, paymentId, signature } -> Paid after the signature and the
//    amount are checked (the webhook, /api/payments/razorpay, does the same if this never arrives).
import { db, rpc } from "@/lib/server/db";
import { onlinePayment, paymentProvider } from "@/lib/server/payments";
import { payActionSchema, paymentSchema, codeFor } from "@/lib/server/validate";
import { UPI_QR_ON } from "@/data/site";
import { ipOf, json } from "@/lib/server/request";
import { backupLater } from "@/lib/server/sheetsBackup";

const status = (error) => (error === "rate_limited" ? 429 : error === "unavailable" ? 503 : 400);

export async function POST(request) {
  const provider = paymentProvider();
  const client = db({ ip: ipOf(request) });

  // The UTR form after the student paid the QR.
  if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    if (!UPI_QR_ON || provider.id !== "upi_qr") return json({ ok: false, error: "invalid" }, 400);
    let form;
    try {
      form = await request.formData();
    } catch {
      return json({ ok: false, error: "invalid" }, 400);
    }
    const parsed = paymentSchema.safeParse({
      reference: form.get("reference"),
      phone: form.get("phone"),
      utr: form.get("utr"),
      payer_upi_id: form.get("payer_upi_id"),
      payer_name: form.get("payer_name"),
    });
    if (!parsed.success) return json({ ok: false, error: codeFor(parsed.error) }, 400);
    const proof = await provider.readProof(form.get("screenshot"));
    if (!proof.ok) return json({ ok: false, error: proof.error }, 400);
    const res = await provider.confirmPayment(client, parsed.data, proof.upload);
    if (!res.ok) return json({ ok: false, error: res.error }, status(res.error));
    backupLater(res.reference, "UPI payment submitted");
    return json(res);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  const parsed = payActionSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: codeFor(parsed.error) }, 400);
  const v = parsed.data;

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
  if (v.action === "simulate" && provider.id === "test") {
    const res = await provider.confirmPayment(client, { reference: v.reference, phone: v.phone, simulate: v.outcome });
    if (res.ok) backupLater(res.reference, "Paid online (test)");
    return res.ok ? json(res) : json({ ok: false, error: res.error }, status(res.error));
  }
  if (v.action === "order" || v.action === "verify") {
    const online = onlinePayment();
    if (!online) return json({ ok: false, error: "unavailable" }, 503);
    if (v.action === "order") {
      const res = await online.createOrder(client, { reference: v.reference, phone: v.phone });
      return res.ok ? json(res) : json({ ok: false, error: res.error }, status(res.error));
    }
    const res = await online.verifyCheckout(client, v);
    if (res.ok && res.reference && !res.already) backupLater(res.reference, "Paid online");
    return res.ok ? json({ ok: true, reference: res.reference, status: res.status }) : json({ ok: false, error: res.error }, status(res.error));
  }
  return json({ ok: false, error: "invalid" }, 400);
}
