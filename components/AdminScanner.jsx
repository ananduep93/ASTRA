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

// Does the page's Permissions-Policy let it use the camera? The policy comes with the page the
// browser loaded, not the page on screen, so an old tab (or a page opened before the camera was
// allowed for /admin) can still block it. Chrome and Edge can tell; other browsers return null.
function cameraBlockedByPage() {
  const pp = typeof document !== "undefined" && (document.permissionsPolicy || document.featurePolicy);
  try {
    return pp && typeof pp.allowsFeature === "function" ? !pp.allowsFeature("camera") : null;
  } catch {
    return null;
  }
}

export default function AdminScanner() {
  const router = useRouter();
  const video = useRef(null);
  const stream = useRef(null);
  const [state, setState] = useState("idle"); // idle | starting | on | found | unsupported | blocked | denied | busy | nocam | error

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => stop, []);

  // Returns a function that reads the QR codes in the current video frame.
  // Uses the browser's BarcodeDetector when it has one (Chrome on Android); otherwise decodes
  // frames in JavaScript with jsQR, which also works on Windows and desktop browsers.
  async function makeReader(v) {
    if (typeof window !== "undefined" && "BarcodeDetector" in window) {
      try {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (formats.includes("qr_code")) {
          const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
          return async () => (await detector.detect(v)).map((c) => String(c.rawValue));
        }
      } catch {
        /* fall through to jsQR */
      }
    }
    const { default: jsQR } = await import("jsqr");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    return async () => {
      if (!v.videoWidth) return [];
      const scale = Math.min(1, 640 / v.videoWidth); // smaller frames decode faster
      const w = Math.round(v.videoWidth * scale);
      const h = Math.round(v.videoHeight * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.drawImage(v, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const code = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
      return code ? [code.data] : [];
    };
  }

  async function start() {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return setState("unsupported");
    }
    // The page itself has the camera switched off: a fresh load of this page fixes it.
    if (cameraBlockedByPage()) return setState("blocked");
    setState("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    } catch (e) {
      if (e?.name === "NotAllowedError") return setState(cameraBlockedByPage() ? "blocked" : "denied");
      // NotReadableError: another app (Zoom, Camera, Meet in another tab) is using the camera.
      return setState(e?.name === "NotReadableError" ? "busy" : e?.name === "NotFoundError" ? "nocam" : "error");
    }
    const v = video.current;
    v.srcObject = stream.current;
    await v.play().catch(() => {});
    let readCodes;
    try {
      readCodes = await makeReader(v);
    } catch {
      stop();
      return setState("error");
    }
    setState("on");
    const read = async () => {
      if (!stream.current) return;
      try {
        const codes = v.readyState >= 2 ? await readCodes() : [];
        const hit = codes.map((c) => String(c).match(REF)?.[0]).find(Boolean);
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
        ) : state === "blocked" ? (
          <button type="button" className="adm-btn" onClick={() => window.location.reload()}>Reload page</button>
        ) : (
          <button type="button" className="adm-btn" onClick={start} disabled={state === "starting" || state === "found"}>
            {state === "starting" ? "Starting…" : "Start camera"}
          </button>
        )}
      </div>
      {/* Camera problems are errors: the red alert box; the normal hint stays a plain status line. */}
      <p {...(["unsupported", "blocked", "denied", "busy", "nocam", "error"].includes(state) ? { className: "adm-notice", "data-kind": "err", role: "alert" } : { className: "adm-sub", role: "status" })}>
        {state === "on" && "Point the camera at the student's QR."}
        {state === "unsupported" && "This browser can't open the camera here. Open your phone's camera app, point it at the QR and tap the link, or type the reference below."}
        {state === "blocked" && "This page was opened without camera access. Press Reload page, then Start camera again."}
        {state === "denied" && "Camera permission was refused. Click the camera or lock icon next to the address, allow the camera for this site, and try again. You can also type the reference below."}
        {state === "busy" && "Another app is using the camera. Close it (Zoom, Meet, the Camera app) and press Start camera again."}
        {state === "nocam" && "No camera was found on this device. Type the reference below."}
        {state === "error" && "The camera could not start. Type the reference below."}
      </p>
    </div>
  );
}
