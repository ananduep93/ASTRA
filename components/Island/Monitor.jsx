"use client";
import { useState, useEffect, useRef } from "react";
import "./monitor.css";

const release = Date.parse("2026-12-18T00:00:00+05:30");
const reports = [
  [
    "Earth-616",
    "Two skies are visible above the same horizon. The Avengers have traced the second skyline to a breach over the northern mountains.",
  ],
  [
    "The Void",
    "Fragments of vanished worlds are gathering beyond the rift. A distress signal repeats every eleven seconds. No sender has been identified.",
  ],
  [
    "Latveria",
    "The fortress is drawing power from the collision. Follow the river through the valley to reach the gates before the next surge.",
  ],
];
function Clock() {
  const [now, setNow] = useState(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.floor(Math.abs((now ?? release) - release) / 1000);
  return (
    <div className="temporal">
      <div>AVENGERS · DOOMSDAY</div>
      <strong role="timer">
        {[
          Math.floor(seconds / 86400),
          Math.floor(seconds / 3600) % 24,
          Math.floor(seconds / 60) % 60,
          seconds % 60,
        ].map((n, i) => (
          <span key={i}>
            {String(n).padStart(2, "0")}
            <small>{["D", "H", "M", "S"][i]}</small>
          </span>
        ))}
      </strong>
      <div>
        {now >= release ? "SINCE RELEASE" : "TO RELEASE"}　/　18 DEC 2026
      </div>
    </div>
  );
}

// A continuous detuned synth texture, with short resonant metal transients.
function soundField() {
  const ctx = new AudioContext(),
    gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  const low = ctx.createBiquadFilter();
  low.frequency.value = 215;
  low.connect(gain);
  for (const hz of [48.9, 49.14, 73.4, 98, 98.35]) {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = hz;
    osc.connect(low);
    osc.start();
  }
  const breath = ctx.createOscillator(),
    depth = ctx.createGain();
  breath.frequency.value = 0.095;
  depth.gain.value = 70;
  breath.connect(depth).connect(low.frequency);
  breath.start();
  return {
    async start() {
      await ctx.resume();
      gain.gain.setTargetAtTime(0.046, ctx.currentTime, 0.25);
    },
    hit() {
      const t = ctx.currentTime;
      for (const hz of [784, 1551, 2467]) {
        const osc = ctx.createOscillator(),
          amp = ctx.createGain();
        osc.frequency.value = hz;
        amp.gain.setValueAtTime(0.24, t);
        amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
        osc.connect(amp).connect(gain);
        osc.start();
        osc.stop(t + 0.4);
      }
    },
    close() {
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
      setTimeout(() => ctx.close(), 170);
    },
  };
}
export default function Monitor({ visible }) {
  const [report, setReport] = useState(0);
  const [enabled, setEnabled] = useState(false);
  const audio = useRef(null),
    dialog = useRef(null);
  useEffect(() => {
    const hover = (e) => {
      const el = e.target.closest?.("a,button,select");
      if (el && !el.contains(e.relatedTarget)) audio.current?.hit();
    };
    const mute = () => {
      audio.current?.close();
      audio.current = null;
      setEnabled(false);
    };
    document.addEventListener("pointerover", hover);
    window.addEventListener("pagehide", mute);
    return () => {
      document.removeEventListener("pointerover", hover);
      window.removeEventListener("pagehide", mute);
      audio.current?.close();
    };
  }, []);
  async function toggle() {
    if (audio.current) {
      audio.current.close();
      audio.current = null;
      setEnabled(false);
      return;
    }
    const sound = soundField();
    audio.current = sound;
    try {
      await sound.start();
      if (audio.current === sound) setEnabled(true);
    } catch {
      sound.close();
      audio.current = null;
    }
  }
  return (
    <>
      <button
        className="soundSwitch"
        aria-label="Ambient sound"
        aria-pressed={enabled}
        onClick={toggle}
      >
        {[9, 18, 12, 22, 10].map((n, i) => (
          <i key={i} style={{ height: n }} />
        ))}
      </button>

      <div className="incursion" hidden={!visible}>
        <Clock />
        {reports.map(([name], i) => (
          <button
            className="signal"
            data-node={i}
            key={name}
            onClick={() => {
              setReport(i);
              dialog.current.showModal();
            }}
          >
            <b />
            {name}
          </button>
        ))}
        <div className="dive">SCROLL TO DESCEND ↓</div>
      </div>
      <dialog ref={dialog} className="intel" aria-labelledby="place">
        <button
          aria-label="Close briefing"
          onClick={() => dialog.current.close()}
        >
          ×
        </button>
        <small>CLASSIFIED　/　0{report + 1}</small>
        <h2 id="place">{reports[report][0]}</h2>
        <p>{reports[report][1]}</p>
      </dialog>
    </>
  );
}
