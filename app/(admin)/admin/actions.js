"use server";

/**
 * Every admin change goes through here. Each action re-checks the session, the admins row
 * (active, role, program scope) and validates input with zod, then writes through a data client
 * that names the admin as the actor, so the audit log records who, what, before/after and the IP.
 * The SQL functions check permissions a second time. No hard deletes of registrations or payments.
 */
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "zod";
import { authClient, getAdmin, inScope, canWrite, ROLES } from "@/lib/server/auth";
import { db, rpc } from "@/lib/server/db";
import { clientIp } from "@/lib/server/request";
import { COLLEGE_JOIN, collegeOf } from "@/lib/collegeName";
import { normPhone } from "@/lib/server/validate";
import { IDLE_COOKIE, AUTH_COOKIE_OPTIONS, signSeen, DEVICE_COOKIE, DEVICE_MAX_AGE, signDevice, knownDevice, loginLimits } from "@/lib/server/session";
import { backupLater } from "@/lib/server/sheetsBackup";

/* ------------------------------------------------------------ helpers */
const back = (to, params) => {
  const safe = typeof to === "string" && to.startsWith("/admin") && !to.startsWith("//") ? to : "/admin";
  const u = new URL(safe, "http://x");
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  redirect(u.pathname + u.search);
};
const str = (fd, k) => String(fd.get(k) ?? "").trim();
const ERR = {
  forbidden: "You don't have permission to do that.",
  reason_required: "Give a reason.",
  already_reviewed: "Already reviewed by someone else.",
  wrong_status: "That change isn't possible from the current status.",
  not_found: "Not found.",
  invalid: "Check the values and try again.",
  server: "Something went wrong. Try again.",
  unavailable: "The database is unreachable.",
};
const errText = (code) => ERR[code] ?? ERR.server;

/** The acting admin, or bounce. Every action starts here. */
async function actor(fd, { write = true, roles = ROLES } = {}) {
  const a = await getAdmin();
  if (a.state === "anon") redirect("/admin/login");
  if (a.state !== "ok" || !roles.includes(a.profile.role) || (write && !canWrite(a))) back(str(fd, "next"), { err: ERR.forbidden });
  return a;
}

/** The registration's program, checked against the admin's scope. */
async function regInScope(a, registrationId, fd) {
  const { data } = await db({ ip: a.ip }).from("registrations").select("id, program_slug").eq("id", registrationId).maybeSingle();
  if (!data) back(str(fd, "next"), { err: ERR.not_found });
  if (!inScope(a, data.program_slug)) back(str(fd, "next"), { err: ERR.forbidden });
  return data;
}

/* ------------------------------------------------------------ login / logout */
const LOGIN_IP_MAX = 20; // attempts per 15 min per IP
// Failures: 5 per 15 min, counted per device / network (lib/server/session.js loginLimits).
const WINDOW = 900;

