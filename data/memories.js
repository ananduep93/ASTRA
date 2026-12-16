/**
 * "Last year at ASTRA": 2026 reels and photos shown in the footer (components/Memories).
 * Reels: converted from the originals in /reels (H.264, 540x960, 30 fps, CRF 26, faststart) into
 * public/reels, with a poster frame at 1 s. The three reels were replaced with new cuts on 2026-12-16.
 */
import { programs } from "./programs";

export const memoriesCopy = {
  kicker: "ASTRA 2026",
  title: "Last year at ASTRA",
  hint: "Move across to replay the missions",
  photos: "The 2026 missions",
  swipe: "Swipe through the 2026 missions",
  drag: "Drag through the 2026 missions",
  carousel: "ASTRA 2026 mission posters",
  play: "Play with sound",
  pause: "Pause",
};

export const reels = [
  { src: "/reels/reel-1.mp4", poster: "/reels/reel-1.webp", label: "ASTRA 2026: a performer in the confetti and the crowd dancing" },
  { src: "/reels/reel-2.mp4", poster: "/reels/reel-2.webp", label: "ASTRA 2026: performers on the lit stage and the crowd's hands up" },
  { src: "/reels/reel-3.mp4", poster: "/reels/reel-3.webp", label: "ASTRA 2026: the ASTRA stage and missions around the campus" },
];

/**
 * The 2026 mission posters, for the image trail: one file per 2026 program in public/programs.
 * Programs new in 2027 had no 2026 poster, so they are left out (no 404, nothing made up).
 */
const POSTERS_2026 = new Set([
  "photography", "face-painting", "theme-dance", "fashion-show-group", "fashion-show-single", "reel-making",
  "rj-hunt", "logo-design", "coding-competition", "e-sports", "mini-militia", "best-manager",
  "business-quiz", "corporate-walk", "scavenger-hunt",
]);
const posters2026 = programs.filter((p) => POSTERS_2026.has(p.id));
export const memoryImages = posters2026.map((p) => p.image);
/** The same posters with names, for the phone carousel's captions and screen readers. */
export const memoryPosters = posters2026.map((p) => ({ src: p.image, title: p.name, alt: `${p.name}: the ASTRA 2026 poster` }));
