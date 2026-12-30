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
    // A link straight to the missions (#programs, the cards #programs/rails, a mission file
    // #programs/<id>) opens on them: no intro, so its Enter gate never waits behind the cards.
    `if(location.hash.indexOf("#programs")===0)v="none";` +
    `var q=new URLSearchParams(location.search).get("intro");if(q)v=q;` +
    // 2026-12-21: the cinematic intro (PR #13, components/Story/CinematicIntro.jsx) on EVERY full load
    // of home, a refresh included (Anandu: a refresh shows the intro from the start). Not on
    // back / forward (the page comes back where you left it), not on a deep link (#programs) and not
    // for explicit debug variants (?intro=). It always hands back at the top of the page.
    `if(!q&&location.pathname==="/festival"&&!location.hash&&!(n&&n.type==="back_forward")&&!matchMedia("(prefers-reduced-motion: reduce)").matches){` +
    `v="none";d.dataset.astraCinematic="pending";setTimeout(function(){if(d.dataset.astraCinematic==="pending")delete d.dataset.astraCinematic},7000)}` +
    `else if(!q&&location.pathname==="/festival"&&matchMedia("(prefers-reduced-motion: reduce)").matches)v="none";` +
    // The emblem intro belongs to the home page: /programs (and any other page) opens without it.
    `if(location.pathname!=="/festival")v="none";` +
    // 2026-12-21: the new home (app/(site)/(fresh)) has its own loader: the old emblem intro and its
    // early scroll lock never run.
    `v="none";` +
    // Which page of the shared canvas this is (CSS; components/Route/RouteSync.jsx keeps it current).
    `var pn=location.pathname;d.dataset.page=pn.indexOf("/programs")===0?"programs":pn.indexOf("/register")===0?"register":"home";` +
    `d.dataset.intro=v;` +
    // Plan V2 phase B: the scroll lock from the very first paint, before React has mounted
    // (lib/scrollLock.js takes over in IntroPoster, which removes these). Same events and keys, and the
    // page is put back at the top if it moves anyway (a gesture the browser scrolled before the first
    // paint, when no listener can stop it). Gestures also stop propagating, so Lenis (it may start
    // before IntroPoster mounts) never sees them and never animates a scroll. Lifts by itself after pendingLimit seconds if the app never starts.
    `if((v==="full"||v==="short")&&!matchMedia("(prefers-reduced-motion: reduce)").matches){` +
    `var o={capture:true,passive:false},K=" PageUp PageDown Home End ArrowUp ArrowDown Spacebar ",` +
    `p=function(e){if(e.cancelable)e.preventDefault();e.stopPropagation()},h=function(){if(scrollY>0)scrollTo(0,0)},` +
    `k=function(e){var t=e.target,c=t&&t.closest?function(x){return t.closest(x)}:function(){return null};` +
    `if(e.ctrlKey||e.metaKey||e.altKey||(e.key!==" "&&K.indexOf(" "+e.key+" ")<0))return;` +
    `if(c("input,textarea,select,[contenteditable]"))return;` +
    `if((e.key===" "||e.key==="Spacebar")&&c("button,a,[role=button]"))return;e.preventDefault()},` +
    `w=0,u=function(){removeEventListener("wheel",p,o);removeEventListener("touchmove",p,o);` +
    `removeEventListener("keydown",k,o);removeEventListener("scroll",h);clearTimeout(w);window.__astraEarlyUnlock=null};` +
    `addEventListener("wheel",p,o);addEventListener("touchmove",p,o);addEventListener("keydown",k,o);` +
    `addEventListener("scroll",h,{passive:true});` +
    `w=setTimeout(u,${E.pendingLimit * 1000});window.__astraEarlyUnlock=u}` +
    `}catch(e){}})()`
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
