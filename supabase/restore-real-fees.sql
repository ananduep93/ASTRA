-- RESTORE THE REAL FEES (run in the Supabase SQL Editor before ASTRA opens to students).
--
-- On 2026-12-17 every open program's fee was set to ₹1 (100 paise) to test Razorpay with test keys.
-- These are the real fees the database had just before that change. Run this file, then revert the
-- "₹1 test fees" commit in data/programs.js (git revert) so the website shows the real fees again.
-- The 4 programs whose fee is still TBA (best-social-worker, marketing-game, reverse-marketing,
-- shark-tank) were not changed.

update public.programs as p set fee_paise = v.fee_paise
from (values
  ('best-manager',         10000),
  ('business-quiz',        10000),
  ('coding-competition',   10000),
  ('corporate-walk',       70000),
  ('e-sports',             20000),
  ('face-painting',        10000),
  ('fashion-show-group',   60000),
  ('fashion-show-single',  10000),
  ('logo-design',          10000),
  ('mini-militia',         20000),
  ('photography',          10000),
  ('reel-making',          20000),
  ('rj-hunt',              10000),
  ('scavenger-hunt',       60000),
  ('theme-dance',          60000)
) as v(slug, fee_paise)
where p.slug = v.slug;

-- Check: should list the fees above.
select slug, fee_paise / 100 as fee_rupees from public.programs order by slug;
