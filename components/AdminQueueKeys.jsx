"use client";

/** Keyboard shortcuts for the payment queue: J / K next / previous, A approve, R focus the reject reason. */
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function QueueKeys() {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      const items = [...document.querySelectorAll("[data-queue-item]")];
      const cur = items.findIndex((el) => el.closest("tr")?.getAttribute("aria-current") === "true");
      const k = e.key.toLowerCase();
      if (k === "j" || k === "k") {
        const next = items[Math.min(items.length - 1, Math.max(0, cur + (k === "j" ? 1 : -1)))] ?? items[0];
        if (next) {
          e.preventDefault();
          router.push(next.getAttribute("href"));
        }
      } else if (k === "a") {
        const b = document.querySelector('[data-key="approve"]');
        if (b) {
          e.preventDefault();
          b.click();
        }
      } else if (k === "r") {
        const f = document.querySelector('[data-key="reason"]');
        if (f) {
          e.preventDefault();
          f.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return null;
}
