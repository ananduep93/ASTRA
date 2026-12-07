/**
 * The site's public address, for absolute URLs (canonical links, share images, sitemap).
 * 1. NEXT_PUBLIC_SITE_URL, if set (e.g. https://astra2027.in): set it in Vercel once the domain is final.
 * 2. Vercel's production domain (VERCEL_PROJECT_PRODUCTION_URL, set automatically on every Vercel
 *    build and run, without https://): the shortest custom domain, else the *.vercel.app one.
 * 3. http://localhost:3000 for local runs.
 * No trailing slash.
 */
export function siteUrl() {
  const set = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (set) return set.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}
