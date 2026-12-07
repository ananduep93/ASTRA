# ASTRA 2027 release checklist

Branch `release-prep` (from `design-a-emblem-intro`, which contains every design and backend branch).
Audit date: 2026-12-07. Everything under "Verified" was run on a production build (`npm run build` + `next start`)
unless it says otherwise. Proof (screenshots, Lighthouse reports) is in `test-shots/release/`.

## 1. Verified

### Security and secrets
- [x] No secret in the repo or git history. Only `.env.example` is tracked (placeholders only);
      `.env*` is git-ignored. The one history hit for `SUPABASE_SECRET_KEY=` is the placeholder `your-secret-key`.
- [x] No key VALUE in the build output: `.next/static`, prerendered HTML/RSC and all server chunks scanned for the
      real secret and publishable key values and for `sb_secret_` / JWT patterns: none. Server chunks contain
      only the variable NAME. Page HTML of `/`, `/programs`, `/programs/photography`, `/register`, `/status`: no `sb_` keys.
- [x] The browser never gets a Supabase key: no `NEXT_PUBLIC_` Supabase variable exists; `lib/server/*` imports `server-only`.
- [x] RLS ON for all 6 tables, 0 policies, no SELECT for `anon` / `authenticated` (catalog query on the live project).
- [x] Anonymous REST calls with the publishable key: all 6 tables -> 401 permission denied (read and insert);
      every function tried (`create_registration`, `lookup_registration`, `get_public_*`, `admin_*`, `rls_auto_enable`) -> 401;
      the `payment-proofs` bucket is invisible to anonymous users.
- [x] Admin without a session: `/admin`, `/admin/registrations`, `/payments`, `/users`, `/settings`, `/audit`, `/check-in`,
      `/admin/export` (CSV) -> 307 to `/admin/login`; same with forged cookies; a server-action POST without a session -> 307.
      Every admin action calls `actor()` (anonymous -> login, wrong role -> refused); settings, users and
      "delete test rows" need super admin.
- [x] `ASTRA_TEST_MODE` ignored in production: `npm run test:unit` 11/11 (incl. NODE_ENV=production, Vercel production and
      preview). The local production run WITH `ASTRA_TEST_MODE=true` in `.env.local` showed no "TEST MODE" ribbon and no
      "Simulate payment" buttons, and `/api/programs` reported everything closed.
- [x] Registration closed: buttons say "Opens soon"; `/register` says "Registration is not open yet" and only offers the
      status check; `POST /api/register` -> 400 `closed`. Since commit "fix(api): refuse registrations while
      REGISTRATION_OPEN is false" the API checks the code switch itself, before validation or any database call
      (even a malformed body gets `closed` in production), so opening programs in /admin alone cannot open it.
      Local TEST MODE still passes the check (dev only), same rule as the UI.
- [x] Validation: bad phone -> `invalid_phone`; `<script>` in the name -> `invalid_name`; extra `amount_paise` field ->
      `unknown_field`; unknown program -> `not_found`; honeypot filled -> `invalid`; non-JSON -> `invalid`;
      bad payment reference / UTR -> `invalid`.
- [x] Rate limit: `/api/register/status` for one phone -> 404 x10, then 429 from the 11th request.
- [x] The placeholder UPI QR is no longer served (`public/payments/upi-qr.png` removed; the payment step falls back to the
      UPI ID text).

### Release basics
- [x] Every public page: title, description, canonical, og:title/description/image/site_name/type/locale, twitter card + image,
      favicon, icon, apple-touch-icon, theme-color `#06100B`, `lang="en"`, viewport meta. Share image: 1200x630, emblem on #06100B.
