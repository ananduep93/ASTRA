/**
 * TEST payment provider: only ever used when lib/server/testMode.js says test mode is on.
 * No money moves. "Simulate payment success" marks the test registration Paid (like a real
 * Razorpay payment); "Simulate payment failure" leaves it Unpaid. The database refuses this on
 * non-test rows.
 */
import "server-only";
import { rpc } from "../db";

export const testPayment = {
  id: "test",

  /** input: { reference, phone, simulate: "success" | "failure" } */
  async confirmPayment(client, input) {
    const res = await rpc(client, "submit_test_payment", {
      p_reference: input.reference,
      p_phone: input.phone,
      p_success: input.simulate === "success",
    });
    if (!res?.ok) return { ok: false, error: res?.error ?? "server" };
    return { ok: true, reference: res.reference, status: res.status };
  },
};
