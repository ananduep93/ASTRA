"use client";

/**
 * The QR on a mission pass. It holds a link to the admin scanner for this reference
 * (/admin/scan?ref=AST27-XXXXXX), so the desk can scan it with the scanner in /admin or with a
 * phone's normal camera app (the link opens the admin page; it needs an admin login).
 * Nothing private is inside: only the reference code. Dark modules on light, with a quiet zone,
 * because scanners need high contrast whatever the page theme is.
 */
import { useEffect, useState } from "react";

export const passUrl = (origin, reference) => `${origin}/admin/scan?ref=${encodeURIComponent(reference)}`;

export default function PassQR({ reference, label }) {
  const [svg, setSvg] = useState(null);
  useEffect(() => {
    let live = true;
    import("qrcode").then(({ default: QR }) =>
      QR.toString(passUrl(window.location.origin, reference), {
        type: "svg",
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#0A0A0A", light: "#FAFAFA" },
      }).then((s) => live && setSvg(s), () => {})
    );
    return () => {
      live = false;
    };
  }, [reference]);
  return (
    <figure className="reg-qr" aria-label={label}>
      {/* The SVG is built by the qrcode library from our own reference code (no user HTML). */}
      {svg ? <div className="reg-qr-code" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="reg-qr-code reg-qr-code--wait" aria-hidden="true" />}
      <figcaption className="reg-qr-cap">{reference}</figcaption>
    </figure>
  );
}
