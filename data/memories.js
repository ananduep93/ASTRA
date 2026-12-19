/**
 * "Last year at ASTRA": 2026 reels and photos shown in the footer (components/Memories).
 * Reels: converted from the originals in /reels (H.264, 540x960, 30 fps, CRF 26, faststart) into
 * public/reels, with a poster frame at 1 s. The three reels were replaced with new cuts on 2026-12-16.
 */
export const memoriesCopy = {
  title: "Last year at ASTRA",
  hint: "Move across to replay the missions",
  photos: "ASTRA 2026 in photos",
  swipe: "Swipe through ASTRA 2026",
  drag: "Drag through ASTRA 2026",
  carousel: "ASTRA 2026 photos",
  play: "Play with sound",
  pause: "Pause",
  // Over the reels, under "About ASTRA" (added 2026-12-18).
  reelsTitle: "ASTRA on Reels",
  // Seen through the letters of "ASTRA on Reels": the red LED wall behind the 2026 stage (gal008,
  // cropped above the people, 2400 px WebP, shadows lifted and warmed red so every letter reads; 2026-12-19). It
  // replaced a 540 px reel still that looked soft. (The reel itself playing in the letters was tried
  // 2026-12-18: a fourth video decoding beside the reels, for no visible gain; MaskedHeading still
  // supports mediaType="video".)
  reelsTitleImage: "/memories/reels-title.webp",
  reelsHintHover: "Hover a reel to hear it", // mouse: a reel under the pointer plays with sound
  reelsHintTap: "Tap a reel for sound", // touch: the button on each reel
};

/**
 * "About ASTRA": its own screen between the 2026 photos and the reels (text given by the organisers
 * 2026-12-18). `lead` is set bright, `rest` softer; together they are the organisers' sentence word
 * for word.
 */
export const aboutCopy = {
  title: "About ASTRA",
  // Seen through the title's letters: the 2026 dancers in orange under magenta light (gal003,
  // cropped to the dancers, 2400 px WebP, shadows lifted so no letter goes dark; 2026-12-19).
  image: "/memories/about-title.webp",
  lead: "ASTRA 2027 is an intercollegiate arts and technology festival presented by Don Bosco College, Mampetta,",
  rest: "bringing together creative minds, passionate performers, innovators and future leaders.",
  // The facts row under it: confirmed values only (data/site.js facts; the count is data/programs.js).
  facts: { date: "Date", venue: "Venue", programs: "Programs" },
};

export const reels = [
  { src: "/reels/reel-1.mp4", poster: "/reels/reel-1.webp", label: "ASTRA 2026: a performer in the confetti and the crowd dancing" },
  { src: "/reels/reel-2.mp4", poster: "/reels/reel-2.webp", label: "ASTRA 2026: performers on the lit stage and the crowd's hands up" },
  { src: "/reels/reel-3.mp4", poster: "/reels/reel-3.webp", label: "ASTRA 2026: the ASTRA stage and missions around the campus" },
];

/**
 * ASTRA 2026 event photos (replaced the mission posters on 2026-12-17). Originals in
 * "program images/gallery" (gal001..gal011, up to 6720 px); converted to 1600 px WebP (quality 74)
 * in public/memories, ~700 KB for all ten. Captions describe only what each photo shows.
 */
export const memoryPosters = [
  { src: "/memories/astra-2026-01.webp", title: "Welcome to ASTRA", alt: "ASTRA 2026: the welcome banner at the Don Bosco College entrance" },
  { src: "/memories/astra-2026-02.webp", title: "Dance on stage", alt: "ASTRA 2026: dancers in orange costumes performing on stage" },
  { src: "/memories/astra-2026-03.webp", title: "Phones out, game on", alt: "ASTRA 2026: two students playing a game on their phones" },
  { src: "/memories/astra-2026-04.webp", title: "At the laptops", alt: "ASTRA 2026: students working at laptops" },
  { src: "/memories/astra-2026-05.webp", title: "Big-screen match", alt: "ASTRA 2026: players watching a football game on a big screen" },
  { src: "/memories/astra-2026-06.webp", title: "Controller in hand", alt: "ASTRA 2026: hands on a game controller" },
  { src: "/memories/astra-2026-07.webp", title: "On the ASTRA stage", alt: "ASTRA 2026: a group standing on the stage in front of red lights" },
  { src: "/memories/astra-2026-08.webp", title: "The walk", alt: "ASTRA 2026: models in black outfits walking the stage" },
  { src: "/memories/astra-2026-09.webp", title: "Strike a pose", alt: "ASTRA 2026: a pair posing on stage, one in a red outfit" },
  { src: "/memories/astra-2026-10.webp", title: "On the ramp", alt: "ASTRA 2026: a smiling model in a blue dress on stage" },
];
export const memoryImages = memoryPosters.map((p) => p.src);
