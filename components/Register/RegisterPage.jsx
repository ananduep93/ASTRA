"use client";

/** /register body: rendered in the browser only (it reads the URL and sessionStorage). */
import { Suspense, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { programs } from "@/data/programs";
import { registerCopy as COPY } from "@/data/register";
import RegisterForm from "./RegisterForm";

const noSubscribe = () => () => {};
const known = (s) => (programs.some((p) => p.id === s) ? s : null);

export default function RegisterPage() {
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  const loading = <p className="reg-note">{COPY.loading}</p>;
  return onClient ? (
    <Suspense fallback={loading}>
      <Inner />
    </Suspense>
  ) : (
    loading
  );
}

function Inner() {
  // Next's search params, not window.location: on a client-side move here the address bar
  // changes only after this first renders.
  const params = useSearchParams();
  const urlSlug = known(params.get("program"));
  const [slug, setSlug] = useState(urlSlug);
  // Next keeps this page mounted while you are elsewhere: a Register press for another program
  // arrives as a new ?program= here, which starts that program's form.
  const [seen, setSeen] = useState(urlSlug);
  // The program the page was opened for (a program card's Register). Back from its first step then
  // closes the page (back to that card) instead of showing "Choose a program": the list is only
  // for a plain Register button (the navbar's), opened with no program.
  const [origin, setOrigin] = useState(urlSlug);
  if (urlSlug !== seen) {
    setSeen(urlSlug);
    setSlug(urlSlug);
    setOrigin(urlSlug);
  }
  const pick = (s) => {
    setSlug(s);
    const u = new URL(window.location.href);
    if (s) u.searchParams.set("program", s);
    else u.searchParams.delete("program");
    history.replaceState(history.state, "", u);
  };
  return <RegisterForm key={slug ?? "pick"} slug={slug} onPick={origin && slug === origin ? null : pick} headingId="reg-page-h" />;
}
