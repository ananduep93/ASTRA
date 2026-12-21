// The new home (2026-12-21 redesign): its own lean layout, no 3D canvas. Scroll, nav, loader and
// cursor live in components/Fresh/FreshRoot.jsx. /register, /programs and /status keep the
// (world) layout; the page curtain (root layout) carries the change between them.
import "@/components/Fresh/fresh.css";

export default function FreshLayout({ children }) {
  return children;
}
