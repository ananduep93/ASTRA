/**
 * Payments behind ONE small interface. Nothing else in the app knows how people pay.
 *
 *   PaymentProvider {
 *     id                                  -> stored in registrations.payment_provider
 *     createPayment(registration, ctx)    -> what the payment step shows (public, no secrets)
 *     readProof(file)                     -> optional upload check before anything is recorded
 *     confirmPayment(client, input, proof)-> records the payment in the database
 *   }
 *
 * Implemented: "test" (TEST MODE only, no money moves) and "upi_qr" (pay the college UPI ID / QR,
 * then report UTR + payer UPI ID + name; an admin verifies against the bank statement).
 * Later: "gateway". What it needs is written in docs/BACKEND.md ("Adding a payment gateway"):
 * server-created order, webhook with signature check, amount re-checked on the server, idempotent
 * webhook handling. The columns payment_provider / provider_order_id / provider_payment_id exist.
 */
import "server-only";
import { upiQr } from "./upiQr";
import { testPayment } from "./test";
import { isTestMode } from "../testMode";

/** The provider for the current run: "test" in test mode, otherwise the real one. */
export function paymentProvider() {
  return isTestMode() ? testPayment : upiQr;
}
