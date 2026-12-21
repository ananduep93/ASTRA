/**
 * Downloads the cinematic intro's photos and videos before the film starts, and reports real
 * progress (bytes received / bytes expected) for the loader (CinematicIntro.jsx).
 *
 * Each file is read as a stream, so the count moves while a big video is still arriving. The
 * finished files are handed to the film as object URLs (blob:), so it never downloads them twice.
 * A file that fails, or is not finished when the loader gives up waiting, keeps its normal URL:
 * the film then streams it as before.
 *
 *   const job = preloadIntro(MEDIA, (fraction) => ..., { signal });
 *   const media = await job.done;      // same shape as MEDIA, with blob: URLs where ready
 *   job.revoke();                      // after the intro, frees the memory
 */

// Rough sizes (bytes) until each response says its own: only the first moments use these.
const GUESS = { video: 1_000_000, photo: 40_000 };

export function preloadIntro(media, onProgress, { signal } = {}) {
  const files = [
    ...media.videos.map((src) => ({ src, kind: "video" })),
    ...media.photos.map((src) => ({ src, kind: "photo" })),
  ].map((f) => ({ ...f, total: GUESS[f.kind], got: 0, url: null }));
  const made = [];

  const report = () => {
    let got = 0;
    let total = 0;
    for (const f of files) {
      total += f.total;
      got += Math.min(f.got, f.total);
    }
    onProgress?.(total ? got / total : 1);
  };

  const load = async (f) => {
    try {
      const res = await fetch(f.src, { signal });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const size = Number(res.headers.get("content-length"));
      if (size > 0) f.total = size;
      const reader = res.body.getReader();
      const parts = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        f.got += value.byteLength;
        if (!size) f.total = Math.max(f.total, f.got);
        report();
      }
      const blob = new Blob(parts, { type: res.headers.get("content-type") || "" });
      f.url = URL.createObjectURL(blob);
      made.push(f.url);
    } catch {
      // Aborted or failed: this file plays from its normal URL.
    }
    f.got = f.total;
    report();
  };

  report();
  const done = Promise.all(files.map(load)).then(() => ({
    photos: media.photos.map((src) => files.find((f) => f.src === src)?.url || src),
    videos: media.videos.map((src) => files.find((f) => f.src === src)?.url || src),
  }));

  return {
    done,
    // What is ready right now (for a loader that stops waiting early).
    partial: () => ({
      photos: media.photos.map((src) => files.find((f) => f.src === src)?.url || src),
      videos: media.videos.map((src) => files.find((f) => f.src === src)?.url || src),
    }),
    revoke: () => made.splice(0).forEach((u) => URL.revokeObjectURL(u)),
  };
}
