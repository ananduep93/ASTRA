/**
 * TEST MODE switch (server-side only).
 *
 * ON only when ALL of these hold:
 *   - ASTRA_TEST_MODE=true (set ONLY in .env.local, never in Vercel)
 *   - NODE_ENV is not "production"  (so: `npm run dev`, not `npm start` / a deployed build)
 *   - VERCEL_ENV is not "production"
 * If ASTRA_TEST_MODE is ever present in a production run it is IGNORED: one warning in the server
 * log, and visitors see exactly the normal site.
 *
 * What it does when on: every program behaves as registration-open with its DRAFT fee (marked
 * "TEST"), registrations are saved for real with is_test = true, and the payment step is a
 * "TEST PAYMENT" panel (lib/server/payments/test.js). The real registration_open / fee_confirmed
 * values in the database are never changed.
 */
import "server-only";

let warned = false;

/** `env` is a parameter so tests can pass a fake environment. */
export function isTestMode(env = process.env) {
  if (String(env.ASTRA_TEST_MODE ?? "").toLowerCase() !== "true") return false;
  const production = env.NODE_ENV === "production" || env.VERCEL_ENV === "production";
  if (production) {
    if (!warned) {
      console.warn("[astra] ASTRA_TEST_MODE is set in a production run: IGNORED. Remove it from this environment.");
      warned = true;
    }
    return false;
  }
  return true;
}
