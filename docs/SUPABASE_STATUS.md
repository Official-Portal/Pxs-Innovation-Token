# Supabase status (project hfxpoeevktkbymnfovvk, "Pax Silica", ap-southeast-2)

## What was done
- Confirmed the project was empty (no tables, no migrations) before any change.
- Applied, in order: `pxs_01_tables`, `pxs_02_functions`, `pxs_03_triggers`, `pxs_04_security`
  (same SQL as `sql/01`–`04`).
- Ran the read-only checks (`sql/05`) and the results below.

## Verified in the database
| Check | Result |
|---|---|
| Tables in `public` | 7 of 7 |
| Game and helper functions | 6 of 6 |
| Sign-up trigger on `auth.users` | present |
| Row-level security on all 7 tables | on |
| `reward_config` | 2 PXS/h, 24 h cap, 10 daily, 25 referral, 2 min, launch 2027-03-27 |
| Anonymous users may run `start_mining` | no |
| Signed-in users may run `start_mining` | yes |
| Anonymous users may read `profiles` | no |

## Behaviour tested inside a rolled-back transaction (no data kept)
- A new auth user gets a profile and a wallet automatically.
- Starting mining works; a second start is refused ("Mining is already running").
- Claiming straight after starting pays 0, as designed.
- First daily claim pays 10 PXS; a second claim is refused ("Next bonus in 24 hours").
- Balance is 10 and the ledger has one row.
- Afterwards the database held no test rows.

## Row-level security tested as real users (rolled back, no data kept)
- User A sees only their own profile; cannot see B's profile or wallet.
- User A cannot change B's balance (permission denied).
- User A cannot insert a ledger row to grant themselves PXS.
- Anonymous users cannot run `start_mining` or read wallets.
- B's balance was unchanged.

## Code change made after the RLS test
- Dashboard reads (profile, wallet, active session, last daily claim, referral count) now use the
  signed-in user's own token, so row-level security enforces "own rows only". Previously they used the
  service key, filtered only in application code. Callers updated; 25 of 25 backend tests pass.

## Live smoke test (run it yourself)
- `npm run smoke:supabase` (uses your `.env`) starts the server and checks: login, cookie flags, dashboard
  data, start/claim mining, daily reward, refresh, logout, and refusal without a session.
- Needs a CONFIRMED test account: set `SMOKE_USERNAME` and `SMOKE_PASSWORD` in `.env`.
- It writes real mining and daily rows to that account. Run it on staging only.
- I could not run it here: this environment cannot reach Supabase. Offline, it fails at login
  and reports so.

## Security advisor
- 3 warnings: `claim_mining`, `claim_daily_reward`, `start_mining` can be executed by signed-in users.
- Decision: accepted. These are the only entry points that change balances. Each checks `auth.uid()`.
  Revoking them would break the app. Re-review if the functions change.

## NOT verified
- The live sign-up, login, refresh, and reset flows (GoTrue). Run `npm run smoke:supabase` to check login, mining, daily, refresh, logout.
- The app calling this database through the API (needs network from the app host).
- Email delivery (SMTP not configured).
- Referral payout end to end (needs a verified e-mail and mining activity).
- Mobile and desktop browser behaviour.

## Action needed from you
- Rotate the secret key. It was shared in this conversation through the uploaded `_env` file.
  Then update it in Render and in your local `.env`.
- Confirm the launch date (config says 27 March 2027; you asked for 17 March 2027).