- [x] Absolute URLs use the real domain: `lib/siteUrl.js` (NEXT_PUBLIC_SITE_URL, else Vercel's VERCEL_PROJECT_PRODUCTION_URL).
      Tested by building with `VERCEL_PROJECT_PRODUCTION_URL=astra-example.vercel.app`: canonicals, og:image, sitemap and
      robots all used `https://astra-example.vercel.app`. (Before: everything said `http://localhost:3000`.)
- [x] `/robots.txt` (disallows /admin, /api/, /status; points to the sitemap), `/sitemap.xml` (18 URLs: home, /programs,
      15 programs, /register), `/manifest.webmanifest`.
- [x] Styled 404 (`/anything` -> 404 status, site style, Home + All missions links work, noindex).
- [x] All internal links on /, /programs, /programs/e-sports, /register, /status -> 200.
- [x] No "squad" text visible on the home page.

### Performance and robustness
- [x] Clean install: `npm ci` + lint + typecheck + build all pass in a fresh clone (also without `.env.local`).
- [x] Lighthouse (mobile): Accessibility / Best Practices / SEO 100 on `/` and `/programs`.
- [x] Web vitals, mobile emulation (412x823, 4x CPU, slow 4G), median of 3:
      `/` FCP 1.24 s, LCP 1.79 s, CLS 0, TBT 1.83 s, 852 KB; `/programs` FCP 1.01 s, LCP 1.01 s, CLS 0, TBT 1.72 s, 838 KB.
- [x] three.js (964 KB raw / 257 KB gzip, the largest chunk) is loaded lazily: it is not in any page's initial HTML.
- [x] WebGL blocked, JavaScript off, reduced motion: the hero, the program list and the filters are readable; no errors.
- [x] 360 / 390 / 768 / 1280 px on /, /programs, /register, /status: no horizontal scroll, no overlapping text, no tap target
      under 44 px (first screen of each page).

## 2. Check by hand before / after going live

- [ ] **Real phone** (Android + an iPhone if possible): scroll the whole home page, open a mission, All 15 missions, Back,
      a filter chip, the menu, `/register`, the 404 (`/xyz`). Turn on "remove animations" and repeat once.
- [ ] **Vercel env vars** (Project -> Settings -> Environment Variables, Production AND Preview): see section 4.
      Make sure `ASTRA_TEST_MODE` and `ALLOW_TEST_PROGRAMS` are NOT there.
- [ ] **Domain**: add it in Vercel -> Domains; set `NEXT_PUBLIC_SITE_URL=https://<your-domain>` and redeploy so share
      links use it. Then open `https://<domain>/robots.txt` and `/sitemap.xml` and check the addresses.
- [ ] **Share preview**: paste the live URL into WhatsApp / Instagram DM and check the image and title.
- [ ] **Supabase Auth -> Leaked password protection**: the security advisor warns it is off. Turn it on if your plan allows.
- [ ] **First super admin password**: one super admin exists. Make sure its password is long, unique and not shared in chat;
      sign in once on the live site at `/admin/login`.
- [ ] **Test rows cleanup** (today: 0 registrations in total. The one test row the audit created, `AST27-54AFVT`,
      was deleted on 2026-12-07; the deletion is in the audit log). Before opening registration, check again:
      ```sql
      select count(*) filter (where is_test) as test_rows, count(*) as all_rows from public.registrations;
      ```
      Remove test rows with the admin dashboard button (super admin, type `DELETE TEST`, audited), or in the SQL editor:
      ```sql
      delete from public.registrations where is_test = true;
      ```
- [ ] **Program fees**: all 15 programs are marked `fee_confirmed = true` in the database, and the mission panel shows
      the live fee (e.g. Photography ₹100). Check every fee in `/admin/programs` is final.

## 3. Content you still need to fill (shown as TBA / hidden today)

| Where | What | Source |
|---|---|---|
| Mission panel, every program | Date, Venue, Rules: **TBA** | `/admin/programs` (database) |
| Footer "Mission details" | Date, Venue, Fee of the fest: **TBA** | `data/site.js` `facts` |
| Footer | "Sponsors: coming soon" | `data/site.js` `sponsors` |
| Footer + menu | Contact email / phone, Instagram, YouTube: **hidden** (empty) | `data/site.js` `contacts`, `socials` |
| Registration sheet | Coordinator name **TBA**, coordinator phone hidden | `/admin/programs` |
| Payment step | UPI ID **TBA**, no QR image | `/admin/settings` + upload `public/payments/upi-qr.png` |
| Page descriptions (SEO) | "Date: TBA. Venue: TBA. Fee: TBA." per program | `data/programs.js` (read-only, unchanged) |

When you fill contacts in `data/site.js`, write the link too: phone `href: "tel:+91XXXXXXXXXX"`, email
`href: "mailto:name@example.com"`, Instagram `href: "https://instagram.com/<handle>"` (socials open in a new tab).
Coordinator phones from `/admin/programs` become `tel:+91…` links automatically.

## 4. Environment variables (names only)

| Name | Needed in Vercel | Read in |
|---|---|---|
| `SUPABASE_URL` | yes | `lib/server/env.js`, `proxy.js`, `next.config.mjs` (CSP img-src) |
| `SUPABASE_PUBLISHABLE_KEY` | yes | `lib/server/env.js`, `proxy.js` (admin sessions, server only) |
| `SUPABASE_SECRET_KEY` | yes | `lib/server/env.js`, `lib/server/session.js` (data access, admin cookie signature) |
| `UPI_ID`, `UPI_PAYEE` | optional (fallback; `/admin/settings` wins) | `lib/server/env.js` |
| `NEXT_PUBLIC_SITE_URL` | recommended once the domain is final | `lib/siteUrl.js` |
| `ASTRA_TEST_MODE` | **never** (local `.env.local` only; ignored in production) | `lib/server/testMode.js` |
| `ALLOW_TEST_PROGRAMS` | **never** (only for `npm run test:live`) | `app/api/register/route.js` |
| `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_ENV`, `NODE_ENV` | set by Vercel automatically | `lib/siteUrl.js`, `lib/server/testMode.js` |

## 5. Rollback

1. **Fastest**: Vercel -> Deployments -> the last good deployment -> **Instant Rollback** (no rebuild).
2. **Code**: `git revert <commit>` on the release branch and push; Vercel redeploys.
3. **Registration emergency**: `/admin/settings` -> master switch OFF (takes effect at once, no deploy), or set
   `REGISTRATION_OPEN = false` in `data/site.js` and deploy.
4. **Leaked key**: rotate it (docs/BACKEND.md section 8), update Vercel, redeploy, check `/admin/audit`.
5. Database: no migrations were changed in this release; backups in Supabase -> Database -> Backups.

## 6. Later (not blockers)

- TBT ~1.8 s on a throttled mid phone: the 3D scene start-up. Content is visible first (LCP < 2 s), but the page is busy
  just after load. Possible later fix: start the scene after first input / idle.
- `/programs/<unknown>` shows the 404 page and `noindex`, but with status 200 (the page streams before the slug is checked).
- Console: `THREE.Clock` deprecation warning (library); `/register` and `/status` preload the emblem image without using it.
- Lighthouse advisory: the program row buttons' accessible names do not start with their visible text.
- Mission page descriptions say "Fee: TBA" while the panel shows the live fee.
- Indented second line on long active mission names (known from earlier).
