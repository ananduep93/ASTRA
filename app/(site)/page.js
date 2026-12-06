// One continuous story: the emblem dots form ASTRA 2027, a transmission goes out; the first
// scroll plays the hero -> index transition (the hero page tilts away, its dots flow into the
// first program's shape), the mission index (a normal page section) follows while the scene holds, then
// the finale, where the dots gather into the logo, then the off-white footer. The 3D canvas behind is fixed; this page provides the
// real text, the buttons and the scroll length.
import HeroTitle from "@/components/Hero/HeroTitle";
import Transmission from "@/components/Story/Transmission";
import MissionIndex from "@/components/Programs/MissionIndex";
import CardsOverlay from "@/components/Programs/CardsOverlay";
import ProgramDetail from "@/components/Programs/ProgramDetail";
import Finale from "@/components/Story/Finale";
import Hud from "@/components/HUD/Hud";
import ScrollReadout from "@/components/Debug/ScrollReadout";
import PerfOverlay from "@/components/Debug/PerfOverlay";
import SceneLoader from "@/components/World/SceneLoader";
import Menu from "@/components/Menu/Menu";
import Footer from "@/components/Footer/Footer";
import SkipIntro from "@/components/Story/SkipIntro";
import IntroPoster from "@/components/Story/IntroPoster";
import ScrollCue from "@/components/Story/ScrollCue";
import HeroExit from "@/components/Story/HeroExit";
import RegisterSheet from "@/components/Register/RegisterSheet";
import { finale as FIN, touchScroll } from "@/lib/motion";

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
      {/* First in the tab order: Skip intro, then the nav (Register, Menu). Outside <main>, which goes inert under the menu. */}
      <SkipIntro />
      {/* The emblem intro's first paint (dark page + emblem) until the canvas takes over. Outside #page-wrapper. */}
      <IntroPoster />
      {/* "Scroll" hint once the intro lock lifts; gone on the first scroll. Outside #page-wrapper. */}
      <ScrollCue />
      <HeroExit />
      <Menu />
      {/* The registration sheet (portal into <body>, nothing rendered until a Register button opens it). */}
      <RegisterSheet />
      {/*
        #page-wrapper: the whole page as one sheet (the 3D canvas, the content, the cards view
        and the program detail). The menu tilts it away to reveal itself behind it
        (components/Menu/Menu.jsx). Idle it has no position, transform or z-index, so nothing
        inside it behaves differently. While the menu holds it, it becomes a screen-sized box
        (.page-scroller keeps the scroll position inside it, .page-spacer keeps the page height).
      */}
      <div id="page-wrapper">
        <div className="page-scroller">
          <SceneLoader />
          <div className="relative z-10">
            <main>
              {/* The hero: a fixed sheet over the index (no scroll room); the first scroll plays the
                  hero -> index transition (components/Story/HeroExit.jsx, lib/heroExit.js). */}
              <HeroTitle />
              <Transmission />
              <MissionIndex />
              <Spacer vh={FIN.vh} />
              <Finale />
              {/* After the finale: off-white, scrolls up over the fixed finale (the wipe). */}
              <Footer />
              <Hud />
              <ScrollReadout />
            </main>
            {/* Outside <main>: the cards overlay and the detail make <main> inert while open, never themselves. */}
            <CardsOverlay />
            <ProgramDetail />
          </div>
        </div>
        {/* Darkens the sheet as it tilts away; a tap on it closes the menu. */}
        <div className="page-dim" aria-hidden="true" />
      </div>
      <div className="page-spacer" aria-hidden="true" />
      <PerfOverlay />
    </>
  );
}
