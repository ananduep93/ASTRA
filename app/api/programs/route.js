// GET /api/programs: public program info (safe fields only) + the master switch.
// The site falls back to data/programs.js ("TBA") when this fails.
import { getPublicData } from "@/lib/server/publicData";
import { ipOf } from "@/lib/server/request";

export async function GET(request) {
  const data = await getPublicData(ipOf(request));
  // 200 with ok:false (not 503): the site simply falls back to "TBA", and a failed status would put
  // an error in every visitor's browser console.
  if (!data) return Response.json({ ok: false, error: "unavailable" }, { headers: { "Cache-Control": "no-store" } });
  return Response.json(
    { ok: true, ...data },
    // A few seconds of CDN caching is fine: seats are enforced in the database anyway.
    { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" } }
  );
}
