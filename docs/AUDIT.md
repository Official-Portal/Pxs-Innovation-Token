# PXS — Audit (current)

## Fixed in this pass
- Database schema and game functions were missing. Added as paste-ready SQL in `sql/` (run in order, see `sql/00_README.md`).
- The SQL trigger used a function outside the search path. Changed to a built-in function.
- Reward settings were duplicated in `server.js` and `supabase-api.js`. Moved to one file, `config.js`.
- Three unused images (about 3 MB) removed.
- An empty CSS rule removed.
- Community and Help & Support screens were missing. Community is a labelled mock; Help uses true facts only.
- The disabled Support item is replaced by a working Help & Support page.
- Earlier fixes still in place: side menu closes after navigation; bottom navigation respects the phone's safe area; the login and form accessibility items; the contrast of placeholder text.

## Open — backend (must close before launch)
| # | Severity | Item |
|---|---|---|
| 1 | High | SQL has not been run on a real database. Run on staging first. |
| 2 | Done in config | `TRUST_PROXY=1` and `NODE_ENV=production` now set in render.yaml. Confirm the client IP on Render. |
| 3 | Done (tested against a fake Supabase only) | Refresh token now stored in an HttpOnly, SameSite=Strict cookie on /api; `/api/refresh` rotates it; the app renews once on 401. NOT yet tested against a live Supabase project. |
| 4 | High | Password-reset and resend-verification emails have no per-address throttle in Supabase mode. |
| 5 | Done | Production refuses to start without Supabase credentials and APP_URL. SQLite is dev-only. |
| 6 | Medium | Referrals have no anti-abuse checks (one person can create several accounts). Add device or IP checks before paying out. |
| 7 | Medium | Registration reveals whether a username or email exists. |
| 8 | Medium | Session token is in localStorage, and the CSP allows inline scripts. Move scripts out, tighten the CSP. |
| 9 | Medium | Password reset does not revoke other sessions in Supabase mode. |
| 10 | Low | Static fallback could expose source files if `public/` is missing. |
| 11 | Low | HSTS is not sent in production (`HTTPS=1` not set). |

## Open — product and legal decisions
- Name: keep "PXS Coin" or use "PXS" with "Pre-launch rewards". Recommended: "PXS" plus the descriptor. A "Token" name needs legal and trademark review.
- Whitepaper: legal review before it is public (the document describes a token that does not yet exist).
- The emblem on the coin resembles the Great Seal of the United States. Trademark review recommended.
- Pax Silica name: confirm the right to use it.
- Icon set: the grid icons are raster images. Decide whether to redraw them as SVG.
- Font: Google Fonts are allowed in the policy for now. Self-hosting Inter is better once the font files are available.

## Open — frontend
- Loading and error states are not built.
- Desktop layout and install/offline behaviour are untested in a real browser.
- Mock screens (Community) must be replaced or removed before launch.
- Account-level flag: the flag is saved on the device until the backend stores profiles.

## Tests performed in this pass
- Backend unit tests: 25 of 25 pass (17 existing, 8 for session renewal).
- Backend unit tests: 17 of 17 pass.
- JavaScript syntax check on the app and the service worker; the manifest is valid JSON.
- New screens run in Node with new and active accounts: no unrendered values.
- SQL structure check (block and bracket balance). This is NOT a database test.
- Not performed: browser rendering, device testing, database execution, load or penetration testing.
