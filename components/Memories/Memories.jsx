"use client";

/**
 * "Last year at ASTRA": a dark section between the finale and the footer (app/(site)/(world)/page.js).
 * Its top edge ends the finale (data-finale-end, read by components/Footer/Footer.jsx), so the
 * wordmark is formed when it slides up; then the bone footer rises over it as before.
 *
 *  - The 2026 reels load nothing heavy until near the screen (preload="none" + poster), play muted
 *    while half on screen, pause when off it. A button turns the sound on for that reel only.
 *  - Desktop (mouse, WebGL2, no reduced motion): each reel is drawn with the decay effect
 *    (DecayVideo) and the 2026 mission posters trail behind the mouse (ImageTrail).
 *  - Touch: plain videos in a swipeable row, no trail. Reduced motion: no autoplay, no effects;
 *    the video's own controls.
 */
import { useEffect, useRef, useState } from "react";
import ImageTrail from "./ImageTrail";
import DecayVideo, { decayAvailable } from "./DecayVideo";
import "./Memories.css";
import { reels, memoryImages, memoriesCopy as COPY } from "@/data/memories";
import { memories as MEM, REDUCED_MOTION_QUERY } from "@/lib/motion";

const FINE_POINTER = "(hover: hover) and (pointer: fine)";

// Only one reel plays with sound: turning one on mutes the others.
const SOUND_EVENT = "astra:reel-sound";

function Reel({ reel, decay }) {
  const root = useRef(null);
  const video = useRef(null);
  const [muted, setMuted] = useState(true);
  const [still, setStill] = useState(false); // reduced motion: the video's own controls, no sound button

  useEffect(() => {
    const v = video.current;
    if (!v) return undefined;
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
      v.controls = true; // the visitor chooses to play
      setStill(true); // eslint-disable-line react-hooks/set-state-in-effect -- read once after hydration
      return undefined;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio >= MEM.reelPlayAt) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: [0, MEM.reelPlayAt] }
    );
    io.observe(v);
    const onOther = (e) => {
      if (e.detail !== v) {
        v.muted = true;
        setMuted(true);
      }
    };
    window.addEventListener(SOUND_EVENT, onOther);
    return () => {
      io.disconnect();
      window.removeEventListener(SOUND_EVENT, onOther);
    };
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    v.muted = !muted;
    setMuted(!muted);
    if (muted) window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: v }));
    if (v.paused) v.play().catch(() => {});
  };

  return (
    <figure ref={root} className="reel">
      <video
        ref={video}
        className="reel-video"
        src={reel.src}
        poster={reel.poster}
        muted={muted}
        loop
        playsInline
        preload="none"
        aria-label={reel.label}
        onClick={still ? undefined : toggle /* a tap on the video turns its sound on / off */}
      />
      {decay && <DecayVideo videoRef={video} rootRef={root} />}
      {!still && (
        <button type="button" className="reel-sound" onClick={toggle} aria-pressed={!muted}>
          {muted ? COPY.soundOn : COPY.soundOff}
        </button>
      )}
    </figure>
  );
}

export default function Memories() {
  // Effects only where they work and are wanted; decided after hydration (the server renders plain videos).
  const [fx, setFx] = useState(false);
  useEffect(() => {
    const ok =
      window.matchMedia(FINE_POINTER).matches && !window.matchMedia(REDUCED_MOTION_QUERY).matches && decayAvailable();
    setFx(ok); // eslint-disable-line react-hooks/set-state-in-effect -- read once after hydration
  }, []);

  return (
    <section className="memories" data-finale-end="" aria-labelledby="memories-title">
      <div className="memories-inner">
        <div className="memories-head">
          <p className="memories-kicker">{COPY.kicker}</p>
          <h2 id="memories-title" className="memories-title">
            {COPY.title}
          </h2>
        </div>
        <div className="memories-reels">
          {reels.map((r) => (
            <Reel key={r.src} reel={r} decay={fx} />
          ))}
        </div>
        {/* The 2026 mission posters, AFTER the reels (never over them). Mouse: a trail inside this
            box; touch / reduced motion: a swipeable row. */}
        <div className="memories-photos">
          <p className="memories-hint">{fx ? COPY.hint : COPY.photos}</p>
          {fx ? (
            <div className="memories-trail-box">
              <ImageTrail items={memoryImages} className="memories-trail" />
            </div>
          ) : (
            <ul className="memories-strip">
              {memoryImages.map((src) => (
                <li key={src} className="memories-strip-img" style={{ backgroundImage: `url(${src})` }} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
