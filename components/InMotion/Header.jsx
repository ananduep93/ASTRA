"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Arrow } from "./Print";
import { registrationLive, site } from "@/data/site";

const pages = [
  ["About", "/#about"],
  ["Programs", "/#programs"],
  ["Highlights", "/#highlights"],
  ["FAQ", "/#faq"],
];
export function RegisterLink({ slug, children = "Register", className = "" }) {
  return registrationLive() ? (
    <Link
      className={"motion-cta " + className}
      prefetch={false}
      href={slug ? "/register?program=" + encodeURIComponent(slug) : "/register"}
    >
      {children}
      <Arrow direction={-45} />
    </Link>
  ) : (
    <span className="motion-cta">{site.register.soon}</span>
  );
}
export default function Header({ solid = false }) {
  const ref = useRef(null),
    toggle = useRef(null);
  const [open, setOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const el = ref.current;
    const update = () => {
      const scrolled = window.scrollY > 50;
      if (el.hasAttribute("data-scrolled") !== scrolled) el.toggleAttribute("data-scrolled",scrolled);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <header
      className="motion-nav"
      ref={ref}
      data-paused={paused}
      data-open={open}
      data-solid={solid}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <Link href="/#top" prefetch={false} onClick={() => setOpen(false)} aria-label="ASTRA home">
        <Image
          className="motion-logo"
          src="/brand/astra-mark.webp"
          alt=""
          width={76}
          height={65}
          priority
          unoptimized
        />
      </Link>
      <button
        className="menu-toggle"
        ref={toggle}
        aria-expanded={open}
        aria-controls="festival-nav"
        onClick={() => setOpen(!open)}
      >
        {open ? "Close" : "Menu"}
        <span aria-hidden="true" />
      </button>
      <nav id="festival-nav" aria-label="Festival">
        {[...pages, ["Status", "/status"]].map(([name, href]) => (
          <Link key={name} href={href} prefetch={false} onClick={() => setOpen(false)}>
            {name}
          </Link>
        ))}
        {!solid && (
          <button
            type="button"
            className="motion-pause"
            title={paused ? "Resume animation" : "Pause animation"}
            aria-label={paused ? "Resume animation" : "Pause animation"}
            onClick={() => setPaused(!paused)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d={paused ? "M9 6 18 12 9 18Z" : "M8.5 7h2.5v10H8.5zM13 7h2.5v10H13z"} />
            </svg>
          </button>
        )}
      </nav>
      <RegisterLink />
    </header>
  );
}
