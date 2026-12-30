// The new home's first-paint switch (server-safe: no "use client", so the root layout can inline it).
// Before the first paint: the scroll-driven layouts switch on (fx-js), and a repeat visit in this
// tab (fx-seen: back from /register) skips the loader.
// It lives in the root layout's <head> (app/(site)/layout.js), not in FreshRoot: an inline <script>
// inside a client component never runs on an in-app page change and React warns about it.

export const SEEN = "astra:fx-seen";
export const LOADER_ON = true;

// Reset only on a browser reload. Back/Forward keeps its saved position.
export const EARLY = `(function(){
  var d=document.documentElement;
  d.classList.add("fx-js");
  var nav=performance.getEntriesByType("navigation")[0];
  if(location.pathname==="/" && nav && nav.type==="reload"){
    history.scrollRestoration="manual";
    if(location.hash) history.replaceState(history.state,"",location.pathname+location.search);
    window.scrollTo(0,0);
    try { sessionStorage.removeItem("${SEEN}"); } catch(e) {}
  }
  try {
    if(${!LOADER_ON} || sessionStorage.getItem("${SEEN}")==="1") d.classList.add("fx-seen");
  } catch(e) {}
})()`;

// The inline journey uses /explore in history, which has its own layout on reload.
export const EXPLORE_RELOAD = `(function(){
  var nav=performance.getEntriesByType("navigation")[0];
  if(nav && nav.type==="reload"){
    try { sessionStorage.removeItem("${SEEN}"); } catch(e) {}
    location.replace("/"+location.search);
  }
})()`;
