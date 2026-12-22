/**
 * Razorpay (online payment). Server-only: the key secret and the webhook secret never leave here.
 *
 * Flow (docs/BACKEND.md):
 *  1. createOrder: the amount comes from OUR database (registrations.amount_paise), never from the
 *     browser. Razorpay order receipt = our reference. The order id is stored on the registration.
 *  2. The browser opens Razorpay Checkout with that order id (the card / UPI details are entered on
 *     Razorpay's own window). On success Razorpay gives the browser order_id, payment_id, signature.
 *  3. verifyCheckout: HMAC-SHA256(order_id|payment_id, key secret) must equal the signature; then the
 *     payment is read back from Razorpay (amount, method, status) and the database marks the
 *     registration Paid only if the amount equals the fee.
 *  4. handleWebhook: the same, for when the student closes the tab before step 3 (Razorpay calls us
 *     directly; HMAC-SHA256 of the raw body with the webhook secret). Repeats are harmless.
 */
import "server-only";
import crypto from "node:crypto";
import Razorpay from "razorpay";
import { env, hasRazorpay } from "../env.js";
import { rpc } from "../db.js";

let instance = null;
const rz = () => (instance ??= new Razorpay({ key_id: env.razorpayKeyId, key_secret: env.razorpayKeySecret }));

/** Constant-time check of a hex HMAC-SHA256 signature. */
export function hmacOk(message, signature, secret) {
  if (typeof message !== "string" || typeof signature !== "string" || !secret || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const want = crypto.createHmac("sha256", secret).update(message).digest();
  const got = Buffer.from(signature, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

const ORDER_ID = /^order_[A-Za-z0-9]{6,40}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/;

/**
 * Record a captured payment. The registration is found by its stored order id. If the student opened
 * a newer order meanwhile, the paid order is read from Razorpay and matched by its receipt, which only
 * this server writes. (A payment's notes come from the browser, so they never choose the registration.)
 */
async function record(client, pay, orderId, api) {
  const args = { p_order_id: orderId, p_receipt: null, p_payment_id: pay.id, p_amount: pay.amount, p_mode: pay.method ?? null };
  const res = await rpc(client, "confirm_gateway_payment", args);
  if (res?.error !== "not_found" || !(api || hasRazorpay())) return res;
  let order;
  try {
    order = await (api ?? rz()).orders.fetch(orderId);
  } catch {
    console.error("[razorpay] order fetch failed");
    return { ok: false, error: "unavailable" }; // the webhook is sent again later
  }
  if (order?.id !== orderId || typeof order.receipt !== "string") return res;
  return rpc(client, "confirm_gateway_payment", { ...args, p_receipt: order.receipt });
}

export const razorpay = {
  id: "razorpay",

  /** { reference, phone } -> { ok, checkout } : what the browser needs to open Razorpay Checkout. */
  async createOrder(client, { reference, phone }) {
    if (!hasRazorpay()) return { ok: false, error: "unavailable" };
    const reg = await rpc(client, "get_payable_registration", { p_reference: reference, p_phone: phone });
    if (!reg?.ok) return { ok: false, error: reg?.error ?? "server" };
    if (reg.status === "confirmed") return { ok: false, error: "already_paid" };
    if (reg.status !== "pending_payment" || reg.is_test || !(reg.amount_paise > 0)) return { ok: false, error: "wrong_status" };
    let order;
    try {
      order = await rz().orders.create({
        amount: reg.amount_paise,
        currency: "INR",
        receipt: reg.reference,
        payment_capture: true, // captured at once: no money left "authorized" and refunded later
        notes: { reference: reg.reference, program: String(reg.program).slice(0, 120) },
      });
    } catch {
      console.error("[razorpay] order create failed"); // no details: they can include request data
      return { ok: false, error: "unavailable" };
    }
    if (!ORDER_ID.test(order?.id ?? "") || order.amount !== reg.amount_paise) return { ok: false, error: "server" };
    const saved = await rpc(client, "set_gateway_order", {
      p_reference: reg.reference,
      p_phone: phone,
      p_order_id: order.id,
      p_amount: order.amount,
    });
    if (!saved?.ok) return { ok: false, error: saved?.error ?? "server" };
    return {
      ok: true,
      checkout: {
        key: env.razorpayKeyId,
        orderId: order.id,
        amount: order.amount,
        currency: "INR",
        description: String(reg.program).slice(0, 120),
        reference: reg.reference,
        prefill: { name: reg.name, email: reg.email, contact: reg.phone },
      },
    };
  },

  /** The checkout success callback: { orderId, paymentId, signature } (zod-checked by the route). */
  async verifyCheckout(client, { orderId, paymentId, signature }, api = null) {
    if (!hasRazorpay()) return { ok: false, error: "unavailable" };
    if (!hmacOk(`${orderId}|${paymentId}`, signature, env.razorpayKeySecret)) return { ok: false, error: "bad_signature" };
    let p;
    try {
      p = await (api ?? rz()).payments.fetch(paymentId);
    } catch {
      console.error("[razorpay] payment fetch failed");
      return { ok: false, error: "unavailable" }; // the webhook still records it
    }
    if (p?.id !== paymentId || p.order_id !== orderId) return { ok: false, error: "bad_signature" };
    // "authorized" = the bank approved it and Razorpay captures it within moments (payment_capture
    // is on); it is marked Paid only once captured, by the webhook. The student sees "confirming".
    if (p.status === "authorized") return { ok: true, status: "processing" };
    if (p.status !== "captured") return { ok: false, error: "not_paid" };
    if (p.currency !== "INR") return { ok: false, error: "amount_mismatch" };
    const res = await record(client, p, orderId, api);
    if (!res?.ok) return { ok: false, error: res?.error ?? "server" };
    return { ok: true, reference: res.reference, status: res.status, already: Boolean(res.already) };
  },

  /**
   * Webhook: rawBody is the request body exactly as received (the signature covers those bytes).
   * Returns { status, body } for the route. 200 for anything handled or deliberately ignored
   * (so Razorpay stops retrying), 400 for a bad signature, 500 to make Razorpay retry later.
   */
  async handleWebhook(client, rawBody, signature, api = null) {
    if (!env.razorpayWebhookSecret) return { status: 503, body: { ok: false } };
    if (!hmacOk(rawBody, signature, env.razorpayWebhookSecret)) return { status: 400, body: { ok: false } };
    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return { status: 400, body: { ok: false } };
    }
    const pay = event?.payload?.payment?.entity;
    const ord = event?.payload?.order?.entity;
    if (!["payment.captured", "order.paid"].includes(event?.event) || !pay) return { status: 200, body: { ok: true, ignored: true } };
    const orderId = pay.order_id ?? ord?.id;
    if (!ORDER_ID.test(orderId ?? "") || !PAYMENT_ID.test(pay.id ?? "") || pay.currency !== "INR" || pay.status !== "captured") {
      return { status: 200, body: { ok: true, ignored: true } };
    }
    const res = await record(client, pay, orderId, api);
    if (res?.ok) return { status: 200, body: { ok: true }, paidReference: res.already ? null : res.reference };
    if (["server", "unavailable"].includes(res?.error)) return { status: 500, body: { ok: false } };
    console.warn(`[razorpay] webhook not applied: ${res?.error}`); // e.g. amount_mismatch (noted on the row) / not_found
    return { status: 200, body: { ok: true, applied: false } };
  },
};
