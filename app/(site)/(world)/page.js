// One continuous story: the emblem dots form ASTRA 2027, a transmission goes out; the first
// scroll plays the hero -> index transition (the hero page tilts away, its dots flow into the
// first program's shape), the mission index (six featured missions, then "All 15 missions" to
// /programs) follows while the scene holds, then "Last year at ASTRA" (the 2026 reels and posters),
// then the off-white footer with the ASTRA 2027 wordmark. The 3D canvas, the menu and the register sheet live in the shared
// layout (app/(site)/(world)/layout.js); this page provides the real text, the buttons and the scroll length.
import HeroTitle from "@/components/Hero/HeroTitle";
import HeroCardsLink from "@/components/Hero/HeroCardsLink";
import Transmission from "@/components/Story/Transmission";
import MissionIndex from "@/components/Programs/MissionIndex";
import CardsOverlay from "@/components/Programs/CardsOverlay";
import ProgramDetail from "@/components/Programs/ProgramDetail";
import Hud from "@/components/HUD/Hud";
import ScrollReadout from "@/components/Debug/ScrollReadout";
import Footer from "@/components/Footer/Footer";
import Memories from "@/components/Memories/Memories";
import ProgramGrid from "@/components/Programs/ProgramGrid";
import HeroExit from "@/components/Story/HeroExit";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <>
      {/* The hero -> index gate (renders nothing; its effect starts once this page has hydrated). */}
      <HeroExit />
      <main>
        {/* The hero: a fixed sheet over the index (no scroll room); the first scroll plays the
            hero -> index transition (components/Story/HeroExit.jsx, lib/heroExit.js). */}
        <HeroTitle />
        {/* The hero's shortcut to the cards view: its own fixed layer (above the index under the sheet). */}
        <HeroCardsLink />
        <Transmission />
        <MissionIndex />
        {/* "Last year at ASTRA": dark, right after the missions (the finale screen was removed 2026-12-08). */}
        <Memories />
        {/* One dummy card per program (all 15). */}
        <ProgramGrid />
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
