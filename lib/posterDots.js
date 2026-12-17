/**
 * A program's POSTER as dots: the poster image (data/programs.js `poster`) read
 * into a small pixel grid once, so every dot can take the colour of the poster
 * under it. The poster is never shown as a photo: the cards print it as a grid
 * of coloured dots (lib/halftone.js printUrl), and the live dots
 * (components/World/ProgramField.jsx) form it with their squad's animation.
 *
 * The poster sits in the shapes' 100 x 100 grid like POSTER_SHAPE (data/shapes.js):
 * 3:4, full height, centred (x 12.5..87.5). Browser-only.
 */

/** The poster's box in grid units, and the printed dot grid (straight rows: an image reads best). */
export const POSTER_BOX = { x: 12.5, y: 0, w: 75, h: 100 };
export const POSTER_PRINT = { cell: 1.5, radius: 0.7 };

/**
 * More contrast and colour for a poster dot (sRGB 0-255, in place): small dots read flatter
 * than the picture, so the darks go darker, the lights lighter, the colours richer.
 * Used by the card prints and the live dots alike, so they match.
 */
const CONTRAST = 1.25;
const SATURATION = 1.35;
export function punch(c) {
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  for (let k = 0; k < 3; k++) {
    const sat = l + (c[k] - l) * SATURATION;
    c[k] = Math.max(0, Math.min(255, (sat - 128) * CONTRAST + 128));
  }
  return c;
}

// The pixel grid the colours are read from (3:4). Small: a dot never needs more.
const PW = 150;
const PH = 200;

const loaded = new Map(); // program id -> { w, h, rgb: Uint8ClampedArray } once decoded
const loading = new Map(); // program id -> Promise of the same

/**
 * The poster, already shrunk to PW x PH, decoded OFF the main thread.
 * (Speed, 2026-12-17: drawing the full 810 x 1080 <img> straight into a canvas made the browser
 * decode and downscale it on the main thread, ~100 ms per poster on a phone, 15 posters in a row:
 * the scene froze for ~2 s after load.) createImageBitmap with resize options does both in the
 * background; where it is missing, img.decode() at least decodes in the background.
 */
async function smallPoster(src) {
  if (typeof createImageBitmap === "function") {
    try {
      const res = await fetch(src, { priority: "low" });
      if (!res.ok) return null;
      return await createImageBitmap(await res.blob(), { resizeWidth: PW, resizeHeight: PH, resizeQuality: "high" });
    } catch {
      // fall through to the <img> path
    }
  }
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode();
  return img;
}

/** Load and read the poster of `program` (cached). Resolves to the pixel grid, or null if it fails. */
export function loadPoster(program) {
  if (!program?.poster) return Promise.resolve(null);
  if (loading.has(program.id)) return loading.get(program.id);
  const job = smallPoster(program.poster)
    .then((pic) => {
      if (!pic) return null;
      const canvas = document.createElement("canvas");
      canvas.width = PW;
      canvas.height = PH;
      const g = canvas.getContext("2d", { willReadFrequently: true });
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(pic, 0, 0, PW, PH);
      pic.close?.(); // an ImageBitmap's memory is freed now, not at garbage collection
      const px = g.getImageData(0, 0, PW, PH).data;
      const rgb = new Uint8ClampedArray(PW * PH * 3);
      for (let i = 0, j = 0; i < px.length; i += 4, j += 3) {
        rgb[j] = px[i];
        rgb[j + 1] = px[i + 1];
        rgb[j + 2] = px[i + 2];
      }
      const grid = { w: PW, h: PH, rgb };
      loaded.set(program.id, grid);
      return grid;
    })
    .catch(() => null);
  loading.set(program.id, job);
  return job;
}

/** The poster's pixel grid if it is already read, else null (never waits). */
export const posterPixels = (program) => (program?.poster ? loaded.get(program.id) ?? null : null);

/**
 * The colour (0-255 each) at (u, v), 0..1 across / down the poster, averaged over a small
 * square of `reach` (0..1 of the width): a dot shows its patch of the poster, not one pixel.
 */
export function posterColor(grid, u, v, reach, out, o = 0) {
  const { w, h, rgb } = grid;
  const cx = u * w;
  const cy = v * h;
  const rx = Math.max(0.5, (reach * w) / 2);
  const x0 = Math.max(0, Math.floor(cx - rx));
  const x1 = Math.min(w - 1, Math.ceil(cx + rx) - 1);
  const y0 = Math.max(0, Math.floor(cy - rx));
  const y1 = Math.min(h - 1, Math.ceil(cy + rx) - 1);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const k = (y * w + x) * 3;
      r += rgb[k];
      g += rgb[k + 1];
      b += rgb[k + 2];
      n++;
    }
  }
  n = Math.max(1, n);
  out[o] = r / n;
  out[o + 1] = g / n;
  out[o + 2] = b / n;
  return out;
}

/** The printed grid: how many columns and rows of dots fit the poster box. */
export function posterPrintGrid() {
  const { cell } = POSTER_PRINT;
  return { cols: Math.floor(POSTER_BOX.w / cell), rows: Math.floor(POSTER_BOX.h / cell) };
}

/**
 * Centres of the printed poster dots, in grid units, row by row (Float32Array [x, y, ...]),
 * and their colours (Uint8ClampedArray rgb per dot) when the poster is read, else null.
 */
export function posterPrintDots(program) {
  const { cols, rows } = posterPrintGrid();
  const sx = POSTER_BOX.w / cols;
  const sy = POSTER_BOX.h / rows;
  const xy = new Float32Array(cols * rows * 2);
  const grid = posterPixels(program);
  const rgb = grid ? new Uint8ClampedArray(cols * rows * 3) : null;
  const c = [0, 0, 0];
  for (let r = 0, k = 0; r < rows; r++) {
    for (let q = 0; q < cols; q++, k++) {
      xy[k * 2] = POSTER_BOX.x + (q + 0.5) * sx;
      xy[k * 2 + 1] = POSTER_BOX.y + (r + 0.5) * sy;
      if (rgb) {
        punch(posterColor(grid, (q + 0.5) / cols, (r + 0.5) / rows, 1 / cols, c));
        rgb[k * 3] = c[0];
        rgb[k * 3 + 1] = c[1];
        rgb[k * 3 + 2] = c[2];
      }
    }
  }
  return { xy, rgb, cols, rows };
}
