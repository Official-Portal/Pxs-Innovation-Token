# Supabase status — handover claims and current verification gaps

This file records the dual-project layout described by the project handover. It is not a live status check. The uploaded source ZIP does not itself prove the present state of either hosted database.

## Project roles

- Project A: Identity — Auth, profiles, email verification, support and administrator roles.
- Project B: Rewards — player accounts, mining, daily claims, referrals, reward ledger, audit and abuse records.

See `DUAL_SUPABASE_MIGRATION.md` for the reported project references and `README.md` for the current SQL instructions.

## Removed preview

The obsolete single-file preview was removed because it no longer matches the current app. Use `public/index.html` for the current frontend.

## What the handover documentation reports

- Project A's legacy reward tables/functions were removed after recorded zero-row checks.
- Project B has the rewards schema, functions and server-only access controls.
- Project B's wallet-summary function was reportedly added and applied.

These claims must be rechecked against live Supabase before production changes. In the current ZIP, the wallet-summary function migration was missing even though the documentation referenced it. `sql/rewards/04_wallet_summary.sql` has now been added to this reviewed copy.

## Required live checks

1. Confirm the exact project refs and organization.
2. Inspect actual tables, functions, indexes, triggers, RLS and grants in both projects.
3. Confirm Project A has no remaining live reward objects that could conflict with Project B.
4. Apply / verify Project B migrations `01` through `04` on staging.
5. Verify Project B secret-key calls use the `apikey` header only.
6. Run actual signup, verification, login, refresh, mining, claim, daily reward, referral and support flows through the deployed backend.
7. Review the Supabase Security Advisor findings and resolve or document each one.
8. Verify email delivery using configured production SMTP.

Do not read, print or copy secret key values as part of routine verification. Check only that the server has the required environment variables and can authenticate to each intended project.
