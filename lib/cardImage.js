"use client";

/**
 * CARD IMAGES: every mission as one 3:4 picture (810 x 1080), for the effects that need an image:
 * the decay card in the mission list (components/Programs/DecayPoster.jsx) and the hanging lanyard
 * card in the mission file (components/Programs/PosterLanyard.jsx).
 *
 *  - A program with a finished poster (data/programs.js `poster`) uses that poster as it is.
 *  - Every other program gets its card drawn here on a 2D canvas, in the same layout as the HTML
 *    card (components/Programs/ProgramPoster.jsx): its picture at the top fading into black, then a
 *    panel framed in the squad colour with the event line, the name, the squad, the prizes, the
 *    entry fee and the date and venue. Unannounced values read "TBA" (never an invented fact).
 *  - Fonts and colours are read from the theme's CSS variables (lib/theme.js), so the picture
 *    matches the page. Drawn once per program (cached as a blob: URL).
 *
 *   cardImageUrl(id)      Promise<string | null>: the picture's URL (null if it cannot be drawn)
 *   cardImageNow(id)      the URL if it is ready already, else null (no waiting)
 *   cardGpuImage(id)      Promise: the picture ready for WebGL (no encode / decode for a drawn card)
 *   warmCardImages(ids)   draw these in idle time, one at a time
 */
import { programs, TBA } from "@/data/programs";
import { numberOf, TOTAL } from "@/lib/programOrder";
import { catKey } from "@/lib/category";
import { loadGpuImage, gpuImageFromCanvas } from "@/lib/gpuImage";

export const CARD_W = 810;
export const CARD_H = 1080;

const urls = new Map(); // id -> Promise<string | null>
const ready = new Map(); // id -> string

const pad = (n) => String(n).padStart(2, "0");
const known = (v) => (v == null || v === "" || v === TBA ? "TBA" : String(v));
const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** The picture, DECODED (img.decode() runs off the main thread; drawImage of an undecoded image would decode inside the frame). */
async function loadImage(src) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shrink the font until `text` fits `maxW`; returns the size used. */
function fit(ctx, text, family, weight, size, maxW, min = 24) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > min && ctx.measureText(text).width > maxW) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

/** Wrap `text` into at most `lines` lines of `maxW`, shrinking the font if it still does not fit. */
function wrap(ctx, text, family, weight, size, maxW, lines = 2) {
  for (let s = size; s >= 40; s -= 4) {
    ctx.font = `${weight} ${s}px ${family}`;
    const words = text.split(/\s+/);
    const out = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width <= maxW || !line) line = next;
      else {
        out.push(line);
        line = w;
      }
    }
    out.push(line);
    if (out.length <= lines && out.every((l) => ctx.measureText(l).width <= maxW)) return { size: s, lines: out };
  }
  ctx.font = `${weight} 40px ${family}`;
  return { size: 40, lines: [text] };
}

