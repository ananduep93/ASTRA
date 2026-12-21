// One continuous story: the emblem dots form ASTRA 2027, a transmission goes out; the hero simply
// scrolls away with the page (2026-12-17: no transition), then the programs row (every mission's
// card, swiped sideways; the page scroll is never held) while the scene holds, then how to join, the 2026 photos,
// the 2026 reels, then the off-white footer with the ASTRA 2027 wordmark. The 3D canvas, the menu and the register sheet live in the shared
// layout (app/(site)/(world)/layout.js); this page provides the real text, the buttons and the scroll length.
import HeroTitle from "@/components/Hero/HeroTitle";
import Transmission from "@/components/Story/Transmission";
import MissionRun from "@/components/Programs/MissionRun";
import CardsOverlay from "@/components/Programs/CardsOverlay";
import Hud from "@/components/HUD/Hud";
import ScrollReadout from "@/components/Debug/ScrollReadout";
import Footer from "@/components/Footer/Footer";
import Memories from "@/components/Memories/Memories";
import PhotoFlight from "@/components/Memories/PhotoFlight";
import Briefing from "@/components/Briefing/Briefing";
import HeroExit from "@/components/Story/HeroExit";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <>
      {/* The hero -> index gate (renders nothing; its effect starts once this page has hydrated). */}
      <HeroExit />
      <main>
        {/* The hero: a fixed sheet that scrolls away with the page over its room (.hero-room;
            components/Story/HeroExit.jsx, lib/heroExit.js mode "scroll"). */}
        <HeroTitle />
        <Transmission />
        <div className="hero-room" aria-hidden="true" />
        {/* Every mission's poster in a sideways run as you scroll down (2026-12-21, the new site's
            motion; the swipe row with the curved gallery: MissionRow.jsx, kept). */}
        <MissionRun />
        {/* How to join (register), right after the missions. */}
        <Briefing part="join" />
        {/* "Last year at ASTRA": a flight through the 2026 photos (2026-12-21, the new site's motion;
            the photo ring: <Memories part="photos" />). */}
        <PhotoFlight />
        {/* The mission briefing (countdown, numbers, run sheet, venue) is off the page for now
            (2026-12-16); it comes back with <Briefing part="details" /> here. */}
        {/* "About ASTRA": the statement, the facts and the squads, on its own screen. */}
        <Memories part="about" />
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
