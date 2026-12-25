/**
 * Words on the new home (2026-12-21 redesign). Plain festival language: no "missions" or
 * "squads". Facts (date, venue, programs, fees, prizes) come from data/site.js and
 * data/programs.js (live values from the admin panel where they exist); nothing here invents one.
 */
export const COPY = {
  loader: { tag: "Inter-college arts & tech fest" },
  nav: { programs: "Programs", memories: "2026", register: "Register" },
  hero: {
    // The 2026 stage (the red LED wall, the fashion show line-up), seen through the letters, then
    // full screen. From "program images/gallery/gal008.jpg" (6720 px): 2560 + 1400 px WebP.
    image: "/home/hero-stage-2560.webp",
    imageSmall: "/home/hero-stage-1400.webp",
    imageAlt: "The ASTRA 2026 stage: a line-up in front of the red LED wall",
    eyebrow: "Inter-college arts & tech fest",
    year: "2027",
    browse: "See programs",
    // Over the photo once you are through the letters (one entry per line).
    lines: ["One day.", "One campus.", "Every kind", "of talent."],
  },
  programs: {
    eyebrow: "Programs",
    headline: ["ways to", "take the", "stage."], // after the count
    lead: "Arts, tech, gaming, business and fun. Pick a program, register online, and show your pass at the desk on the day.",
    hint: "Keep scrolling",
    hintTouch: "Swipe or scroll", // touch screens
    register: "Register",
    soon: "Opens soon",
    open: "Open",
    entry: "Entry",
    firstPrize: "1st prize",
    prizeSoon: "Prizes announced soon",
    endTitle: ["Found", "yours?"],
    endText: "Registration takes two minutes. You get a reference code and a QR pass.",
    endCta: "Start registering",
    all: "All",
    filterLabel: "Show programs by category",
    status: "Check your registration",
  },
  tunnel: {
    title: ["ASTRA", "2026"],
    sub: "Last year, in photos",
  },
  reels: {
    title: ["Relive", "the night"],
    sound: "Tap for sound", // what a press does: "Sound on" read as if it already was
    mute: "Mute",
  },
  about: {
    eyebrow: "About ASTRA",
  },
  footer: {
    cta: ["See you", "on stage."],
    register: "Register now",
    status: "Check your registration",
    findUs: "Find us",
    coordinators: "Coordinators",
    when: "When",
    where: "Where",
    top: "Back to top",
    made: "ASTRA 2027 · Don Bosco College, Mampetta",
  },
};

/** Category words as shown on the home page (data/programs.js "squad" values). */
export const CATEGORY_LABEL = {
  Arts: "Arts",
  Tech: "Tech",
  Gaming: "Gaming",
  Business: "Business",
  Fun: "Fun",
  "Social Work": "Social",
};
