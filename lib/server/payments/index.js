/**
 * Payments behind one small interface, so the rest of the app never knows HOW people pay.
 *
 * Today: "upi_qr". The participant pays the college UPI ID / QR, then reports the UTR, the UPI ID
 * they paid from and the account name (self-reported). An admin verifies it against the bank
 * statement in /admin/payments and approves or rejects.
 *
 * Adding a gateway later (Razorpay, Cashfree, ...) = one more provider here, nothing else changes:
 *   - startPayment(registration): create the order server-side for registration.amount_paise
 *     (the amount ALWAYS comes from the database row, never from the browser) and store
 *     payment_provider / provider_order_id on the row;
 *   - a webhook route (app/api/payments/webhook/route.js) that verifies the provider SIGNATURE
 *     with a server-only secret, re-checks the paid amount against registrations.amount_paise,
 *     then sets status = 'confirmed', payment_method = 'gateway', provider_payment_id, paid_at
 *     through a SECURITY DEFINER SQL function (like submit_upi_payment);
 *   - set ACTIVE_PROVIDER below.
 * The columns payment_provider / provider_order_id / provider_payment_id are already in the table.
 */
import "server-only";
import { upiQr } from "./upiQr";

const PROVIDERS = { upi_qr: upiQr };
const ACTIVE_PROVIDER = "upi_qr";

/** The payment method participants use right now. */
export function paymentProvider() {
  return PROVIDERS[ACTIVE_PROVIDER];
}
