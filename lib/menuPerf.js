/**
 * ?perf=1 only: a recorder for the menu's open / close animations, to find
 * jitter with evidence. Each run (from the click to the end of its timeline)
 * collects requestAnimationFrame frame times, long tasks (PerformanceObserver
 * "longtask", over 50ms of main-thread work) and layout shifts ("layout-shift").
 * Results live on window.__menuPerf (tests read them). Nothing runs without ?perf=1.
 */
import { perfEnabled } from "./perf";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { menuUi } from "./siteUi";

let run = null;
let raf = 0;
let observers = [];

function setup() {
  if (typeof window === "undefined" || !perfEnabled() || window.__menuPerf) return !!window?.__menuPerf;
  window.__menuPerf = { runs: [] };
  window.__menuUi = menuUi; // A/B experiments (tests may override the canvas pause)
  const watch = (type, fn) => {
    try {
      const o = new PerformanceObserver((list) => list.getEntries().forEach(fn));
      o.observe({ type, buffered: false });
      observers.push(o);
    } catch {
      /* not supported in this browser */
    }
  };
  // ScrollTrigger refreshes during a run would mean layout work inside the animation.
  ScrollTrigger.addEventListener("refresh", () => run && (run.refreshes += 1));
  watch("longtask", (e) => run?.longTasks.push(Math.round(e.duration)));
  watch("layout-shift", (e) => run && !e.hadRecentInput && run.shifts.push(+e.value.toFixed(4)));
  return true;
}

/** Start a run (`kind` = "open" | "close"). */
export function perfBegin(kind) {
  if (!setup()) return;
  if (run) perfEnd(); // a run interrupted by the next one
  run = { kind, t0: performance.now(), clickAt: window.__menuClickAt, frames: [], longTasks: [], shifts: [], refreshes: 0 };
  let last = performance.now();
  const loop = (t) => {
    if (!run) return;
    run.frames.push(t - last);
    last = t;
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

/** The animation itself starts now (after the prep frames that follow the click). */
export function perfPlay() {
  if (run) run.playIdx = run.frames.length;
}

/** End the current run and store its summary. */
export function perfEnd() {
  if (!run) return;
  cancelAnimationFrame(raf);
  // Prep: the frames between the click and the animation's start (the click's layout lands here).
  // Animation: every frame after it. Without perfPlay (older code), everything counts as animation.
  const p = run.playIdx ?? 1;
  const prep = run.frames.slice(1, p + 1);
  const f = run.frames.slice(p + 1);
  const sorted = [...f].sort((a, b) => b - a);
  window.__menuPerf.runs.push({
    kind: run.kind,
    ms: Math.round(performance.now() - run.t0),
    frames: f.length,
    worst: +(sorted[0] ?? 0).toFixed(1),
    over20: f.filter((x) => x > 20).length,
    over25: f.filter((x) => x > 25).length,
    worstAt: f.indexOf(sorted[0]),
    longTasks: run.longTasks,
    shift: +run.shifts.reduce((a, b) => a + b, 0).toFixed(4),
    prepWorst: +Math.max(0, ...prep).toFixed(1),
    prepMs: +prep.reduce((a, b) => a + b, 0).toFixed(1),
    steps: run.steps ?? {},
    refreshes: run.refreshes,
    clickToEffect: run.clickAt ? +(run.t0 - run.clickAt).toFixed(1) : null,
  });
  run = null;
}

/** ?perf=1: time one step of the click work (ms), stored on the current run. */
export function perfStep(name, fn) {
  if (!run) return fn();
  const t = performance.now();
  const r = fn();
  (run.steps ??= {})[name] = +((run.steps[name] ?? 0) + performance.now() - t).toFixed(1);
  return r;
}
