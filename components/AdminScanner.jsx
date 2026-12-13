"use client";

/**
 * Registration desk QR scanner (/admin/scan). Uses the browser's own BarcodeDetector (Chrome on
 * Android has it; no extra library). The camera starts only when the admin presses "Start camera",
 * and stops as soon as a pass is read or the page is left.
 * Where the browser has no scanner (iPhone Safari, Windows Chrome), the phone's normal camera app
 * works too: the QR is a link to /admin/scan?ref=..., and the reference can always be typed.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const REF = /AST27-[23456789A-HJ-NP-Z]{6}/i;
const EVERY_MS = 250; // ~4 reads a second: quick, and light on a phone's battery

export default function AdminScanner() {
  const router = useRouter();
  const video = useRef(null);
  const stream = useRef(null);
  const [state, setState] = useState("idle"); // idle | starting | on | found | unsupported | denied | error

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => stop, []);

  async function start() {
    if (typeof window === "undefined" || !("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
      return setState("unsupported");
    }
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (!formats.includes("qr_code")) return setState("unsupported");
    } catch {
      return setState("unsupported");
    }
    setState("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    } catch (e) {
      return setState(e?.name === "NotAllowedError" ? "denied" : "error");
    }
    const v = video.current;
    v.srcObject = stream.current;
    await v.play().catch(() => {});
    setState("on");
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    const read = async () => {
      if (!stream.current) return;
      try {
        const codes = v.readyState >= 2 ? await detector.detect(v) : [];
        const hit = codes.map((c) => String(c.rawValue).match(REF)?.[0]).find(Boolean);
        if (hit) {
          stop();
          setState("found");
          navigator.vibrate?.(80);
          router.push(`/admin/scan?ref=${hit.toUpperCase()}`);
          return;
        }
      } catch {
        /* one bad frame: try the next */
      }
      setTimeout(read, EVERY_MS);
    };
    read();
  }

  return (
    <div className="adm-card adm-scan">
      <div className="adm-scan-view" data-on={state === "on" ? "" : undefined}>
        <video ref={video} muted playsInline aria-label="Camera view" />
        {state !== "on" && <span className="adm-scan-ph">{state === "found" ? "Pass found. Opening…" : "Camera off"}</span>}
      </div>
      <div className="adm-actions">
        {state === "on" ? (
          <button type="button" className="adm-btn adm-btn--ghost" onClick={() => { stop(); setState("idle"); }}>Stop camera</button>
        ) : (
          <button type="button" className="adm-btn" onClick={start} disabled={state === "starting" || state === "found"}>
            {state === "starting" ? "Starting…" : "Start camera"}
          </button>
        )}
      </div>
      <p className="adm-sub" role="status">
        {state === "on" && "Point the camera at the student's QR."}
        {state === "unsupported" && "This browser can't scan inside the page. Use Chrome on Android, or open your phone's camera app, point it at the QR and tap the link. You can also type the reference below."}
        {state === "denied" && "Camera permission was refused. Allow the camera for this site in the browser settings, or type the reference below."}
        {state === "error" && "The camera could not start. Type the reference below."}
      </p>
    </div>
  );
}
