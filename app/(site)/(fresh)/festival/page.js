import FreshRoot from "@/components/Fresh/FreshRoot";
import ProgramGrid from "@/components/Fresh/ProgramGrid";

export const metadata = { alternates: { canonical: "/festival" } };

export default function Home() {
  return (
    <FreshRoot>
      <ProgramGrid />
    </FreshRoot>
  );
}
