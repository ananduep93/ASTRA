import FreshRoot from "@/components/Fresh/FreshRoot";
import TitleHero from "@/components/Fresh/TitleHero";
import ProgramRun from "@/components/Fresh/ProgramRun";
import Finale from "@/components/Fresh/Finale";

export const metadata = { alternates: { canonical: "/festival" } };

export default function Home() {
  return (
    <FreshRoot>
      <TitleHero />
      <ProgramRun />
      <Finale />
    </FreshRoot>
  );
}
