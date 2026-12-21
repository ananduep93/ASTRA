// The home page (2026-12-21 redesign, "Stage Lights"): ONE continuous scroll from the loader to the
// footer. Each part slides over the one before it:
//   loader -> hero (ASTRA cut out of the dark, a zoom through the letters into the 2026 stage)
//   -> programs (paper, a sideways run through all of them as you scroll down)
//   -> ASTRA 2026 photos (a flight through them in depth) -> reels -> about -> the orange footer.
import FreshRoot from "@/components/Fresh/FreshRoot";
import Hero from "@/components/Fresh/Hero";
import ProgramRun from "@/components/Fresh/ProgramRun";
import PhotoTunnel from "@/components/Fresh/PhotoTunnel";
import ReelStage from "@/components/Fresh/ReelStage";
import Finale from "@/components/Fresh/Finale";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <FreshRoot>
      <Hero />
      <ProgramRun />
      <PhotoTunnel />
      <ReelStage />
      <Finale />
    </FreshRoot>
  );
}
