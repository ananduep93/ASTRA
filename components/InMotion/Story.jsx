import Link from "next/link";
import Image from "next/image";
import { site } from "@/data/site";
import { SQUADS } from "@/data/programs";
import { aboutCopy, memoryPosters } from "@/data/memories";
import { MISSION_COUNT, PRIZE_POOL, rupees } from "@/data/briefing";
import { legalLinks } from "@/data/legal";
import { RegisterLink } from "./Header";
import Medal from "./Medal";
import { FilmButton } from "./Film";
import { Wordmark, Arrow, Spark } from "./Print";

export function About() {
  return (
    <section id="about" className="about">
      <div className="about-copy">
        <div className="about-mark">
          <h2 className="micro">
            <Spark /> {aboutCopy.title}
          </h2>
          <Medal>
            <div className="token" aria-hidden="true">
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} style={{ transform: "translateZ(" + i + "px)" }} />
              ))}
              <svg viewBox="0 0 160 160">
                <defs>
                  <path id="rim" d="M80 80m-61 0a61 61 0 1 1 122 0a61 61 0 1 1 -122 0" />
                </defs>
                <text fill="currentColor">
                  <textPath href="#rim" textLength="383">
                    ASTRA 2027 ✳ DON BOSCO COLLEGE ✳ MAMPETTA ✳{" "}
                  </textPath>
                </text>
              </svg>
            </div>
          </Medal>
        </div>
        <p>
          {[aboutCopy.lead, aboutCopy.rest]
            .join(" ")
            .split(" ")
            .map((word, i) => (
              <span key={i} style={{ "--word": i }}>
                {word}{" "}
              </span>
            ))}
        </p>
      </div>
      <div className="figures">
        {[
          [MISSION_COUNT, "Programs"],
          [SQUADS.length, "Categories"],
          [rupees(PRIZE_POOL), "Prizes announced"],
        ].map(([n, t]) => (
          <p className="rise" key={t}>
            <b>{n}</b>
            <span className="micro">{t}</span>
          </p>
        ))}
      </div>
      <div className="tapes" aria-hidden="true">
        {[0, 1].map((index) => (
          <div key={index}>
            <p>
              {Array.from({ length: 4 }, () => (index ? ["ASTRA ’27", "05 FEB"] : SQUADS))
                .flat()
                .map((s, i) => (
                  <span key={i}>
                    {s}
                    <Spark />
                  </span>
                ))}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
export function Highlights() {
  return (
    <section id="highlights" className="highlights">
      <div className="gallery-stage">
        <div className="gallery-title">
          <p className="micro">ASTRA 2026</p>
          <h2 className="big-title">Highlights</h2>
          <FilmButton />
        </div>
        <div className="photo-stream">
          {[1, 2, 6, 9, 5, 8, 3, 7, 0, 4].map((id, i) => {
            const photo = memoryPosters[id];
            return (
              <figure
                key={id}
                style={{
                  "--index": Math.floor(i / 2),
                  "--side": i % 2 ? 1 : -1,
                  "--angle": [-9, 6, 5, -11, 8, -6, -7, 10, 5, -5][i] + "deg",
                }}
              >
                <Image src={photo.src} alt={photo.alt} width={960} height={640} unoptimized />
              </figure>
            );
          })}
        </div>
      </div>
    </section>
  );
}
const answers = [
  [
    "Where and when is ASTRA?",
    <>
      Join us on February 5, 2027 at <a href={site.location.mapsHref}>{site.college}</a>. Each program lists
      its own start time and venue.
    </>,
  ],
  [
    "How do I register?",
    <>
      Choose a <a href="#programs">program</a>, read its rules and select Register. Enter your details and
      follow the payment instructions. Keep your registration reference for checking your status.
    </>,
  ],
  [
    "Can I enter with a team?",
    <>
      Team sizes vary by program. Open a program to check the entry requirements before registering your
      teammates.
    </>,
  ],
  [
    "How do I check my registration?",
    <>
      Use your registration reference and mobile number on the{" "}
      <Link href="/status" prefetch={false}>
        status page
      </Link>
      .
    </>,
  ],
  [
    "Who can I contact?",
    <>
      Program coordinators are listed under each program where available. You can also visit the{" "}
      <Link href="/contact" prefetch={false}>
        contact page
      </Link>
      .
    </>,
  ],
];
export function FAQ() {
  return (
    <section id="faq" className="faq">
      <div className="faq-fold">
        <h2 className="big-title rise">
          FAQ<span>.</span>
        </h2>
        <div>
          {answers.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <span className="expand" aria-hidden="true" />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer id="venue" className="credits">
      <div className="credit-fold">
        <div className="last-call">
          <h2 className="big-title rise">
            See you there<span>.</span>
          </h2>
          <RegisterLink>Register now</RegisterLink>
        </div>
        <div className="credit-lines">
          <div>
            <h3 className="micro">05 Feb 2027</h3>
            <a href={site.location.mapsHref}>
              {site.college} <Arrow direction={-45} />
            </a>
          </div>
          <div>
            <h3 className="micro">Festival coordinators</h3>
            <p>{site.coordinators.join(" · ")}</p>
          </div>
          <a href="#top" className="back-up">
            Back to top <Arrow direction={-90} />
          </a>
        </div>
        <div className="final-logo" aria-hidden="true">
          <Wordmark />
        </div>
        <nav aria-label="More information">
          <span>© ASTRA 2027</span>
          <Link prefetch={false} href="/status">
            Registration status
          </Link>
          {legalLinks.map(({ href, label }) => (
            <Link prefetch={false} key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
