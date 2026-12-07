// 404 for a URL that matches no route. The app has two root layouts ((site) and (admin)), so this
// page brings its own <html>, fonts and theme (Next 16 docs: global-not-found.js, needs
// experimental.globalNotFound in next.config.mjs).
import { display, body } from "@/lib/fonts";
import { colors } from "@/lib/theme";
import NotFoundView from "@/components/NotFound/NotFoundView";

export const metadata = {
  title: "Page not found | ASTRA 2027",
  description: "This page does not exist. Go back to ASTRA 2027 or see all missions.",
  robots: { index: false },
};

export const viewport = { themeColor: colors.black, width: "device-width", initialScale: 1 };

export default function GlobalNotFound() {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body style={{ margin: 0, background: colors.black }}>
        <NotFoundView />
      </body>
    </html>
  );
}