export async function login(_prev, fd) {
  const generic = { error: "Email or password is incorrect." };
  const parsed = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) }).safeParse({
    email: str(fd, "email").toLowerCase(),
    password: String(fd.get("password") ?? ""),
  });
  if (!parsed.success) return generic;
  const { email, password } = parsed.data;
  const ip = await clientIp();
  const data = db({ ip });
  const sb = await authClient();
  if (!data || !sb) return { error: "Sign-in is not available right now." };

  const jar = await cookies();
  const device = await knownDevice(jar.get(DEVICE_COOKIE)?.value, email);
  const limits = loginLimits({ ip, email, device });
  const limit = (bucket, max, peek) => rpc(data, "rate_limit", { p_bucket: bucket, p_max: max, p_window: WINDOW, p_peek: peek });
  // Everyone on the college Wi-Fi can share one IP: the total per IP does not count for a known device.
  const ipOk = device ? true : await limit(`login:ip:${ip}`, LOGIN_IP_MAX, false);
  const room = await Promise.all(limits.map((l) => limit(l.bucket, l.max, true)));
  if (ipOk !== true || room.some((r) => r !== true)) return { error: "Too many attempts. Try again in 15 minutes." };

  const fail = async () => {
    await Promise.all(limits.map((l) => limit(l.bucket, l.max, false)));
    return generic;
  };
  const { data: auth, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !auth?.user) return fail();

  const { data: profile } = await data.from("admins").select("is_active").eq("user_id", auth.user.id).maybeSingle();
  if (!profile?.is_active) {
    await sb.auth.signOut({ scope: "local" });
    return fail(); // same message: no hint whether the account exists
  }
  await data.from("audit_log").insert({
    actor: auth.user.id, actor_email: auth.user.email, action: "admin.login", entity: "admins", entity_id: auth.user.id, ip,
  });
  const seen = await signSeen(auth.user.id);
  jar.set(IDLE_COOKIE, seen, { ...AUTH_COOKIE_OPTIONS, maxAge: 60 * 60 * 12 });
  const dev = await signDevice(email, device ?? undefined);
  if (dev) jar.set(DEVICE_COOKIE, dev, { ...AUTH_COOKIE_OPTIONS, path: "/admin", maxAge: DEVICE_MAX_AGE });
  redirect("/admin");
}

export async function logout() {
  const sb = await authClient();
  await sb?.auth.signOut({ scope: "local" }).catch(() => {});
  (await cookies()).delete(IDLE_COOKIE);
  redirect("/admin/login?reason=out");
}

/* ------------------------------------------------------------ payments */
export async function reviewPayment(fd) {
  const a = await actor(fd);
  const id = z.uuid().safeParse(str(fd, "registration_id"));
  if (!id.success) back(str(fd, "next"), { err: ERR.invalid });
  await regInScope(a, id.data, fd);
  const approve = str(fd, "decision") === "approve";
  const res = await rpc(a.db(), "admin_review_payment", { p_registration_id: id.data, p_approve: approve, p_reason: str(fd, "reason").slice(0, 500) || null });
  if (!res?.ok) back(str(fd, "next"), { err: errText(res?.error) });
  back(str(fd, "after") || str(fd, "next"), { ok: approve ? "Payment approved: registration confirmed." : "Payment rejected." });
}

/* ------------------------------------------------------------ registrations */
export async function setStatus(fd) {
  const a = await actor(fd);
  const id = z.uuid().safeParse(str(fd, "registration_id"));
  const status = z.enum(["confirmed", "cancelled", "rejected"]).safeParse(str(fd, "status"));
  if (!id.success || !status.success) back(str(fd, "next"), { err: ERR.invalid });
  await regInScope(a, id.data, fd);
  const res = await rpc(a.db(), "admin_set_status", { p_registration_id: id.data, p_status: status.data, p_reason: str(fd, "reason").slice(0, 500) || null });
  if (!res?.ok) back(str(fd, "next"), { err: errText(res?.error) });
  back(str(fd, "next"), { ok: `Registration ${status.data}.` });
}

export async function editContact(fd) {
  const a = await actor(fd);
  const id = z.uuid().safeParse(str(fd, "registration_id"));
  const v = z
    .object({
      student_name: z.string().min(2).max(80).regex(/^[^<>]*$/),
      phone: z.string().transform(normPhone).pipe(z.string()),
      email: z.email().max(254),
      college_name: z.string().min(2).max(160).regex(/^[^<>]*$/),
      student_id: z.string().min(1).max(40).regex(/^[^<>]*$/),
      course: z.string().min(1).max(60).regex(/^[^<>]*$/),
      year: z.string().min(1).max(20).regex(/^[^<>]*$/),
    })
    .safeParse(Object.fromEntries(["student_name", "phone", "email", "college_name", "student_id", "course", "year"].map((k) => [k, k === "email" ? str(fd, k).toLowerCase() : str(fd, k)])));
  if (!id.success || !v.success) back(str(fd, "next"), { err: ERR.invalid });
  await regInScope(a, id.data, fd);
  // The college: unchanged text keeps its link; changed text becomes a typed college.
  const { college_name: college, ...patch } = v.data;
  const { data: now } = await a.db().from("registrations").select(`college_name, ${COLLEGE_JOIN}`).eq("id", id.data).maybeSingle();
  if (!now) back(str(fd, "next"), { err: ERR.server });
  if (college !== collegeOf(now)) Object.assign(patch, { college_name: college, college_id: null, college_other: college.length >= 3 && college.length <= 120 ? college : null });
  const { error } = await a.db("registration.edit_contact").from("registrations").update(patch).eq("id", id.data);
  if (error) back(str(fd, "next"), { err: error.code === "23505" ? "That phone already has a live registration for this program." : ERR.server });
  back(str(fd, "next"), { ok: "Contact details saved." });
}

