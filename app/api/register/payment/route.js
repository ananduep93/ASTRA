// POST /api/register/payment (multipart form). The provider is chosen on the SERVER
// (lib/server/payments): in test mode the "test" provider (simulate=success|failure, no money),
// otherwise UPI QR (UTR + payer UPI ID + payer name, optional screenshot).
import { z } from "zod";
import { db } from "@/lib/server/db";
import { paymentProvider } from "@/lib/server/payments";
import { paymentSchema, codeFor, normPhone } from "@/lib/server/validate";
import { ipOf, json } from "@/lib/server/request";

const testSchema = z.strictObject({
  reference: z.string().trim().toUpperCase().regex(/^AST27-[23456789A-HJ-NP-Z]{6}$/),
  phone: z.string().max(20).transform(normPhone).pipe(z.string()),
  simulate: z.enum(["success", "failure"]),
});

export async function POST(request) {
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  const provider = paymentProvider();
  const client = db({ ip: ipOf(request) });

  if (provider.id === "test") {
    const parsed = testSchema.safeParse({ reference: form.get("reference"), phone: form.get("phone"), simulate: form.get("simulate") });
    if (!parsed.success) return json({ ok: false, error: codeFor(parsed.error) }, 400);
    const res = await provider.confirmPayment(client, parsed.data);
    if (!res.ok) return json({ ok: false, error: res.error }, res.error === "rate_limited" ? 429 : 400);
    return json(res);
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
  if (!res.ok) return json({ ok: false, error: res.error }, res.error === "rate_limited" ? 429 : 400);
  return json(res);
}
