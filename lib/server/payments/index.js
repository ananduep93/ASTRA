/**
 * Payments: which provider this run uses. Nothing else in the app knows how people pay.
 *
 *  - "test"     TEST MODE only (local `npm run dev` with ASTRA_TEST_MODE=true): no money moves,
 *               "Simulate payment success / failure" (lib/server/payments/test.js).
 *  - "upi_qr" everywhere else: the college UPI QR + a UTR an admin verifies (lib/server/payments/upiQr.js).
 *
 * Plus, next to the UPI QR, Razorpay Checkout (lib/server/payments/razorpay.js) when its keys are set
 * (onlinePayment()). Razorpay was removed on 2026-12-14 (no account without a college affiliation) and
 * came back on 2026-12-17 with test keys: live payments need Razorpay to approve the account first.
 */
import "server-only";
import { upiQr } from "./upiQr";
import { razorpay } from "./razorpay";
import { hasRazorpay } from "../env";
import { testPayment } from "./test";
import { isTestMode } from "../testMode";

/** The provider for the current run: "test" in test mode, otherwise the UPI QR. */
export function paymentProvider() {
  return isTestMode() ? testPayment : upiQr;
}

/** Razorpay Checkout, or null when its keys are not set or in test mode (no real gateway in test mode). */
export function onlinePayment() {
  return !isTestMode() && hasRazorpay() ? razorpay : null;
}
