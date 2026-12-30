import CinematicIntro from "@/components/Story/CinematicIntro";
import FreshRoot from "@/components/Fresh/FreshRoot";
import ProgramRun from "@/components/Fresh/ProgramRun";
import TitleHero from "@/components/Fresh/TitleHero";

export const metadata = { alternates: { canonical: "/festival" } };

export default function Home() {
  return (
    <FreshRoot>
      <CinematicIntro />
      <TitleHero />
      <ProgramRun />
    </FreshRoot>
  );
}
