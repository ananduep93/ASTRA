// /shipping: a policy page Razorpay checks (text in data/legal.js).
import LegalPage, { legalMetadata } from "@/components/Legal/LegalPage";

export const metadata = legalMetadata("shipping");

export default function Page() {
  return <LegalPage page="shipping" />;
}
