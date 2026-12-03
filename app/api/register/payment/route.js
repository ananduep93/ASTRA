// POST /api/register/payment (multipart form): reference + phone + UTR, optional screenshot.
// The screenshot goes to the PRIVATE bucket "payment-proofs"; admins see it through short signed URLs.
import { db, rpc } from "@/lib/server/db";
import { paymentSchema, codeFor } from "@/lib/server/validate";
import { ipOf, json } from "@/lib/server/request";

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** Check the file really is the image type it claims (magic bytes), not just the label. */
function sniff(buf) {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export async function POST(request) {
  const ip = ipOf(request);
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  const parsed = paymentSchema.safeParse({ reference: form.get("reference"), phone: form.get("phone"), utr: form.get("utr") });
  if (!parsed.success) return json({ ok: false, error: codeFor(parsed.error) }, 400);

  // Check the optional file BEFORE recording the payment.
  const file = form.get("screenshot");
  let upload = null;
  if (file && typeof file === "object" && file.size > 0) {
    if (file.size > MAX_BYTES) return json({ ok: false, error: "file_too_big" }, 400);
    const buf = await file.arrayBuffer();
    const type = sniff(buf);
    if (!type || !TYPES[type]) return json({ ok: false, error: "file_type" }, 400);
    upload = { buf, type };
  }

  const client = db({ ip });
  const res = await rpc(client, "submit_payment", { p_reference: parsed.data.reference, p_phone: parsed.data.phone, p_utr: parsed.data.utr });
  if (!res?.ok) return json({ ok: false, error: res?.error ?? "server" }, res?.error === "rate_limited" ? 429 : 400);

  let screenshot = "none";
  if (upload && res.payment_id) {
    const path = `${res.registration_id}/${res.payment_id}.${TYPES[upload.type]}`;
    const { error } = await client.storage.from("payment-proofs").upload(path, upload.buf, { contentType: upload.type, upsert: false });
    if (!error) {
      await rpc(client, "set_payment_screenshot", { p_payment_id: res.payment_id, p_path: path });
      screenshot = "saved";
    } else {
      screenshot = "failed"; // the payment is recorded; the admin checks the UTR anyway
    }
  }
  // Never send internal ids back.
  return json({ ok: true, reference: res.reference, status: res.status, screenshot });
}
