/** Small building blocks for the admin pages (server components, no client JS). */
import Link from "next/link";
import { rupeesText } from "@/lib/money";

export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "–";
export const fmtMoney = (paise) => (paise == null ? "–" : rupeesText(paise));
/** Plain words for each status (what an organiser needs to know). */
export const STATUS_WORDS = {
  pending_payment: "Unpaid",
  confirmed: "Paid",
  payment_submitted: "UPI, to check", // the student sent the UTR; an organiser verifies it in /admin/payments
  // Older status (before the simple Unpaid -> Paid flow), still shown for old rows:
  held: "Unpaid (old hold)",
  rejected: "Rejected",
  expired: "Expired",
  cancelled: "Cancelled",
};
export const statusText = (s) => STATUS_WORDS[s] ?? String(s ?? "").replace(/_/g, " ");
export const one = (v) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Marks a registration made in TEST MODE (is_test = true). */
export function TestBadge({ on }) {
  return on ? <span className="adm-badge adm-badge--test" title="Test registration (is_test)">TEST</span> : null;
}

export function Badge({ status }) {
  return <span className="adm-badge" data-s={status}>{statusText(status)}</span>;
}

/** ?ok= / ?err= messages set by the server actions after a redirect. */
export function Notice({ sp }) {
  if (sp?.ok) return <p className="adm-notice" role="status">{one(sp.ok).slice(0, 200)}</p>;
  if (sp?.err) return <p className="adm-notice" data-kind="err" role="alert">{one(sp.err).slice(0, 200)}</p>;
  return null;
}

/** What to show when requireAdmin() says no. */
export function Gate({ state }) {
  if (state === "forbidden" || state === "denied") {
    return (
      <div className="adm-empty" role="alert">
        <p><strong>Permission denied.</strong> Your role can&apos;t open this page.</p>
        <p><Link href="/admin">Back to the dashboard</Link></p>
      </div>
    );
  }
  return (
    <div className="adm-empty" role="alert">
      <p><strong>The database is unreachable.</strong> Check the server environment variables (docs/ADMIN.md) and try again.</p>
    </div>
  );
}

export function Empty({ children }) {
  return <p className="adm-empty">{children}</p>;
}

export function Loading() {
  return <p className="adm-sub" aria-live="polite">Loading…</p>;
}

/** Link to the same page with some search params changed. */
export function hrefWith(base, sp, changes) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(sp ?? {})) if (v && !["ok", "err"].includes(k)) u.set(k, one(v));
  for (const [k, v] of Object.entries(changes)) (v == null || v === "" ? u.delete(k) : u.set(k, String(v)));
  const q = u.toString();
  return q ? `${base}?${q}` : base;
}
