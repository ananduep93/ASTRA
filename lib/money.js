/** Paise (integer) -> "₹1,000". Display only; all money maths stays in integer paise. */
export const rupeesText = (paise) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
