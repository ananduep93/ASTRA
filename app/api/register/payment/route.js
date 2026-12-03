// POST /api/register/payment (multipart form): reference + phone + UTR + payer UPI ID + payer name,
// optional screenshot. How payment works is in lib/server/payments (one provider today: UPI QR).
import { db } from "@/lib/server/db";
import { paymentProvider } from "@/lib/server/payments";
import { paymentSchema, codeFor } from "@/lib/server/validate";
import { ipOf, json } from "@/lib/server/request";

export async function POST(request) {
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

  const provider = paymentProvider();
  const file = await provider.readScreenshot(form.get("screenshot"));
  if (!file.ok) return json({ ok: false, error: file.error }, 400);

  const res = await provider.submit(db({ ip: ipOf(request) }), parsed.data, file.upload);
  if (!res.ok) return json({ ok: false, error: res.error }, res.error === "rate_limited" ? 429 : 400);
  return json(res);
}
