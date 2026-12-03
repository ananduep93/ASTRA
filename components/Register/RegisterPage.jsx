"use client";

/** /register body: rendered in the browser only (it reads the URL and sessionStorage). */
import { useState, useSyncExternalStore } from "react";
import { programs } from "@/data/programs";
import { registerCopy as COPY } from "@/data/register";
import RegisterForm from "./RegisterForm";

const noSubscribe = () => () => {};
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search).get("program");
  return programs.some((p) => p.id === s) ? s : null;
};

export default function RegisterPage() {
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  return onClient ? <Inner /> : <p className="reg-note">{COPY.loading}</p>;
}

function Inner() {
  const [slug, setSlug] = useState(fromUrl);
  const pick = (s) => {
    setSlug(s);
    const u = new URL(window.location.href);
    if (s) u.searchParams.set("program", s);
    else u.searchParams.delete("program");
    history.replaceState(null, "", u);
  };
  return <RegisterForm key={slug ?? "pick"} slug={slug} onPick={pick} headingId="reg-page-h" />;
}
