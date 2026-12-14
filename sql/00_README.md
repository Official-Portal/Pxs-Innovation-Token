# PXS Coin — database (Supabase / PostgreSQL)

Paste the files into the Supabase **SQL Editor** in this order. Each file is safe to re-run.

1. `01_tables.sql`    tables, indexes, reward settings
2. `02_functions.sql` mining, daily reward and referral logic (called by the backend)
3. `03_triggers.sql`  creates a profile and wallet when a user signs up
4. `04_security.sql`  row-level security and grants (run this before going live)
5. `05_checks.sql`    read-only checks to confirm everything is in place

Notes
- Use a **staging** Supabase project first. These files have been written against the backend's
  calls (`supabase-api.js`) but have NOT yet been executed on a live database.
- Reward numbers live in `reward_config` (one row). They must match `config.js` in the project.
  Change them in the table, not in code, once the backend is connected.
- Client apps never write to these tables directly. All writes go through the functions in
  `02_functions.sql` (or the backend's service key).
- Balances are stored as PXS *reward balances*. They are not a cryptocurrency token.
