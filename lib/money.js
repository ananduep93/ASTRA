/**
 * Paise (integer) -> "₹1,000". Display only; all money maths stays in integer paise.
 * One formatter, made once: toLocaleString builds a new one on every call, which cost
 * ~15 ms per render of the mission file on a slow phone (45 amounts per render).
 */
let inr = null;
export const rupeesText = (paise) => {
  inr ??= new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
  return `₹${inr.format(paise / 100)}`;
};
