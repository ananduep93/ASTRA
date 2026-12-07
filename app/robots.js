// /robots.txt: keep the admin panel and the API out of search engines, and point to the sitemap
// (app/sitemap.js, public pages only).
import { siteUrl } from "@/lib/siteUrl";

export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/status"] }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
