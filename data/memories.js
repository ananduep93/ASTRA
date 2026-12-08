/**
 * "Last year at ASTRA": 2026 reels and photos shown in the footer (components/Memories).
 * Reels: converted from the originals in /reels (H.264, 540x960) into public/reels.
 * reel-3 carries the @anjaaam.mura watermark: published with permission (2026-12-07).
 */
import { programs } from "./programs";

export const memoriesCopy = {
  kicker: "ASTRA 2026",
  title: "Last year at ASTRA",
  hint: "Move across to replay the missions",
  photos: "The 2026 missions",
  soundOn: "Turn sound on",
  soundOff: "Turn sound off",
};

export const reels = [
  { src: "/reels/reel-1.mp4", poster: "/reels/reel-1.webp", label: "ASTRA 2026: the crowd at the stage" },
  { src: "/reels/reel-2.mp4", poster: "/reels/reel-2.webp", label: "ASTRA 2026: dancing under the lights" },
  { src: "/reels/reel-3.mp4", poster: "/reels/reel-3.webp", label: "ASTRA 2026: a performer on stage in the confetti" },
];

/** The 2026 mission posters, for the image trail. */
export const memoryImages = programs.map((p) => p.image);
