"use client";

/**
 * The full-screen cover of the registration page transition (lib/registerRoute.js drives it).
 * Lives in the world layout, so it stays on screen while the page underneath changes.
 * Also: an old link with ?register=<slug> (the former registration sheet) goes to /register.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import "./register.css";
import { bindCover, registerHref } from "@/lib/registerRoute";
import { registerCopy as COPY } from "@/data/register";

const noSubscribe = () => () => {};

export default function RegisterCover() {
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  const root = useRef(null);
  const inner = useRef(null);
  const name = useRef(null);
  const router = useRouter();

  useEffect(() => {
    if (!onClient) return;
    bindCover({ root: root.current, inner: inner.current, name: name.current });
    return () => bindCover(null);
  }, [onClient]);

  // Old sheet links: /?register=<slug> or ?register=pick -> /register?program=<slug>.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("register");
    if (v) router.replace(registerHref(v === "pick" ? null : v));
  }, [router]);

  if (!onClient) return null;
  return createPortal(
    <div ref={root} className="reg-cover" aria-hidden="true">
      <div ref={inner} className="reg-cover-in">
        <span className="reg-cover-eyebrow">{COPY.eyebrow}</span>
        <span ref={name} className="reg-cover-name" />
      </div>
    </div>,
    document.body
  );
}
