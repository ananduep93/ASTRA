/**
 * Payments: which provider this run uses. Nothing else in the app knows how people pay.
 *
 *  - "test"     TEST MODE only (local `npm run dev` with ASTRA_TEST_MODE=true): no money moves,
 *               "Simulate payment success / failure" (lib/server/payments/test.js).
 *  - "upi_qr" everywhere else: the college UPI QR + a UTR an admin verifies (lib/server/payments/upiQr.js).
 *
 * No payment gateway: Razorpay and Cashfree were tried and removed (2026-12-14), because neither could be
 * opened without a college affiliation. Registrations paid through Razorpay before still show in /admin.
 */
import "server-only";
import { upiQr } from "./upiQr";
import { testPayment } from "./test";
import { isTestMode } from "../testMode";

/** The provider for the current run: "test" in test mode, otherwise the UPI QR. */
export function paymentProvider() {
  return isTestMode() ? testPayment : upiQr;
}
