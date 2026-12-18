/**
 * LIQUID GLASS (adapted from React Bits <GlassSurface />, SVG path only).
 *
 * How it works: an SVG filter, used as a CSS backdrop-filter, pushes the pixels BEHIND the glass
 * sideways by a "displacement map" (an image whose red/green values say how far each pixel moves).
 * The map is built so pixels bend strongly at the rounded edge and stay calm in the middle, like
 * looking through a thick drop of water. Red, green and blue bend by slightly different amounts,
 * so bright edges split into faint colour fringes.
 *
 * Only Chromium (Chrome, Edge, Android Chrome) can use an SVG filter as a backdrop-filter. Safari
 * and Firefox get the plain frosted blur instead (CSS: .nav-glass without [data-liquid]). The
 * original component also had a "mirror" mode that clones the whole page into a shadow DOM for
 * Safari/Firefox; that is far too heavy for this site (and cannot copy the WebGL canvas), so it is
 * left out. Settings: lib/motion.js navGlass.liquid.
 */

/** True when this browser can run an SVG filter as a backdrop-filter (Chromium only). */
export function canLiquid() {
  if (typeof navigator === "undefined") return false;
  const agent = navigator.userAgent;
  const webkit =
    /AppleWebKit/.test(agent) && !/Chrome|Chromium|Edg\//.test(agent);
  if (webkit || /Firefox\//.test(agent)) return false;
  const probe = document.createElement("div");
  probe.style.backdropFilter = "url(#probe)";
  return probe.style.backdropFilter !== "";
}

/**
 * The displacement map for a rounded box of w x h px, as an SVG data URL.
 * A red gradient left->right moves pixels sideways, a blue one top->bottom moves them up/down
 * (read through the filter's channel selectors); a soft grey rect over the middle cancels the
 * bend there (grey = "no move"), so only the rim refracts.
 */
export function liquidMap(w, h, cfg) {
  const r = Math.min(cfg.radius, h / 2);
  const edge = Math.min(w, h) * cfg.edge * 0.5;
  return `data:image/svg+xml,${encodeURIComponent(`
<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="r" x1="100%" y1="0%" x2="0%" y2="0%"><stop offset="0%" stop-color="#0000"/><stop offset="100%" stop-color="red"/></linearGradient>
    <linearGradient id="b" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#0000"/><stop offset="100%" stop-color="blue"/></linearGradient>
    <filter id="s" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${cfg.soft}"/></filter>
  </defs>
  <rect width="${w}" height="${h}" fill="black"/>
  <rect width="${w}" height="${h}" rx="${r}" fill="url(#r)"/>
  <rect width="${w}" height="${h}" rx="${r}" fill="url(#b)" style="mix-blend-mode:difference"/>
  <rect x="${edge}" y="${edge}" width="${Math.max(0, w - edge * 2)}" height="${Math.max(0, h - edge * 2)}" rx="${Math.max(0, r - edge)}" fill="hsl(0 0% 50% / ${cfg.calm})" filter="url(#s)"/>
</svg>`)}`;
}
