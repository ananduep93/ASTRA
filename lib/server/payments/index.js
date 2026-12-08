/**
 * Payments: which provider this run uses. Nothing else in the app knows how people pay.
 *
 *  - "test"     TEST MODE only (local `npm run dev` with ASTRA_TEST_MODE=true): no money moves,
 *               "Simulate payment success / failure" (lib/server/payments/test.js).
 *  - "razorpay" everywhere else: Razorpay Checkout + signature checks (lib/server/payments/razorpay.js).
 *
 * The old UPI QR + UTR flow was removed on 2026-12-09 (the simple flow); registrations paid that
 * way before still show in /admin.
 */
import "server-only";
import { razorpay } from "./razorpay";
import { testPayment } from "./test";
import { isTestMode } from "../testMode";

/** The provider for the current run: "test" in test mode, otherwise Razorpay. */
export function paymentProvider() {
  return isTestMode() ? testPayment : razorpay;
}
