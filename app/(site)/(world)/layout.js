// The pages that share the ONE fixed 3D canvas: / (the story) and /programs (all missions).
// This layout stays mounted while moving between them (Next keeps a shared layout), so the
// canvas, the menu and the register sheet are never remounted; only {children} (the page's
// own DOM) changes. Server component: the client parts are the components below.
import SceneLoader from "@/components/World/SceneLoader";
import SectionBackdrop from "@/components/World/SectionBackdrop";
import PerfOverlay from "@/components/Debug/PerfOverlay";
import TopNav from "@/components/Nav/TopNav";
import RegisterCover from "@/components/Register/RegisterCover";
import HomeChrome from "@/components/Route/HomeChrome";
import RouteSync from "@/components/Route/RouteSync";

export default function WorldLayout({ children }) {
  return (
    <>
      {/* First in the tab order on home: Skip intro; then the nav (All programs, Register). Outside <main>.
          Also the emblem's first paint, the scroll cue and the hero gate. (The menu button was removed
          2026-12-13; components/Menu/Menu.jsx is kept but not rendered.) */}
      <HomeChrome />
      <TopNav />
      {/* The cover of the registration page transition (portal into <body>, hidden until a Register button is pressed). */}
      <RegisterCover />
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
          {/* Per-section CSS backgrounds over the canvas' backdrop, under the page text. */}
          <SectionBackdrop />
          {/* The page's own DOM (home or /programs). A page change tilts this away (lib/pageTransition.js). */}
          <div className="route-layer relative z-10">
            <div className="route-scroll">{children}</div>
          </div>
        </div>
        {/* Darkens the sheet as it tilts away; a tap on it closes the menu. */}
        <div className="page-dim" aria-hidden="true" />
      </div>
      <div className="page-spacer" aria-hidden="true" />
      <PerfOverlay />
      <RouteSync />
    </>
  );
}
