// /sitemap.xml: the public pages (home, all missions, register; /programs/<slug> now redirects to /register). Not admin, API or status.
import { siteUrl } from "@/lib/siteUrl";

export default function sitemap() {
  const base = siteUrl();
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/programs`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/register`, changeFrequency: "weekly", priority: 0.5 },
  ];
}
