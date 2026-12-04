/**
 * TEST payment provider: only ever used when lib/server/testMode.js says test mode is on.
 * No money moves. "Simulate payment success" stores a fake TEST-XXXXXXXXXX UTR from payer
 * test@upi (status payment_submitted, an admin still approves). "Simulate payment failure"
 * records nothing; the seat hold keeps running. The database refuses this on non-test rows.
 */
import "server-only";
import { rpc } from "../db";

export const testPayment = {
  id: "test",

  createPayment() {
    return { provider: "test", label: "TEST PAYMENT — no money is charged" };
  },

  async readProof() {
    return { ok: true, upload: null };
  },

  /** input: { reference, phone, simulate: "success" | "failure" } */
  async confirmPayment(client, input) {
    const res = await rpc(client, "submit_test_payment", {
      p_reference: input.reference,
      p_phone: input.phone,
      p_success: input.simulate === "success",
    });
    if (!res?.ok) return { ok: false, error: res?.error ?? "server" };
    return { ok: true, reference: res.reference, status: res.status, utr: res.utr };
  },
};