export async function saveNotes(fd) {
  const a = await actor(fd);
  const id = z.uuid().safeParse(str(fd, "registration_id"));
  if (!id.success) back(str(fd, "next"), { err: ERR.invalid });
  await regInScope(a, id.data, fd);
  const notes = str(fd, "admin_notes").slice(0, 2000) || null;
  const { error } = await a.db("registration.notes").from("registrations").update({ admin_notes: notes }).eq("id", id.data);
  back(str(fd, "next"), error ? { err: ERR.server } : { ok: "Notes saved." });
}

export async function checkIn(fd) {
  const a = await actor(fd);
  const ids = z.array(z.uuid()).min(1).max(200).safeParse(fd.getAll("registration_id").map(String));
  if (!ids.success) back(str(fd, "next"), { err: "Select at least one registration." });
  const res = await rpc(a.db(), "admin_check_in", { p_ids: ids.data, p_undo: str(fd, "undo") === "1" });
  if (!res?.ok) back(str(fd, "next"), { err: errText(res?.error) });
  back(str(fd, "next"), { ok: `${res.count} ${str(fd, "undo") === "1" ? "check-in(s) undone" : "checked in"}.` });
}

/* ------------------------------------------------------------ cash at the desk (QR scan) */
/** The desk took the cash: Unpaid -> Paid (cash). Optionally checks them in at the same time. */
export async function collectCash(fd) {
  const a = await actor(fd);
  const id = z.uuid().safeParse(str(fd, "registration_id"));
  if (!id.success) back(str(fd, "next"), { err: ERR.invalid });
  await regInScope(a, id.data, fd);
  const res = await rpc(a.db(), "admin_collect_cash", { p_registration_id: id.data });
  if (!res?.ok) back(str(fd, "next"), { err: res?.error === "sold_out" ? "This program is full: no seat left to confirm." : errText(res?.error) });
  if (res.already) back(str(fd, "next"), { ok: "Already Paid: nothing was saved again." });
  backupLater(res.reference, "Paid cash");
  if (str(fd, "also_check_in") === "on") await rpc(a.db(), "admin_check_in", { p_ids: [id.data], p_undo: false });
  back(str(fd, "next"), { ok: "Cash saved. The registration is Paid. Receipt below." });
}

/* ------------------------------------------------------------ programs */
const rupeesToPaise = (v) => {
  const s = String(v ?? "").trim();
  if (s === "") return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
};
const intOrNull = (v) => (String(v ?? "").trim() === "" ? null : /^\d{1,7}$/.test(String(v).trim()) ? Number(v) : NaN);
const textOrNull = (v, max) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s.length > max || /[<>]/.test(s) ? NaN : s;
};

