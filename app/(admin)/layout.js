// Root layout for /admin: its own <html>. It does NOT load GSAP, Lenis, React Three Fiber, the
// canvas or any public scroll logic (those live in app/(site)/layout.js + components/Providers).
// Not indexed, not linked from the public site.
import { Instrument_Sans } from "next/font/google";
import { themeCssVars } from "@/lib/theme";
import "./admin.css";

const body = Instrument_Sans({ subsets: ["latin"], weight: "variable", variable: "--font-instrument-sans", display: "swap" });

export const metadata = {
  title: { default: "Admin · ASTRA 2027", template: "%s · Admin · ASTRA 2027" },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#F2F5F0" };

export default function AdminRoot({ children }) {
  return (
    <html lang="en" className={body.variable}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCssVars() }} />
      </head>
      <body className="adm-body">{children}</body>
    </html>
  );
}
