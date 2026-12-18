// /terms: a policy page Razorpay checks (text in data/legal.js).
import LegalPage, { legalMetadata } from "@/components/Legal/LegalPage";

export const metadata = legalMetadata("terms");

export default function Page() {
  return <LegalPage page="terms" />;
}
