// /robots.txt: keep the admin panel and the API out of search engines. (No sitemap lists them either.)
export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/status"] }],
  };
}
