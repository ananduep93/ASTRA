/**
 * IMAGES FOR WEBGL, decoded off the main thread.
 *
 * Uploading an <img> to the GPU (texImage2D) makes the browser decode it right there, inside the
 * frame, if its decoded copy is not cached (measured: 30-200 ms per 1280x720 poster while
 * scrolling, the site's worst stutters). An ImageBitmap is already decoded, in the background,
 * so its upload is only a copy.
 *
 *   const img = await loadGpuImage(src);
 *   texture source: img.source;  img.flipped: already flipped for WebGL (bottom row first), so
 *   do NOT set UNPACK_FLIP_Y_WEBGL (WebGL ignores it for bitmaps anyway); false (an <img> fallback,
 *   browsers without createImageBitmap): flip with UNPACK_FLIP_Y_WEBGL as usual.
 *   img.close(): free the bitmap once it is on the GPU.
 *   img.swatch (with { swatch: true }): the image's average colour [r, g, b] 0..1, worked out here
 *   from an 8x8 copy, so no frame has to read pixels back from a full-size image (a GPU stall).
 */
async function averageColour(source) {
  try {
    const tiny = await createImageBitmap(source, { resizeWidth: 8, resizeHeight: 8, resizeQuality: "low" });
    const c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(8, 8) : Object.assign(document.createElement("canvas"), { width: 8, height: 8 });
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(tiny, 0, 0);
    tiny.close?.();
    const data = ctx.getImageData(0, 0, 8, 8).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      sum[0] += data[i];
      sum[1] += data[i + 1];
      sum[2] += data[i + 2];
    }
    return sum.map((v) => v / 64 / 255);
  } catch {
    return null; // cross-origin without CORS, or an old browser: the caller keeps its placeholder
  }
}

/**
 * The fast path: fetch the file and decode the BLOB. Chrome decodes a Blob-sourced ImageBitmap on a
 * background thread. Decoding from an <img> with premultiplyAlpha "none" re-decoded the picture ON
 * THE MAIN THREAD (measured 2026-12-14: 360-575 ms inside each page transition). null: use the <img> path.
 */
async function fromBlob(src, crossOrigin, swatch) {
  if (typeof createImageBitmap !== "function" || typeof fetch !== "function") return null;
  try {
    const res = await fetch(src, { credentials: crossOrigin === "use-credentials" ? "include" : "same-origin" });
    if (!res.ok) return null;
    const blob = await res.blob();
    const [bitmap, colour] = await Promise.all([
      createImageBitmap(blob, { imageOrientation: "flipY", premultiplyAlpha: "none" }),
      swatch ? averageColour(blob) : null,
    ]);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, flipped: true, swatch: colour, close: () => bitmap.close?.() };
  } catch {
    return null;
  }
}

export async function loadGpuImage(src, { crossOrigin = "anonymous", swatch = false } = {}) {
  const fast = await fromBlob(src, crossOrigin, swatch);
  if (fast) return fast;
  const img = new Image();
  if (crossOrigin) img.crossOrigin = crossOrigin;
  img.decoding = "async";
  img.src = src;
  await (img.decode ? img.decode() : new Promise((ok, fail) => ((img.onload = ok), (img.onerror = fail))));
  const width = img.naturalWidth || 1;
  const height = img.naturalHeight || 1;
  const colour = swatch && typeof createImageBitmap === "function" ? await averageColour(img) : null;
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(img, { imageOrientation: "flipY", premultiplyAlpha: "none" });
      return { source: bitmap, width, height, flipped: true, swatch: colour, close: () => bitmap.close?.() };
    } catch {
      /* older browsers reject the options: fall back to the decoded <img> */
    }
  }
  return { source: img, width, height, flipped: false, swatch: colour, close: () => {} };
}

/**
 * A drawn canvas as a GPU image: the canvas ITSELF (texImage2D copies it on the GPU, and
 * UNPACK_FLIP_Y_WEBGL flips it). A createImageBitmap copy first still cost ~15 ms of main thread
 * per card (measured 2026-12-14). The caller must not draw on the canvas afterwards (cached cards never are).
 */
export async function gpuImageFromCanvas(canvas) {
  return { source: canvas, width: canvas.width, height: canvas.height, flipped: false, swatch: null, close: () => {} };
}
