// The home page (2026-12-21 redesign, "Stage Lights"): ONE continuous scroll from the loader to the
// footer. Each part slides over the one before it:
//   (the cinematic intro, components/Story/CinematicIntro.jsx, on every fresh load)
//   hero (the intro's ASTRA 2027 title card, kept: the intro fades into it, and it is there again
//   when you scroll back to the top)
//   programs (paper, a sideways run through all of them as you scroll down; the card grid is
//   its own page, /programs, from the navbar)
//   -> ASTRA 2026 photos (a flight through them in depth) -> reels -> about -> the orange footer.
import FreshRoot from "@/components/Fresh/FreshRoot";
import TitleHero from "@/components/Fresh/TitleHero";
import ProgramRun from "@/components/Fresh/ProgramRun";
import PhotoTunnel from "@/components/Fresh/PhotoTunnel";
import ReelStage from "@/components/Fresh/ReelStage";
import Finale from "@/components/Fresh/Finale";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <FreshRoot>
      <TitleHero />
      <ProgramRun />
      <PhotoTunnel />
      <ReelStage />
      <Finale />
    </FreshRoot>
  );
}