export async function updateProgram(fd) {
  const a = await actor(fd);
  const slug = str(fd, "slug");
  const { data: prog } = await db({ ip: a.ip }).from("programs").select("*").eq("slug", slug).maybeSingle();
  if (!prog) back(str(fd, "next"), { err: ERR.not_found });
  if (!inScope(a, prog.slug)) back(str(fd, "next"), { err: ERR.forbidden });

  // Coordinators may edit rules / date / venue of their programs only. Everything else: super_admin.
  const patch = {
    rules: textOrNull(fd.get("rules"), 4000),
    event_date: textOrNull(fd.get("event_date"), 120),
    venue: textOrNull(fd.get("venue"), 160),
  };
  if (a.profile.role === "super_admin") {
    const team = str(fd, "is_team");
    const phone = str(fd, "coordinator_phone");
    Object.assign(patch, {
      fee_paise: rupeesToPaise(fd.get("fee")),
      fee_confirmed: fd.get("fee_confirmed") === "on",
      capacity: intOrNull(fd.get("capacity")),
      is_team: team === "team" ? true : team === "individual" ? false : null,
      min_team: intOrNull(fd.get("min_team")),
      max_team: intOrNull(fd.get("max_team")),
      prize_first: intOrNull(fd.get("prize_first")), // whole rupees
      prize_second: intOrNull(fd.get("prize_second")),
      coordinator_name: textOrNull(fd.get("coordinator_name"), 80),
      coordinator_phone: phone ? normPhone(phone) ?? NaN : null,
      registration_open: fd.get("registration_open") === "on",
    });
    if (patch.is_team === false) Object.assign(patch, { min_team: 1, max_team: 1 });
  }
  if (Object.values(patch).some((v) => Number.isNaN(v))) back(str(fd, "next"), { err: "A value is not valid (amounts in ₹, whole numbers, no < or >)." });

  // Changing a fee once people have registered needs an explicit confirmation (they keep their amount).
  if (patch.fee_paise !== undefined && patch.fee_paise !== prog.fee_paise) {
    const { count } = await db({ ip: a.ip }).from("registrations").select("id", { count: "exact", head: true }).eq("program_slug", prog.slug);
    if (count > 0 && str(fd, "confirm_fee") !== "yes") back(str(fd, "next"), { err: `${count} registration(s) exist. Tick "I understand" to change the fee (they keep the amount they registered with).` });
  }
  const { error } = await a.db("program.update").from("programs").update(patch).eq("slug", prog.slug);
  if (error) {
    back(str(fd, "next"), {
      err: error.message?.includes("open_needs_facts")
        ? "To open registration, set a confirmed fee and the team size (individual, or team min / max) first."
        : error.message?.includes("team_range") ? "Minimum team size cannot be more than the maximum." : ERR.server,
    });
  }
  back(str(fd, "next"), { ok: "Program saved." });
}

/* ------------------------------------------------------------ settings */
export async function updateSettings(fd) {
  const a = await actor(fd, { roles: ["super_admin"] });
  const v = z
    .object({
      registration_open: z.boolean(),
      upi_id: z.string().max(80).regex(/^([\w.-]+@[\w.-]+)?$/),
      upi_payee: z.string().max(80).regex(/^[^<>]*$/),
      contact_email: z.union([z.literal(""), z.email().max(254)]),
      contact_phone: z.string().max(20).regex(/^[+\d\s-]*$/),
      announcement: z.string().max(280).regex(/^[^<>]*$/),
    })
    .safeParse({
      registration_open: fd.get("registration_open") === "on",
      upi_id: str(fd, "upi_id"),
      upi_payee: str(fd, "upi_payee"),
      contact_email: str(fd, "contact_email").toLowerCase(),
      contact_phone: str(fd, "contact_phone"),
      announcement: str(fd, "announcement"),
    });
  if (!v.success) back("/admin/settings", { err: "A value is not valid (UPI ID like name@bank, no < or >)." });
  const row = Object.fromEntries(Object.entries(v.data).map(([k, x]) => [k, x === "" ? null : x]));
  const { error } = await a.db("settings.update").from("site_settings").update(row).eq("id", 1);
  back("/admin/settings", error ? { err: ERR.server } : { ok: "Settings saved." });
}

