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
 */
export async function loadGpuImage(src, { crossOrigin = "anonymous" } = {}) {
  const img = new Image();
  if (crossOrigin) img.crossOrigin = crossOrigin;
  img.decoding = "async";
  img.src = src;
  await (img.decode ? img.decode() : new Promise((ok, fail) => ((img.onload = ok), (img.onerror = fail))));
  const width = img.naturalWidth || 1;
  const height = img.naturalHeight || 1;
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(img, { imageOrientation: "flipY", premultiplyAlpha: "none" });
      return { source: bitmap, width, height, flipped: true, close: () => bitmap.close?.() };
    } catch {
      /* older browsers reject the options: fall back to the decoded <img> */
    }
  }
  return { source: img, width, height, flipped: false, close: () => {} };
}
