// GET /api/programs: public program info (safe fields only) + the master switch.
// The site falls back to data/programs.js ("TBA") when this fails.
// TEST MODE (local dev only, lib/server/testMode.js): every program is reported open with its DRAFT
// fee, flagged testMode so the page can label it. Nothing in the database is changed.
import { getPublicData } from "@/lib/server/publicData";
import { isTestMode } from "@/lib/server/testMode";
import { db } from "@/lib/server/db";
import { ipOf } from "@/lib/server/request";

export async function GET(request) {
  const ip = ipOf(request);
  const data = await getPublicData(ip);
  // 200 with ok:false (not 503): the site simply falls back to "TBA", and a failed status would put
  // an error in every visitor's browser console.
  if (!data) return Response.json({ ok: false, error: "unavailable" }, { headers: { "Cache-Control": "no-store" } });

  if (isTestMode()) {
    const { data: drafts } = await db({ ip }).from("programs").select("slug, fee_paise");
    const fee = new Map((drafts ?? []).map((d) => [d.slug, d.fee_paise]));
    return Response.json(
      {
        ok: true,
        ...data,
        testMode: true,
        open: true,
        programs: data.programs.map((p) => ({ ...p, open: fee.get(p.slug) != null, feePaise: fee.get(p.slug) ?? null, feeIsTest: true })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
  return Response.json(
    { ok: true, ...data },
    // A few seconds of CDN caching is fine: seats are enforced in the database anyway.
    { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" } }
  );
}
