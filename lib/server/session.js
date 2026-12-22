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

/**
 * A device that has signed in before: cookie "<deviceId>.<signature over id + email>". It gives no
 * access; it only lets that admin's own device keep its own failure count, so a stranger typing
 * wrong passwords for the admin's email cannot lock the admin out.
 */
export const DEVICE_COOKIE = "astra_adm_dev";
export const DEVICE_MAX_AGE = 60 * 60 * 24 * 180;
const deviceBody = (id, email) => enc.encode(`device:${id}:${email}`);

export async function signDevice(email, id = crypto.randomUUID()) {
  const k = await key();
  if (!k) return null;
  return `${id}.${b64(await crypto.subtle.sign("HMAC", k, deviceBody(id, email)))}`;
}

/** The device id when the cookie is genuine and was given for this email, else null. */
export async function knownDevice(value, email) {
  const k = await key();
  if (!k || !value) return null;
  const [id, sig, extra] = String(value).split(".");
  if (!/^[0-9a-f-]{36}$/.test(id) || !sig || extra !== undefined) return null;
  return (await crypto.subtle.verify("HMAC", k, Buffer.from(sig, "base64url"), deviceBody(id, email))) ? id : null;
}

/**
 * Failed-login limits per 15 minutes: [{ bucket, max }]. All must have room; a failure counts in all.
 * Known device: only its own 5. Anyone else: 5 per network + email, and 50 per email in total
 * (slows guessing from many networks; it never blocks a known device).
 */
export function loginLimits({ ip, email, device }) {
  if (device) return [{ bucket: `login-fail:dev:${device}`, max: 5 }];
  return [
    { bucket: `login-fail:ip:${ip}:${email}`, max: 5 },
    { bucket: `login-fail:all:${email}`, max: 50 },
  ];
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
