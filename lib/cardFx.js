/**
 * The small effect behind each character on the program cards (components/Fresh/fresh.css .fxp-fx).
 * One kind per character, in the theme's own colours. Faint at rest; it plays when the card is
 * in the middle of the run, hovered or focused. Programs without a character have none.
 */
const CARD_FX = {
  "logo-design": "ring", // Mystic Sigil: a turning spell ring
  "coding-competition": "glitch", // Ultron.exe: scan lines and a short signal break
  "fashion-show-group": "shield", // Avengers: shield rings
  "corporate-walk": "reactor", // Stark: a reactor ring
  "mini-militia": "pulse", // Quantum: rings shrinking to a point
  "rj-hunt": "wave", // Hot Mic: sound rings going out
  "business-quiz": "wave", // Wakanda: a kinetic pulse
  "e-sports": "aim", // Hawkeye: a sight locking on
  "best-manager": "aim", // Fury: a surveillance sight
  "scavenger-hunt": "scan", // Star-Lord: a visor scan
  photography: "flash", // Parker: the camera flash
  "face-painting": "ember", // Face of Fire: a fire flicker
  "reel-making": "mist", // Mysterio: drifting mist
  "theme-dance": "mist", // Groot: a soft sway of light
  "fashion-show-single": "sheen", // Loki: a gold sheen
};

export const cardFx = (id) => CARD_FX[id] ?? null;
