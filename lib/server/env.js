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
  // Google Sheets backup (add-only): the Apps Script web app URL and its shared secret (docs/SHEETS_BACKUP.md).
  sheetsBackupUrl: process.env.GOOGLE_SHEETS_BACKUP_URL ?? "",
  sheetsBackupSecret: process.env.GOOGLE_SHEETS_BACKUP_SECRET ?? "",
};

export const hasDb = () => Boolean(env.url && env.secretKey);
export const hasSheetsBackup = () =>
  /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.sheetsBackupUrl) && env.sheetsBackupSecret.length >= 32;
export const hasAuth =() => Boolean(env.url && env.publishableKey);
