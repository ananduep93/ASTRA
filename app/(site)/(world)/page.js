// One continuous story: the emblem dots form ASTRA 2027, a transmission goes out; the first
// scroll plays the hero -> index transition (the hero page tilts away, its dots flow into the
// first program's shape), the mission index (six featured missions, then "All 15 missions" to
// /programs) follows while the scene holds, then the finale, where the dots gather into the logo,
// then the off-white footer. The 3D canvas, the menu and the register sheet live in the shared
// layout (app/(site)/(world)/layout.js); this page provides the real text, the buttons and the scroll length.
import HeroTitle from "@/components/Hero/HeroTitle";
import Transmission from "@/components/Story/Transmission";
import MissionIndex from "@/components/Programs/MissionIndex";
import CardsOverlay from "@/components/Programs/CardsOverlay";
import ProgramDetail from "@/components/Programs/ProgramDetail";
import Finale from "@/components/Story/Finale";
import Hud from "@/components/HUD/Hud";
import ScrollReadout from "@/components/Debug/ScrollReadout";
import Footer from "@/components/Footer/Footer";
import Memories from "@/components/Memories/Memories";
import HeroExit from "@/components/Story/HeroExit";
import { finale as FIN, touchScroll } from "@/lib/motion";

export const metadata = { alternates: { canonical: "/" } };

/** Scroll room for a fixed part of the story (removed in static mode). Touch screens get more (CSS, no reload jump). */
function Spacer({ vh }) {
  return (
    <div
      aria-hidden="true"
      className="journey-spacer"
      style={{ "--journey-spacer": `${vh}svh`, "--touch-length": touchScroll.lengthMultiplier }}
    />
  );
}

export default function Home() {
  return (
    <>
      {/* The hero -> index gate (renders nothing; its effect starts once this page has hydrated). */}
      <HeroExit />
      <main>
        {/* The hero: a fixed sheet over the index (no scroll room); the first scroll plays the
            hero -> index transition (components/Story/HeroExit.jsx, lib/heroExit.js). */}
        <HeroTitle />
        <Transmission />
        <MissionIndex />
        <Spacer vh={FIN.vh} />
        <Finale />
        {/* "Last year at ASTRA": dark, scrolls up over the formed finale (its top ends the finale). */}
        <Memories />
        {/* Then the off-white footer rises over it (the wipe). */}
        <Footer />
        <Hud />
        <ScrollReadout />
      </main>
      {/* Outside <main>: the cards overlay and the detail make <main> inert while open, never themselves. */}
      <CardsOverlay />
      <ProgramDetail />
    </>
  );
}
