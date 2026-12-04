/**
 * UPI QR + UTR: manual verification by an admin.
 * submit(): records the participant's self-reported UTR, payer UPI ID and payer name, and
 * optionally a screenshot in the PRIVATE storage bucket "payment-proofs".
 */
import "server-only";
import { rpc } from "../db";
import { getUpi } from "../publicData";

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** The real file type from its first bytes (the browser's label is not trusted). */
function sniff(buf) {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export const upiQr = {
  id: "upi_qr",

  /** What the payment step shows: the college UPI ID / payee and the QR image. */
  async createPayment(_registration, { ip } = {}) {
    const upi = await getUpi(ip);
    return { provider: "upi_qr", qr: "/payments/upi-qr.png", ...upi };
  },

  /** Check an optional screenshot BEFORE anything is recorded. Returns { ok, upload? } or { ok:false, error }. */
  async readProof(file) {
    if (!file || typeof file !== "object" || !file.size) return { ok: true, upload: null };
    if (file.size > MAX_BYTES) return { ok: false, error: "file_too_big" };
    const buf = await file.arrayBuffer();
    const type = sniff(buf);
    if (!type) return { ok: false, error: "file_type" };
    return { ok: true, upload: { buf, type } };
  },

  /**
   * client: server data client. v: { reference, phone, utr, payer_upi_id, payer_name } (zod-checked).
   * Returns { ok, reference, status, screenshot } without any internal id.
   */
  async confirmPayment(client, v, upload) {
    const res = await rpc(client, "submit_upi_payment", {
      p_reference: v.reference,
      p_phone: v.phone,
      p_utr: v.utr,
      p_payer_upi_id: v.payer_upi_id,
      p_payer_name: v.payer_name,
    });
    if (!res?.ok) return { ok: false, error: res?.error ?? "server" };
    let screenshot = "none";
    if (upload && res.id) {
      const path = `${res.id}/${Date.now()}.${TYPES[upload.type]}`;
      const { error } = await client.storage.from("payment-proofs").upload(path, upload.buf, { contentType: upload.type, upsert: false });
      if (!error && (await rpc(client, "set_payment_screenshot", { p_registration_id: res.id, p_path: path })) === true) screenshot = "saved";
      else screenshot = "failed"; // the payment is recorded; the admin checks the UTR anyway
    }
    return { ok: true, reference: res.reference, status: res.status, screenshot };
  },
};
