# Live support: setup and status

## What it is
- A free, rule-based helper (`support-bot.js`) over a fixed knowledge base. It is NOT generative AI and calls no paid service.
- Users can always tap TALK TO A HUMAN. The handover creates a ticket in `support_conversations`.
- Administrators use `/admin/support` (the page is served by the app).
- Updates appear in about 5 seconds (polling). Supabase Realtime tables are added in `06_support.sql`,
  but the browser does not subscribe to them yet.
- No email notifications. Administrators must watch the dashboard.

## First-time administrator setup
1. Sign up in the app with your own email and confirm the email.
2. In the Supabase SQL Editor, edit `07_support_bootstrap.sql` and replace `REPLACE_WITH_YOUR_EMAIL`, then run it.
   It creates one SUPER_ADMIN and does nothing if one already exists.
3. Sign in to the app, then open `/admin/support`.
4. A super admin can add others on that page with the "Grant role" form. Nobody can grant themselves a role.

## Security
- Admin actions are database functions that check the role themselves. The frontend never supplies a role.
- Internal notes are never returned to users (RLS).
- Users cannot read other users' conversations, and ordinary users get 403 on admin routes.
- Messages are limited to 1000 characters; the rate limit is 20 messages per minute per user.
- Text is inserted with `textContent` only, so user input is never executed as HTML.

## Test results (actual)
- Backend and bot unit tests: 48 of 48 pass (`npm test`).
- Database RLS tests as real users (inside rolled-back transactions): user isolation, admin reply, note hiding,
  forged-role rejection, input limits and anonymous denial all behaved as designed.
- NOT run: browser tests, live end-to-end chat through the running server, realtime delivery.
