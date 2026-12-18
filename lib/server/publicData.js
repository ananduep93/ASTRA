/** Public program info and settings, read on the server. Returns null when the database is unreachable. */
import "server-only";
import { db, rpc } from "./db";
import { env } from "./env";

export async function getPublicData(ip = "server") {
  const c = db({ ip });
  if (!c) return null;
  try {
    const [p, s] = await Promise.all([c.rpc("get_public_programs"), c.rpc("get_public_settings")]);
    if (p.error || s.error || !Array.isArray(p.data)) {
      // Log why (code only for database errors; no student data is involved in these reads).
      const e = p.error || s.error;
      console.error(`[db] public data failed: ${e ? e.code || `network: ${String(e.message ?? "").slice(0, 160)}` : "no program list"}`);
      return null;
    }
    const settings = s.data ?? {};
    return {
      open: Boolean(settings.registration_open),
      announcement: settings.announcement || null,
      contact: { email: settings.contact_email || null, phone: settings.contact_phone || null },
      // Only the fields the public may see (get_public_programs already hides draft fees).
      programs: p.data.map((r) => ({
        slug: r.slug,
        name: r.name,
        feePaise: r.fee_paise, // null unless the fee is confirmed
        isTeam: r.is_team,
        minTeam: r.min_team,
        maxTeam: r.max_team,
        seatsLeft: r.seats_left, // null = unlimited
        open: Boolean(r.open_now), // program switch AND master switch
        rules: r.rules,
        date: r.event_date,
        venue: r.venue,
        prizeFirst: r.prize_first, // rupees
        prizeSecond: r.prize_second,
        coordinatorName: r.coordinator_name,
        coordinatorPhone: r.coordinator_phone,
      })),
    };
  } catch (e) {
    console.error(`[db] public data failed: ${String(e?.message ?? e).slice(0, 160)}`);
    return null;
  }
}

/** UPI details for the payment step: admin setting first, then the server env var. */
export async function getUpi(ip) {
  const s = await rpc(db({ ip }), "get_public_settings");
  return { upiId: s?.upi_id || env.upiId || null, upiPayee: s?.upi_payee || env.upiPayee || null };
}
