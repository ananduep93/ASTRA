/**
 * Admin idle timeout: a small httpOnly cookie "<userId>.<lastSeenMs>.<signature>", signed with
 * HMAC-SHA256 (key derived from the server secret), refreshed on every admin request by proxy.js.
 * Older than IDLE_MS (or tampered) = signed out. Web Crypto, so it runs in the proxy and the server.
 * No "server-only" import here because proxy.js uses it; it only reads server env vars.
 */
export const IDLE_COOKIE = "astra_adm_seen";
export const IDLE_MS = 30 * 60 * 1000;
export const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
};

const enc = new TextEncoder();
let keyPromise;
function key() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) return null;
  keyPromise ??= crypto.subtle.importKey("raw", enc.encode(`astra-idle:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return keyPromise;
}
const b64 = (buf) => Buffer.from(buf).toString("base64url");

export async function signSeen(userId, now = Date.now()) {
  const k = await key();
  if (!k) return null;
  const body = `${userId}.${now}`;
  return `${body}.${b64(await crypto.subtle.sign("HMAC", k, enc.encode(body)))}`;
}

/** True when the cookie is genuine, belongs to userId and is fresh. */
export async function checkSeen(value, userId, now = Date.now()) {
  const k = await key();
  if (!k || !value) return false;
  const [uid, ts, sig] = String(value).split(".");
  if (uid !== userId || !/^\d+$/.test(ts ?? "") || !sig) return false;
  const ok = await crypto.subtle.verify("HMAC", k, Buffer.from(sig, "base64url"), enc.encode(`${uid}.${ts}`));
  return ok && now - Number(ts) < IDLE_MS;
}
