"use client";
import { useState, useEffect, useRef } from "react";
import { reels } from "@/data/memories";
import { Arrow } from "./Print";

function Player({ close }) {
  const [index, select] = useState(0);
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    const pause = () => {
      if (document.hidden) el.querySelector("video")?.pause();
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      el.close();
    };
  }, []);
  const film = reels[index];
  return (
    <dialog
      aria-label="ASTRA 2026 festival reels"
      className="reel-player"
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="reel-box">
        <button className="close-film" aria-label="Close player" onClick={close}>
          ×
        </button>
        <video
          key={film.src}
          controls
          autoPlay
          playsInline
          src={film.src}
          poster={film.poster}
          aria-label={film.label}
        />
        <div className="reel-tools">
          <button
            aria-label="Previous reel"
            onClick={() => select((index + reels.length - 1) % reels.length)}
          >
            <Arrow direction={180} />
          </button>
          <span aria-live="polite">
            Reel {index + 1} / {reels.length}
          </span>
          <button aria-label="Next reel" onClick={() => select((index + 1) % reels.length)}>
            <Arrow />
          </button>
        </div>
      </div>
    </dialog>
  );
}
export function FilmButton({ round = false }) {
  const [open, setOpen] = useState(false);
  const button = useRef(null);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
  }
  return (
    <>
      <button
        className={round ? "film-stamp" : "motion-cta"}
        ref={button}
        aria-haspopup="dialog"
        aria-label={round ? "Play showreel ✳ ASTRA 2026 ✳" : "Watch the reels · ASTRA 2026"}
        onClick={() => setOpen(true)}
      >
        {round ? (
          <>
            <svg aria-hidden="true" viewBox="0 0 140 140">
              <defs>
                <path id="orbit" d="M70 70m-54 0a54 54 0 1 1 108 0a54 54 0 1 1 -108 0" />
              </defs>
              <text fill="currentColor">
                <textPath href="#orbit" textLength="338">
                  PLAY SHOWREEL ✳ ASTRA 2026 ✳{" "}
                </textPath>
              </text>
            </svg>
            <span className="play-disc">
              <i />
            </span>
          </>
        ) : (
          <>
            Watch the reels <i />
          </>
        )}
      </button>
      {open && <Player close={close} />}
    </>
  );
}
