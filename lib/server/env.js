/**
 * Server-only configuration. None of these names start with NEXT_PUBLIC_, so Next.js never
 * puts them in a browser bundle; `server-only` makes the build fail if a client file imports this.
 * Values live in .env.local (local) and in the Vercel project settings (production).
 */
import "server-only";

export const env = {
  url: process.env.SUPABASE_URL ?? "",
  publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY ?? "", // admin login sessions only
  secretKey: process.env.SUPABASE_SECRET_KEY ?? "", // data access, bypasses RLS: never leaves the server
  upiId: process.env.UPI_ID ?? "",
  upiPayee: process.env.UPI_PAYEE ?? "",
  // Razorpay (dashboard -> Account & Settings -> API Keys / Webhooks). Test keys start rzp_test_.
  // The key id is public (the checkout needs it); the key secret and webhook secret never leave the server.
  // Unset = no "Pay online" option: the UPI QR and cash at the desk still work.
  razorpayKeyId: process.env.RAZORPAY_KEY_ID ?? "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET ?? "",
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? "",
  // Google Sheets backup (add-only): the Apps Script web app URL and its shared secret (docs/SHEETS_BACKUP.md).
  sheetsBackupUrl: process.env.GOOGLE_SHEETS_BACKUP_URL ?? "",
  sheetsBackupSecret: process.env.GOOGLE_SHEETS_BACKUP_SECRET ?? "",
};

export const hasDb = () => Boolean(env.url && env.secretKey);
export const hasRazorpay = () => /^rzp_(test|live)_[A-Za-z0-9]{8,32}$/.test(env.razorpayKeyId) && env.razorpayKeySecret.length >= 16;
export const hasSheetsBackup = () =>
  /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.sheetsBackupUrl) && env.sheetsBackupSecret.length >= 32;
export const hasAuth =() => Boolean(env.url && env.publishableKey);