async function draw(p) {
  // The theme's two fonts (next/font family names, read from the theme's variables).
  const head = cssVar("--astra-font-display", "sans-serif");
  const body = cssVar("--astra-font-body", cssVar("--font-instrument-sans", "sans-serif"));
  const black = cssVar("--astra-black", "#0A0A0A");
  const white = cssVar("--astra-white", "#FAFAFA");
  const squad = cssVar(`--squad-${catKey(p.squad)}`, cssVar("--astra-accent", "#19E06A"));
  try {
    await Promise.all([
      document.fonts.load(`800 80px ${head}`),
      document.fonts.load(`600 24px ${body}`),
    ]);
  } catch {
    /* fonts fall back */
  }
  const art = p.image ? await loadImage(p.image) : null; // no photo yet: the number carries the card

  const c = document.createElement("canvas");
  c.width = CARD_W;
  c.height = CARD_H;
  const ctx = c.getContext("2d");
  const W = CARD_W;
  const H = CARD_H;
  const n = pad(numberOf(p.id));

  // Card ground.
  ctx.fillStyle = black;
  ctx.fillRect(0, 0, W, H);

  // The picture (cover) in the top half, fading into black.
  const artH = H * 0.5;
  if (art) {
    const s = Math.max(W / art.naturalWidth, artH / art.naturalHeight);
    const w = art.naturalWidth * s;
    const h = art.naturalHeight * s;
    ctx.drawImage(art, (W - w) / 2, (artH - h) / 2, w, h);
  } else {
    // No picture: a squad-colour glow and the big outlined number carry the card.
    const g = ctx.createRadialGradient(W / 2, artH * 0.55, 0, W / 2, artH * 0.55, W * 0.6);
    g.addColorStop(0, squad);
    g.addColorStop(1, "transparent");
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, artH);
    ctx.globalAlpha = 1;
    ctx.font = `800 360px ${head}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = white;
    ctx.globalAlpha = 0.5;
    ctx.strokeText(n, W / 2, artH * 0.55);
    ctx.globalAlpha = 1;
  }
  const fade = ctx.createLinearGradient(0, artH * 0.55, 0, artH + 40);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(1, black);
  ctx.fillStyle = fade;
  ctx.fillRect(0, artH * 0.55, W, artH * 0.45 + 41);

  // The panel, framed in the squad colour with a soft glow.
  const px = 44;
  const py = H * 0.44;
  const pw = W - px * 2;
  const ph = H - py - 44;
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 22);
  ctx.fillStyle = "rgba(10,10,10,0.88)";
  ctx.fill();
  ctx.shadowColor = squad;
  ctx.shadowBlur = 28;
  ctx.lineWidth = 4;
  ctx.strokeStyle = squad;
  ctx.stroke();
  ctx.restore();

  const ix = px + 36;
  const iw = pw - 72;
  let y = py + 58;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // Event line.
  ctx.fillStyle = squad;
  ctx.font = `700 24px ${body}`;
  ctx.fillText(`ASTRA 2027  /  EVENT ${n} / ${pad(TOTAL)}`.toUpperCase(), ix, y);

  // Name (up to two lines).
  const name = wrap(ctx, p.name.toUpperCase(), head, 800, 92, iw, 2);
  ctx.fillStyle = white;
  y += 18;
  for (const line of name.lines) {
    y += name.size * 0.92;
    ctx.font = `800 ${name.size}px ${head}`;
    ctx.fillText(line, ix, y);
  }

  // Squad.
  y += 40;
  ctx.font = `600 26px ${body}`;
  ctx.fillStyle = "rgba(250,250,250,0.6)";
  ctx.fillText(p.squad.toUpperCase(), ix, y);

  // Rule.
  y += 30;
  ctx.fillStyle = "rgba(250,250,250,0.18)";
  ctx.fillRect(ix, y, iw, 2);

  // Prizes.
  y += 48;
  const col = iw / 2;
  const prizes = [
    ["FIRST PRIZE", known(p.prizeFirst)],
    ["SECOND PRIZE", p.prizeSecond === null ? "—" : known(p.prizeSecond)],
  ];
  prizes.forEach(([label, value], i) => {
    const x = ix + i * col;
    ctx.font = `600 20px ${body}`;
    ctx.fillStyle = "rgba(250,250,250,0.6)";
    ctx.fillText(label, x, y);
    ctx.fillStyle = white;
    fit(ctx, value, head, 800, 60, col - 24);
    ctx.fillText(value, x, y + 60);
  });
  ctx.fillStyle = "rgba(250,250,250,0.18)";
  ctx.fillRect(ix + col - 12, y - 20, 2, 92);

  // Entry fee box.
  y += 104;
  const fh = 72;
  roundRect(ctx, ix, y, iw, fh, 14);
  ctx.fillStyle = "rgba(250,250,250,0.06)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(250,250,250,0.2)";
  ctx.stroke();
  ctx.font = `600 24px ${body}`;
  ctx.fillStyle = "rgba(250,250,250,0.75)";
  ctx.textBaseline = "middle";
  ctx.fillText("ENTRY FEE", ix + 24, y + fh / 2);
  ctx.textAlign = "right";
  ctx.fillStyle = squad;
  ctx.font = `800 46px ${head}`;
  ctx.fillText(known(p.fee), ix + iw - 24, y + fh / 2 + 2);

  // Date and venue along the foot.
  const where = [p.date, p.venue].filter((v) => v && v !== TBA).join("  •  ") || "TBA";
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(250,250,250,0.6)";
  const footY = py + ph - 34;
  fit(ctx, where.toUpperCase(), body, 600, 20, iw, 14);
  ctx.fillText(where.toUpperCase(), W / 2, footY);

  return c;
}

/**
 * Draw jobs run ONE AT A TIME, each in an idle moment: drawing 7 cards at once landed inside the
 * page transition to /programs (measured 2026-12-14: ~530 ms of WebP encoding in one go).
 */
let chain = Promise.resolve();
const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 600 }) : setTimeout(fn, 50));
function queued(job) {
  const run = chain.then(() => new Promise((go) => idle(go))).then(job);
  chain = run.catch(() => {});
  return run;
}

const canvases = new Map(); // id -> Promise<HTMLCanvasElement | null>
function cardCanvas(p) {
  let job = canvases.get(p.id);
  if (!job) {
    job = queued(() => draw(p)).catch(() => null);
    canvases.set(p.id, job);
  }
  return job;
}

/** A drawn card as a URL: JPEG (the card is opaque; JPEG encodes several times faster than WebP). */
async function encode(canvas) {
  if (!canvas) return null;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  return blob ? URL.createObjectURL(blob) : null;
}

/**
 * For WebGL (components/Programs/MissionGallery.jsx): the card as a GPU-ready image. A poster is
 * fetched and decoded off the main thread; a drawn card is copied straight from its canvas (no
 * encode, no decode). Resolves null when it cannot be drawn.
 */
export async function cardGpuImage(id) {
  const p = programs.find((q) => q.id === id);
  if (!p) return null;
  if (p.poster) return loadGpuImage(p.poster, { crossOrigin: null });
  const canvas = await cardCanvas(p);
  return canvas ? gpuImageFromCanvas(canvas) : null;
}

/** The URL of a program's card picture (its poster, or the drawn card). */
export function cardImageUrl(id) {
  const p = programs.find((q) => q.id === id);
  if (!p) return Promise.resolve(null);
  if (p.poster) return Promise.resolve(p.poster);
  let job = urls.get(id);
  if (!job) {
    job = cardCanvas(p)
      .then(encode)
      .then((url) => {
        if (url) ready.set(id, url);
        return url;
      })
      .catch(() => null);
    urls.set(id, job);
  }
  return job;
}

/** The URL if it is ready now (a poster always is), else null. */
export function cardImageNow(id) {
  const p = programs.find((q) => q.id === id);
  if (!p) return null;
  return p.poster ?? ready.get(id) ?? null;
}

/** Draw these cards in idle time, one after another. */
export function warmCardImages(ids) {
  const queue = ids.filter((id) => !cardImageNow(id));
  const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 60));
  const next = () => {
    const id = queue.shift();
    if (!id) return;
    cardImageUrl(id).then(() => idle(next, { timeout: 800 }));
  };
  idle(next, { timeout: 800 });
}
