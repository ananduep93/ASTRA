// /sitemap.xml: the public pages (home, all missions, one page per mission). Not admin, API or status.
import { programs } from "@/data/programs";
import { siteUrl } from "@/lib/siteUrl";

export default function sitemap() {
  const base = siteUrl();
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/programs`, changeFrequency: "weekly", priority: 0.9 },
    ...programs.map((p) => ({ url: `${base}/programs/${p.id}`, changeFrequency: "weekly", priority: 0.7 })),
    { url: `${base}/register`, changeFrequency: "weekly", priority: 0.5 },
  ];
}