/* ------------------------------------------------------------ test data */
/** Super admin only: removes every is_test row (and nothing else). Audited row by row in the database. */
export async function deleteTestRegistrations(fd) {
  const a = await actor(fd, { roles: ["super_admin"] });
  if (str(fd, "confirm") !== "DELETE TEST") back("/admin", { err: 'Type DELETE TEST to confirm.' });
  const res = await rpc(a.db(), "admin_delete_test_registrations", {});
  back("/admin", res?.ok ? { ok: `${res.count} test registration(s) deleted. Real registrations were not touched.` } : { err: errText(res?.error) });
}

/* ------------------------------------------------------------ colleges */
export async function mergeColleges(fd) {
  const a = await actor(fd, { roles: ["super_admin"] });
  const from = fd.getAll("from").map(String).filter(Boolean).slice(0, 50);
  const to = str(fd, "to");
  if (!from.length || to.length < 2) back("/admin/colleges", { err: "Pick the spellings to merge and the correct name." });
  const res = await rpc(a.db(), "admin_merge_colleges", { p_from: from, p_to: to });
  back("/admin/colleges", res?.ok ? { ok: `Merged: ${res.count} registration(s) now say "${to}".` } : { err: errText(res?.error) });
}

/* ------------------------------------------------------------ admin users */
const scopeIds = (fd) => {
  const ids = fd.getAll("program_slugs").map(String).filter((x) => /^[a-z0-9-]{1,60}$/.test(x));
  return ids.length ? ids : null;
};

export async function createAdmin(fd) {
  const a = await actor(fd, { roles: ["super_admin"] });
  const v = z
    .object({
      email: z.email().max(254),
      full_name: z.string().min(2).max(80).regex(/^[^<>]*$/),
      role: z.enum(ROLES),
      password: z.string().min(12).max(128),
      program_slugs: z.array(z.string()).nullable(),
    })
    .safeParse({ email: str(fd, "email").toLowerCase(), full_name: str(fd, "full_name"), role: str(fd, "role"), password: String(fd.get("password") ?? ""), program_slugs: scopeIds(fd) });
  if (!v.success) back("/admin/users", { err: "Check the fields (temporary password: at least 12 characters)." });
  const admin = db({ ip: a.ip });
  const { data: created, error } = await admin.auth.admin.createUser({ email: v.data.email, password: v.data.password, email_confirm: true });
  if (error || !created?.user) back("/admin/users", { err: "Could not create the account (the email may already exist)." });
  const { error: pErr } = await a.db("admin.create").from("admins").insert({
    user_id: created.user.id,
    full_name: v.data.full_name,
    role: v.data.role,
    program_slugs: v.data.role === "super_admin" ? null : v.data.program_slugs,
  });
  back("/admin/users", pErr ? { err: ERR.server } : { ok: `Admin created. Share the temporary password privately; ask them to change it.` });
}

export async function updateAdminUser(fd) {
  const a = await actor(fd, { roles: ["super_admin"] });
  const v = z
    .object({ user_id: z.uuid(), role: z.enum(ROLES), is_active: z.boolean(), program_slugs: z.array(z.string()).nullable() })
    .safeParse({ user_id: str(fd, "user_id"), role: str(fd, "role"), is_active: fd.get("is_active") === "on", program_slugs: scopeIds(fd) });
  if (!v.success) back("/admin/users", { err: ERR.invalid });
  if (v.data.user_id === a.user.id && (!v.data.is_active || v.data.role !== "super_admin")) {
    back("/admin/users", { err: "You can't demote or deactivate yourself." });
  }
  const { error } = await a.db(v.data.is_active ? "admin.update" : "admin.deactivate").from("admins")
    .update({ role: v.data.role, is_active: v.data.is_active, program_slugs: v.data.role === "super_admin" ? null : v.data.program_slugs })
    .eq("user_id", v.data.user_id);
  back("/admin/users", error ? { err: ERR.server } : { ok: v.data.is_active ? "Admin updated." : "Admin deactivated (access ends on their next click)." });
}
