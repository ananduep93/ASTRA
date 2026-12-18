// /sitemap.xml: the public pages (home, all missions, register; /programs/<slug> now redirects to /register). Not admin, API or status.
import { siteUrl } from "@/lib/siteUrl";
import { legalLinks } from "@/data/legal";

export default function sitemap() {
  const base = siteUrl();
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/programs`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/register`, changeFrequency: "weekly", priority: 0.5 },
    // The policy pages (data/legal.js).
    ...legalLinks.map((l) => ({ url: `${base}${l.href}`, changeFrequency: "monthly", priority: 0.3 })),
  ];
}
