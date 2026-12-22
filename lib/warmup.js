/**
 * NOT USED since 2026-12-22: it fetched the OLD home page's pictures, reels, cards and map. Only /register
 * still ran it, which cost a phone 18 MB and a second of drawing for things that page never shows.
 *
 * WARM-UP: the emblem intro doubles as the site's loading screen. While it plays, everything the
 * visitor meets further down is fetched quietly, so scrolling never waits on the network.
 * (Added 2026-12-17.)
 *
 *  Step 1, from the moment the intro canvas has drawn (its own files are in by then):
 *    NETWORK ONLY, nothing decoded or drawn, so the intro never stutters. Low priority, two at a time,
 *    into the browser's HTTP cache, in the order the page shows them: mission pictures, the 2026
 *    photos, the reel covers, then the reels themselves. A connection to Google Maps is opened early.
 *  Step 2, once the hero has settled and the page is idle (CPU work, kept out of the intro):
 *    the mission cards are drawn (lib/cardImage.js, one per idle slot) and the footer map is loaded
 *    once in a hidden frame, so its files are cached when the real map starts (components/Footer/FooterMap.jsx).
 *
 *  Data Saver or a 2G connection: no reels and no map warm-up (heavy), the rest still runs.
 *  The 2D fallback (html[data-world="static"]) draws no cards.
 *  startWarmup() is safe to call many times: it runs once per page load. ?warm=0 turns it off (testing).
 */
import { programs } from "@/data/programs";
import { memoryPosters, reels } from "@/data/memories";
import { site } from "@/data/site";
import { introSettled } from "@/lib/intro";

const PARALLEL = 2; // downloads at once: leaves room for anything the page asks for itself
const MAP_HOSTS = ["https://www.google.com", "https://maps.gstatic.com", "https://maps.googleapis.com"];
const MAP_KEEP_MS = 6000; // the hidden map frame stays this long after it loads, then goes (it uses CPU while it exists)

let started = false;

const slowNet = () => {
  const c = navigator.connection;
  // Not "3g": Chrome's estimate says 3g on many ordinary 4G phones (and sticks after a slow moment).
  return !!c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""));
};

/** Download one file into the HTTP cache. The body is read and thrown away (nothing kept in memory). */
async function warmFile(url) {
  try {
    const res = await fetch(url, { priority: "low" });
    const reader = res.body?.getReader();
    if (!reader) return;
    while (!(await reader.read()).done);
  } catch {
    // offline or blocked: the page loads it itself later, as before
  }
}

async function warmFiles(urls) {
  const queue = [...new Set(urls.filter(Boolean))];
  const worker = async () => {
    while (queue.length) await warmFile(queue.shift());
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

function preconnect(href) {
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = href; // no crossorigin: the map frame's own requests are plain (credentialed) loads
  document.head.appendChild(link);
}

/** The footer map, loaded once out of sight so Google's files are cached, then removed. */
function warmMap() {
  const src = site.location?.embedHref;
  if (!src) return;
  const frame = document.createElement("iframe");
  frame.src = src;
  frame.title = "";
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.referrerPolicy = "no-referrer-when-downgrade";
  // Off screen at a footer-like size (so it fetches the same tiles), never seen or focused.
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:600px;height:360px;border:0;opacity:0;pointer-events:none";
  const done = () => setTimeout(() => frame.remove(), MAP_KEEP_MS);
  frame.addEventListener("load", done, { once: true });
  setTimeout(() => frame.isConnected && frame.remove(), 30000); // never left behind
  document.body.appendChild(frame);
}

const idle = (fn, timeout) =>
  window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout }) : setTimeout(fn, 200);

/** Step 2: after the intro, in idle time. */
function afterIntro(slow) {
  const wait = setInterval(() => {
    if (!introSettled()) return;
    clearInterval(wait);
    idle(() => {
      if (document.documentElement.dataset.world !== "static") {
        // Code-split: the card drawing code is not part of the intro's bundle.
        import("@/lib/cardImage").then((m) => m.warmCardImages(programs.map((p) => p.id)));
      }
      if (!slow) idle(warmMap, 3000);
    }, 2000);
  }, 400);
}

export function startWarmup() {
  if (started || typeof window === "undefined") return;
  started = true;
  // ?warm=0: off, to compare loading with and without it.
  if (new URLSearchParams(window.location.search).get("warm") === "0") return;
  const slow = slowNet();
  if (!slow) MAP_HOSTS.forEach(preconnect);
  const pictures = [
    ...programs.map((p) => p.poster),
    ...programs.map((p) => p.image),
    ...memoryPosters.map((p) => p.src),
    ...reels.map((r) => r.poster),
  ];
  warmFiles(pictures).then(() => {
    if (!slow) warmFiles(reels.map((r) => r.src));
  });
  afterIntro(slow);
}
