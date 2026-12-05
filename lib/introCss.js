/**
 * The intro's first-paint pieces, emitted by app/(site)/layout.js (server):
 *
 *  introScript()  tiny inline <head> script, runs before the first paint: picks the
 *                 intro variant (html[data-intro] = full | short | none) from this tab's
 *                 session memory, so a repeat visit never flashes the full poster.
 *  introCss()     the poster's CSS. Its keyframes are SAMPLED from lib/intro.js
 *                 introFrame (the same function the canvas draws), so when the canvas
 *                 takes over mid-animation the emblem is at the same opacity and scale.
 *  posterStaticCss()  no-canvas version (reduced motion, no WebGL, low tier): the emblem is
 *                 simply shown (no CSS animation: globals.css cuts every animation under
 *                 reduced motion); IntroPoster fades it after emblemIntro.staticHold seconds.
 *  With JavaScript off there is no poster at all (nothing could fade it).
 */
import { emblemIntro as E } from "./motion";
import { introFrame, emblemMeta } from "./intro";

const SEEN_KEY = "astra:intro-seen"; // lib/siteUi.js
export const SCROLL_KEY = "astra:scroll-y"; // written by IntroPoster on pagehide

export function introScript() {
  const repeat = JSON.stringify(E.repeat === "none" ? "none" : "short");
  // Reload / back-forward while scrolled down: no intro (the page restores its position).
  return (
    `(function(){try{var d=document.documentElement,s=sessionStorage,v="full",` +
    `n=performance.getEntriesByType("navigation")[0];` +
    `if(s.getItem("${SEEN_KEY}")==="1")v=${repeat};` +
    `if(n&&n.type!=="navigate"&&+(s.getItem("${SCROLL_KEY}")||0)>40)v="none";` +
    `var q=new URLSearchParams(location.search).get("intro");if(q)v=q;` +
    `d.dataset.intro=v}catch(e){}})()`
  );
}

const f = (n) => +n.toFixed(4);

/** CSS keyframes copying introFrame's image opacity and push-in scale from 0 to `until` seconds. */
function keyframes(name, variant, until) {
  const steps = 16;
  let css = `@keyframes ${name}{`;
  for (let i = 0; i <= steps; i++) {
    const t = (until * i) / steps;
    const fr = introFrame(t, variant);
    css += `${f((i / steps) * 100)}%{opacity:${f(fr.emerge * E.imageLevel)};transform:scale(${f(fr.scale)})}`;
  }
  return css + "}";
}

/** The no-canvas poster: the emblem at once, still (IntroPoster fades the poster after the hold). */
export const posterStaticCss = (prefix = "") =>
  `${prefix} .intro-poster-emblem{animation:none;opacity:${E.imageLevel};transform:none}` +
  `${prefix} .intro-poster::before{animation:none}`;

export function introCss() {
  const full = E.handoffMax.full;
  const short = E.handoffMax.short;
  return (
    keyframes("astra-emerge", "full", full) +
    keyframes("astra-emerge-short", "short", short) +
    // Last resort if JavaScript never takes over (it cancels this): the poster still goes.
    `@keyframes astra-poster-bailout{to{opacity:0;visibility:hidden}}` +
    // The waiting glow (globals.css .intro-poster::before) starts when the emblem animation ends.
    `@keyframes astra-poster-wait{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1.04)}}` +
    `.intro-poster::before{animation:astra-poster-wait 1.6s ease-in-out ${full}s infinite alternate}` +
    `html[data-intro="short"] .intro-poster::before{animation-delay:${short}s}` +
    `.intro-poster{--emblem-aspect:${emblemMeta.aspect};--emblem-box-h:${E.box.height * 100}cqh;` +
    `--emblem-box-w:${E.box.width * 100}cqw;--poster-fade:${E.posterFade}s}` +
    `.intro-poster:not([data-managed]){animation:astra-poster-bailout .4s ${E.pendingLimit + 3}s forwards}` +
    `.intro-poster-emblem{animation:astra-emerge ${full}s linear forwards}` +
    `html[data-intro="short"] .intro-poster-emblem{animation:astra-emerge-short ${short}s linear forwards}` +
    `html[data-intro="none"] .intro-poster,html[data-intro="stars"] .intro-poster{display:none}` +
    // :root:root beats html[data-intro="short"] (same trick as lib/staticCss.js).
    posterStaticCss(':root:root[data-world="static"]') +
    `@media (prefers-reduced-motion: reduce){${posterStaticCss(":root:root")}}`
  );
}
