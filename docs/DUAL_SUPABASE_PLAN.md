# PXS dual-Supabase architecture: plan (for approval, not yet built)

## 1. What exists today (inspected, read-only)
- One Supabase project: `Pax Silica` (`hfxpoeevktkbymnfovvk`), region ap-southeast-2. Organisation `PXS_Token`.
- Tables in `public`: profiles, wallets, mining_sessions, daily_reward_claims, referrals,
  wallet_transactions, reward_config, support_conversations, support_messages,
  support_admin_roles, support_audit_logs. All RLS-enabled.
- Row counts: auth.users 0, every public table 0. No user data exists, so no data migration is required.
- No second project exists. A new project quotes at 0 USD per month. Not created yet (needs your approval).

## 2. Architecture

```
                 +---------------------------+
  Browser  ----> |  PXS web app (Node server) |  holds SUPABASE_A_SECRET_KEY and SUPABASE_B_SECRET_KEY
  (no secrets)   |  verifies every token      |
                 +-------------+-------------+
                               |
           +-------------------+-------------------+
           |                                       |
  Project A: IDENTITY                     Project B: REWARDS
  auth.users (canonical user id)          player_accounts (id = A user id)
  profiles, account status                mining_sessions, daily_reward_claims
  MFA / sessions                          faucet_claims, referral_rewards
  support tickets, admin roles            reward_ledger (append-only)
  audit: account + support                reward_audit_logs, abuse_events
```

### Identity mapping (no duplicate registration)
- Project A is the only place a person registers or logs in.
- The Project A user id (`auth.users.id`, a UUID) is the one identifier used everywhere.
- Project B stores that UUID as `player_id`. There is no cross-database foreign key.
- Project B creates `player_accounts` lazily, on the first authenticated request, with
  `insert ... on conflict (player_id) do nothing`. Re-running is safe.
- The browser never sends a user id that the server trusts. The server takes the id from the verified token.

### Token verification (server side)
1. Browser sends `Authorization: Bearer <A access token>`.
2. Server calls Project A `GET /auth/v1/user` with the A publishable key. This validates the token.
3. The verified `id` is the only identity used for Project B calls.
4. Project B calls use `SUPABASE_B_SECRET_KEY` from the server, with `player_id = verified id`.
5. Project B RPCs take the player id from the server argument and must be callable only by the server key.

### Reward correctness (rewards never span two databases)
- All reward writes (mining, faucet, daily, referral) happen in Project B only, inside one transaction.
- Project A holds no balances, so no distributed transaction is needed.
- Duplicate claim protection: each claim carries an idempotency key, e.g. `daily:<player>:<YYYY-MM-DD>`
  or `mine:<player>:<session>`. A unique index on the key makes a repeat call a no-op that returns the original result.
- Each claim is serialised per player with an advisory lock inside the transaction.
- Reward amounts are computed inside Project B from `reward_config`. The browser's amount is ignored.

### Outage handling
- Project A down: login, registration and token refresh fail with a clear message. Users with a
  valid access token keep using the app until it expires. Nothing is written to Project B without a verified token.
- Project B down: reward actions return "Rewards are temporarily unavailable. Nothing was credited. Try again shortly."
  No balance is cached or queued on the client. Retries reuse the same idempotency key.
- Both fail closed. There is no fallback path that skips verification or credits rewards without a record.

### Security controls
- Rate limits: per IP and per account for login, claims and support messages (in-memory per instance now;
  move to a shared store before scaling beyond one instance).
- Anti-abuse: `abuse_events` records repeated claim attempts and referral velocity. Device or IP
  checks are not yet implemented and must be added before referrals pay out.
- Audit: every reward credit and every administrator action writes an audit row in Project B or A respectively.
- RLS: Project B tables are readable only by the owning player (through their A token claim mapping) and
  writable only by the service role, which is server-only.
- MFA: Supabase Auth supports TOTP MFA; enrolment and enforcement for admins must be added to the flow.
  Passkeys: not verified as supported by the current Supabase Auth release; do not promise them until checked.

## 3. Configuration
```
SUPABASE_A_URL=
SUPABASE_A_PUBLISHABLE_KEY=
SUPABASE_A_SECRET_KEY=          # server only
SUPABASE_B_URL=
SUPABASE_B_PUBLISHABLE_KEY=
SUPABASE_B_SECRET_KEY=          # server only
```
Production refuses to start if any value is missing.

## 4. Migration plan (requires approval before any change)
1. Decide which existing project becomes A. Recommended: the current project `hfxpoeevktkbymnfovvk` becomes A (identity, support, roles).
2. Create Project B (quoted 0 USD per month, region to be confirmed: ap-southeast-2 recommended to match A).
3. Move the reward tables (wallets, mining_sessions, daily_reward_claims, referrals, wallet_transactions)
   to Project B. Keep profiles, support tables and roles in A. Because all counts are 0, this is a
   schema move, not a data move. Re-verify the counts immediately before any move.
4. Re-point the server to two clients. Keep the current single-project mode working until the switch is tested.
5. Run the full test set on staging before production.

## 5. Testing plan (honest status)
| Area | Method | Status |
|---|---|---|
| Account auth through A | Unit tests with fake fetch | Planned |
| Cross-project authorisation | Tests that a token for user X cannot read user Y in B | Planned |
| Reward claims and duplicates | DB tests inside rolled-back transactions | Planned |
| Concurrent mining claims | Parallel calls against staging B | Planned |
| RLS policies | Impersonated-role tests (as done for support) | Planned |
| Database outage | Fault injection on a staging copy | Planned |
| Load | k6 against staging B | NOT RUN. No capacity claim is made. |

No load test has been run. Any capacity figure must come from a measured run on staging, reported with its
hardware, duration and error rate.

## 6. Decisions needed
1. Approve creating Project B in organisation PXS_Token (0 USD per month quote), and confirm its region.
2. Approve the split: A = identity, support, roles; B = rewards, mining, referrals, ledger.
3. Confirm passkeys are required. If yes, verify Supabase support first.
4. Confirm the launch date discrepancy (27 March in config, 17 March in your brief) before schema dates are fixed.
