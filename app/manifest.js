// /manifest.webmanifest: name, icons and colours when the site is added to a home screen.
import { colors } from "@/lib/theme";

export default function manifest() {
  return {
    name: "ASTRA 2027",
    short_name: "ASTRA 2027",
    description: "ASTRA 2027, the inter-college arts and tech fest of Don Bosco College, Mampetta.",
    start_url: "/",
    display: "standalone",
    background_color: colors.black,
    theme_color: colors.black,
    icons: [
      { src: "/icon.png", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
