// The new home's first-paint switch (server-safe: no "use client", so the root layout can inline it).
// Before the first paint: the scroll-driven layouts switch on (fx-js), and a repeat visit in this
// tab (fx-seen: back from /register) skips the loader.
// It lives in the root layout's <head> (app/(site)/layout.js), not in FreshRoot: an inline <script>
// inside a client component never runs on an in-app page change and React warns about it.

export const SEEN = "astra:fx-seen";
// 2026-12-21: the loader intro is off (Anandu has a separate intro to add here later). Set this to
// true to bring the counter loader back.
export const LOADER_ON = false;

export const EARLY = `(function(){try{var d=document.documentElement;d.classList.add("fx-js");if(${LOADER_ON ? "" : "true||"}sessionStorage.getItem("${SEEN}")==="1")d.classList.add("fx-seen")}catch(e){}})()`;
