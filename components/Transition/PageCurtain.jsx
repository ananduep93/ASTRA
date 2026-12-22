"use client";

/**
 * The page-change curtain (lib/curtain.js). Mounted once in the root layout, so it stays on screen
 * while Next swaps the page (and even the layout) under it:
 *   1. an accent-blue panel wipes up from the bottom edge (clip-path, ~0.7 s), a label rises in it
 *   2. under full cover: router.push(href)
 *   3. once the new path has rendered (two frames after the path changes): it wipes off the top
 * Slow page: after SLOW_MS the curtain says it is still loading. After FAIL_MS it offers Try again (a
 * full page load) or Stay here (the curtain lifts off the page you were on), so it never just hangs.
 * Reduced motion: no curtain, a plain navigation.
 */
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import gsap from "gsap";
import { CURTAIN_EVENT, curtainState } from "@/lib/curtain";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import "./curtain.css";

const SLOW_MS = 1500;
const FAIL_MS = 10000;
const COPY = {
  slow: "Loading the page…",
  failed: "This page is taking too long to open. Check your connection.",
  retry: "Try again",
  stay: "Stay here",
};

export default function PageCurtain() {
  const router = useRouter();
  const pathname = usePathname();
  const root = useRef(null);
  const [label, setLabel] = useState("");
  const [status, setStatus] = useState("idle"); // "idle" | "slow" | "failed"
  const pending = useRef(null); // { from, href } while covering for a navigation
  const retry = useRef(null);

  useEffect(() => {
    const el = root.current;
    let timers = [];
    const clearTimers = () => {
      timers.forEach(clearTimeout);
      timers = [];
    };
    const onGo = (e) => {
      const { href, label: text } = e.detail || {};
      if (!href) return;
      if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
        router.push(href);
        return;
      }
      curtainState.busy = true;
      clearTimers();
      setStatus("idle");
      setLabel(text || "");
      pending.current = { from: window.location.pathname + window.location.search, href };
      gsap.killTweensOf(el);
      el.style.visibility = "visible";
      gsap.fromTo(
        el,
        { clipPath: "inset(100% 0% 0% 0%)" },
        {
          clipPath: "inset(0% 0% 0% 0%)",
          duration: 0.75,
          ease: "power4.inOut",
          onComplete: () => {
            router.push(href);
            // Same path (a query change only): lift after a moment; otherwise wait for the new path.
            const target = new URL(href, window.location.href);
            if (target.pathname === window.location.pathname) timers.push(setTimeout(lift, 350));
            else {
              timers.push(setTimeout(() => setStatus("slow"), SLOW_MS));
              timers.push(setTimeout(() => setStatus("failed"), FAIL_MS));
            }
          },
        }
      );
      el.querySelector(".curtain-label")?.animate(
        [
          { transform: "translateY(110%)", opacity: 0 },
          { transform: "translateY(0)", opacity: 1 },
        ],
        { duration: 600, delay: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" }
      );
    };
    const lift = () => {
      if (!pending.current) return;
      pending.current = null;
      clearTimers();
      gsap.to(el, {
        clipPath: "inset(0% 0% 100% 0%)",
        duration: 0.8,
        delay: 0.05,
        ease: "power4.inOut",
        onComplete: () => {
          el.style.visibility = "hidden";
          curtainState.busy = false;
          setStatus("idle");
        },
      });
    };
    PageCurtain.lift = lift;
    window.addEventListener(CURTAIN_EVENT, onGo);
    return () => {
      clearTimers();
      window.removeEventListener(CURTAIN_EVENT, onGo);
    };
  }, [router]);

  // The new page is in: lift once it has painted.
  useEffect(() => {
    if (!pending.current) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => PageCurtain.lift?.());
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [pathname]);

  // The buttons appear in place of the page: keyboard focus goes to them.
  useEffect(() => {
    if (status === "failed") retry.current?.focus({ preventScroll: true });
  }, [status]);

  return (
    <div ref={root} className="page-curtain" data-status={status}>
      <div className="curtain-inner">
        <span className="curtain-mark" aria-hidden="true">ASTRA 2027</span>
        <span className="curtain-label-wrap" aria-hidden="true">
          <span className="curtain-label">{label}</span>
        </span>
        <p className="curtain-status" role="status">
          {COPY[status] ?? ""}
        </p>
        {status === "failed" && (
          <div className="curtain-actions">
            <button ref={retry} type="button" onClick={() => pending.current && window.location.assign(pending.current.href)}>
              {COPY.retry}
            </button>
            <button type="button" onClick={() => PageCurtain.lift?.()}>
              {COPY.stay}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
