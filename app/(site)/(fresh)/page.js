// The home page (2026-12-21 redesign, "Stage Lights"): ONE continuous scroll from the loader to the
// footer. Each part slides over the one before it:
//   hero (the 2026 stage, ASTRA, two buttons; no loader intro for now)
//   -> programs (paper: category chips and every program in a list / grid, normal scroll)
//   -> ASTRA 2026 photos (a flight through them in depth) -> reels -> about -> the orange footer.
import FreshRoot from "@/components/Fresh/FreshRoot";
import Hero from "@/components/Fresh/Hero";
import ProgramGrid from "@/components/Fresh/ProgramGrid";
import PhotoTunnel from "@/components/Fresh/PhotoTunnel";
import ReelStage from "@/components/Fresh/ReelStage";
import Finale from "@/components/Fresh/Finale";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <FreshRoot>
      <Hero />
      <ProgramGrid />
      <PhotoTunnel />
      <ReelStage />
      <Finale />
    </FreshRoot>
  );
}
