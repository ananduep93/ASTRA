// One continuous story: the emblem dots form ASTRA 2027, a transmission goes out; the first
// scroll plays the hero -> index transition (the hero page tilts away, its dots flow into the
// first program's shape), the mission index (six featured missions, then "All 15 missions" to
// /programs) follows while the scene holds, then how to join, the 2026 posters, the briefing
// (countdown, numbers, run sheet with coordinators), the 2026 reels, then the off-white footer with the ASTRA 2027 wordmark. The 3D canvas, the menu and the register sheet live in the shared
// layout (app/(site)/(world)/layout.js); this page provides the real text, the buttons and the scroll length.
import HeroTitle from "@/components/Hero/HeroTitle";
import Transmission from "@/components/Story/Transmission";
import MissionIndex from "@/components/Programs/MissionIndex";
import CardsOverlay from "@/components/Programs/CardsOverlay";
import Hud from "@/components/HUD/Hud";
import ScrollReadout from "@/components/Debug/ScrollReadout";
import Footer from "@/components/Footer/Footer";
import Memories from "@/components/Memories/Memories";
import Briefing from "@/components/Briefing/Briefing";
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
        <Transmission />
        <MissionIndex />
        {/* How to join (register), right after the missions. */}
        <Briefing part="join" />
        {/* "Last year at ASTRA": the 2026 posters. */}
        <Memories part="photos" />
        {/* The mission briefing: countdown, the numbers, the run sheet with each coordinator's number, the venue. */}
        <Briefing part="details" />
        {/* "Last year at ASTRA": the 2026 reels. */}
        <Memories part="reels" />
        {/* Then the off-white footer rises over it (the wipe). */}
        <Footer />
        <Hud />
        <ScrollReadout />
      </main>
      {/* Outside <main>: the cards overlay makes <main> inert while open, never itself. */}
      <CardsOverlay />
    </>
  );
}
