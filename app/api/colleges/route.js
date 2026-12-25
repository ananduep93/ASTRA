// GET /api/colleges: the active colleges for the registration form's search, as small rows
// [id, name, district, aliases]. Public data. When it fails the form lets people type their college.
import { getColleges } from "@/lib/server/colleges";
import { ipOf } from "@/lib/server/request";

export async function GET(request) {
  ipOf(request); // read per request: never prerendered at build time
  const list = await getColleges();
  // 200 with ok:false (like /api/programs): no error in the visitor's console. An empty list means "not imported yet".
  if (!list?.length) return Response.json({ ok: false, error: "unavailable" }, { headers: { "Cache-Control": "no-store" } });
  return Response.json(
    { ok: true, colleges: list.map((c) => (c.aliases?.length ? [c.id, c.name, c.district, c.aliases] : [c.id, c.name, c.district])) },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } }
  );
}
