/**
 * One Google Sheets backup row (14 columns, in the order of the sheet's header row) from a
 * registrations row. Pure so the unit tests can check it. Used by sheetsBackup.js.
 * No email, no notes, no payment IDs: only what the organisers asked to keep.
 */
import { collegeOf } from "../collegeName.js";

const STATUS = { pending_payment: "Unpaid", confirmed: "Paid", held: "Unpaid", payment_submitted: "Awaiting verification", rejected: "Rejected", expired: "Expired", cancelled: "Cancelled" };

function paymentText(r) {
  if (r.status === "confirmed" && r.amount_paise === 0) return "Free";
  if (r.payment_method === "cash") return r.status === "confirmed" ? "Cash at desk" : "Cash at desk (not yet paid)";
  if (r.payment_provider === "razorpay") return r.status === "confirmed" ? `Online (Razorpay${r.payment_mode ? `, ${r.payment_mode}` : ""})` : "Online (not yet paid)";
  if (r.payment_method === "test") return "Test payment";
  if (r.payment_method === "upi_qr") return r.status === "confirmed" ? "UPI QR" : "UPI QR (awaiting verification)";
  return "Not chosen yet";
}

const ist = () =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" }).format(new Date());

export function rowFor(r, event) {
  const members = Array.isArray(r.team_members) ? r.team_members : [];
  return [
    ist(),
    event,
    r.reference,
    r.student_name,
    r.phone,
    r.program_name,
    STATUS[r.status] ?? r.status,
    paymentText(r),
    (r.amount_paise / 100).toFixed(2),
    collegeOf(r),
    r.course,
    r.year,
    r.team_name ?? "",
    members.map((m) => [m.name, m.phone].filter(Boolean).join(" ")).join("; "),
  ];
}

