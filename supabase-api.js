// Supabase-backed API mode (Project A: identity). Enabled when SUPABASE_A_URL,
// SUPABASE_A_PUBLISHABLE_KEY and SUPABASE_A_SECRET_KEY are set.
// The secret key is used only by this server and is never sent to the browser.
const { isLimited, recordFail, clearFails, loginKey } = require('./limiter');
const CONFIG = require('./config');
const BOT = require('./support-bot');

// Profile flags a user may choose. '' means "initial only". Must match the frontend FLAG_CODES.
const FLAG_CODES = ['', 'PH', 'US', 'JP', 'ID', 'DE', 'FR', 'IT', 'IE', 'NG', 'AE'];

const json = async (url, options = {}) => {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.msg || data.message || data.error_description || data.error || 'Supabase request failed');
    error.status = response.status;
    error.code = data.error_code;
    throw error;
  }
  return data;
};

// An error whose message is written for the browser and may be shown as-is
const exposed = (status, message) => Object.assign(new Error(message), { status, expose: true });

const createSupabaseApi = ({ url, publishableKey, secretKey, appUrl, rewards }) => {
  const base = url.replace(/\/$/, '');
  // Refresh token lives only in an HttpOnly cookie. The browser never exposes it to page scripts.
  const COOKIE = 'pxs_rt';
  const secureAttr = String(appUrl || '').startsWith('https://') ? '; Secure' : '';
  const cookieFor = rt => `${COOKIE}=${encodeURIComponent(rt)}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=2592000${secureAttr}`;
  const clearCookie = `${COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secureAttr}`;
  const readCookie = req => {
    const m = String(req.headers?.cookie || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
    try { return m ? decodeURIComponent(m[1]) : ''; } catch { return ''; }
  };
  const cookieHeaders = s => ({ 'Set-Cookie': s && s.refresh_token ? cookieFor(s.refresh_token) : clearCookie });
  // Supabase publishable keys identify the app; a real user access token is the Bearer credential.
  const authHeaders = (key, token) => ({
    apikey: key,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    'Content-Type': 'application/json'
  });
  // Modern sb_secret_* keys are not JWTs. Send them only as apikey, never as Authorization: Bearer.
  const serverKeyHeaders = key => ({ apikey: key, 'Content-Type': 'application/json' });
  const adminHeaders = () => serverKeyHeaders(secretKey);
  const rest = async (table, query = '') => json(`${base}/rest/v1/${table}${query}`, { headers: adminHeaders() });
  const adminPatch = async (table, query, body) => json(`${base}/rest/v1/${table}${query}`, {
    method: 'PATCH', headers: { ...adminHeaders(), Prefer: 'return=representation' }, body: JSON.stringify(body)
  });
  const adminPost = async (table, body) => json(`${base}/rest/v1/${table}`, {
    method: 'POST', headers: { ...adminHeaders(), Prefer: 'return=representation' }, body: JSON.stringify(body)
  });
  // One reset or verification email per address per minute. In-memory: each server instance keeps its own count.
  const mailLast = new Map();
  const mailThrottled = (key, ms = 60 * 1000) => {
    const now = Date.now();
    if (mailLast.size > 10000) mailLast.clear();
    if (now - (mailLast.get(key) || 0) < ms) return true;
    mailLast.set(key, now);
    return false;
  };
  // Best-effort audit trail for sensitive account actions. Recording never blocks the user action.
  const logEvent = (userId, event, detail = {}) =>
    adminPost('account_security_events', { user_id: userId, event, detail })
      .catch(e => console.error('[security-event] not recorded:', e.message));
  const userAuth = async token => {
    if (!token) return null;
    try { return await json(`${base}/auth/v1/user`, { headers: authHeaders(publishableKey, token) }); }
    catch { return null; }
  };
  const callRpc = (name, token, payload = {}) => json(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: authHeaders(publishableKey, token),
    body: JSON.stringify(payload)
  });
  // Project B (rewards). Reached only with its secret key, from the server. Never from the browser.
  const rewardsOn = !!(rewards && rewards.url && rewards.secretKey);
  const rewardsRead = (table, query) => {
    if (!rewardsOn) throw exposed(503, 'Rewards are not available right now. Nothing was changed. Try again shortly.');
    return json(`${rewards.url.replace(/\/$/, '')}/rest/v1/${table}${query}`, { headers: serverKeyHeaders(rewards.secretKey) }).catch(e => { throw rewardsError(e); });
  };
  const rewardsCall = (name, payload) => {
    if (!rewardsOn) throw exposed(503, 'Rewards are not available right now. Nothing was changed. Try again shortly.');
    return json(`${rewards.url.replace(/\/$/, '')}/rest/v1/rpc/${name}`, { method: 'POST', headers: serverKeyHeaders(rewards.secretKey), body: JSON.stringify(payload) })
      .catch(e => { throw rewardsError(e); });
  };
  // A refusal written by the database (e.g. "Next bonus in 5 hours") is shown as-is. Outages are not.
  function rewardsError(e) {
    if (e.status && e.status < 500) return e;
    return exposed(503, 'Rewards are temporarily unavailable. Nothing was credited. Try again shortly.');
  }
  const userRest = (table, query, token) => json(`${base}/rest/v1/${table}${query}`, { headers: authHeaders(publishableKey, token) });
  const profileFor = async (id, token) => (await userRest('profiles', `?id=eq.${encodeURIComponent(id)}&select=*`, token))[0] || null;
  const userView = async (authUser, token) => {
    const p = await profileFor(authUser.id, token);
    if (!p) throw exposed(503, 'Your PXS profile is still being created. Please try again.');
    const flagRows = await userRest('user_settings', `?user_id=eq.${encodeURIComponent(authUser.id)}&select=flag_code&limit=1`, token).catch(() => []);
    const id = authUser.id;
    let r = null;
    try {
      await rewardsCall('rewards_ensure_player', { p_player_id: id, p_username: p.username });
      const [wallet, active, daily, referrals] = await Promise.all([
        rewardsRead('wallets', `?player_id=eq.${id}&select=available_balance,pending_balance`),
        rewardsRead('mining_sessions', `?player_id=eq.${id}&status=eq.active&select=started_at,ends_at&order=started_at.desc&limit=1`),
        rewardsRead('daily_reward_claims', `?player_id=eq.${id}&select=claimed_at&order=claimed_at.desc&limit=1`),
        rewardsRead('referral_rewards', `?referrer_id=eq.${id}&select=id`)
      ]);
      r = { wallet: wallet[0] || {}, active, daily, referrals };
    } catch { r = null; }   // dashboard still loads; the app shows that rewards are unavailable
    const w = r?.wallet || {};
    return {
      flagCode: flagRows[0]?.flag_code || '',
      username: p.username || authUser.user_metadata?.username || authUser.email?.split('@')[0] || 'member',
      email: authUser.email || '',
      rewardsAvailable: !!r,
      balance: Number(w.available_balance || 0),
      pendingBalance: Number(w.pending_balance || 0),
      miningSince: r?.active?.[0] ? Date.parse(r.active[0].started_at) : null,
      miningEndsAt: r?.active?.[0] ? Date.parse(r.active[0].ends_at) : null,
      lastDaily: r?.daily?.[0] ? Date.parse(r.daily[0].claimed_at) : 0,
      referrals: r ? r.referrals.length : 0,
      referralCode: p.referral_code,
      emailVerified: !!authUser.email_confirmed_at
    };
  };
  // Checks the password. Returns the Supabase session, or null for an unknown account or a wrong password.
  // Other failures throw, so the caller reports them as server errors.
  const signIn = async (name, password) => {
    const profiles = await rest('profiles', `?username=eq.${encodeURIComponent(name)}&select=id&limit=1`);
    if (!profiles.length) {
      // Spend about the same time as a real password check, so response timing does not reveal which usernames exist.
      await json(`${base}/auth/v1/token?grant_type=password`, {
        method: 'POST', headers: authHeaders(publishableKey),
        body: JSON.stringify({ email: `nobody-${crypto.randomUUID()}@pxs.invalid`, password })
      }).catch(() => {});
      return null;
    }
    let authUser;
    try {
      authUser = await json(`${base}/auth/v1/admin/users/${profiles[0].id}`, { headers: authHeaders(secretKey) });
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
    try {
      return await json(`${base}/auth/v1/token?grant_type=password`, {
        method: 'POST', headers: authHeaders(publishableKey), body: JSON.stringify({ email: authUser.email, password })
      });
    } catch (e) {
      if (e.code === 'email_not_confirmed') throw exposed(403, 'Please confirm your email first. Check your inbox for the link.');
      if (e.status === 429) throw exposed(429, 'Too many attempts. Try again in 15 minutes.');
      if (e.status >= 400 && e.status < 500) return null;
      throw e;
    }
  };
  const response = async (res, status, data, extra = {}) => {
    res.writeHead(status, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', ...extra
    });
    res.end(JSON.stringify(data));
  };

  // ---------- live support ----------
  // Authorisation lives in PostgreSQL (row-level security and role-checked functions).
  // These handlers only pass the caller's own token through, so a forged role here cannot help.
  const SUPPORT_LIMIT = { max: 20, windowMs: 60 * 1000 };
  const supportHits = new Map();
  const supportLimited = userId => {
    const now = Date.now();
    const recent = (supportHits.get(userId) || []).filter(ts => now - ts < SUPPORT_LIMIT.windowMs);
    if (recent.length >= SUPPORT_LIMIT.max) { supportHits.set(userId, recent); return true; }
    recent.push(now);
    supportHits.set(userId, recent);
    return false;
  };
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const STATUSES = ['bot', 'waiting', 'assigned', 'resolved'];
  const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

  const supportState = async (userId, token) => {
    const rows = await userRest('support_conversations', `?user_id=eq.${userId}&select=id,status,priority,user_unread,created_at,updated_at&order=created_at.desc&limit=1`, token);
    const conversation = rows[0] || null;
    const messages = conversation
      ? await userRest('support_messages', `?conversation_id=eq.${conversation.id}&select=id,sender,kind,body,created_at&order=created_at.asc&limit=200`, token)
      : [];
    return { conversation, messages, categories: BOT.CATEGORIES, humanLabel: BOT.CONTACT_LINE };
  };

  const postSupportMessage = async (userId, token, text) => {
    if (supportLimited(userId)) throw exposed(429, 'You are sending messages too quickly. Please wait a minute and try again.');
    const raw = String(text ?? '');
    if (raw.length > 1000) throw exposed(400, 'Message is too long (1000 characters maximum)');
    const result = BOT.answer(raw);

    // Two unknown answers in a row: stop repeating and offer a human instead.
    let streak = false;
    if (result.kind === 'unknown') {
      const before = await supportState(userId, token);
      const lastBot = before.messages.filter(m => m.sender === 'bot').slice(-2);
      streak = lastBot.length === 2 && lastBot.every(m => m.kind === 'unknown');
    }

    const sent = await callRpc('support_send_user_message', token, { p_body: raw });
    const convId = sent.conversation_id;

    if (result.kind === 'human') {
      await callRpc('support_request_human', token, { p_conversation: convId });
      return supportState(userId, token);
    }
    // Once a human has the conversation, the automated helper stays quiet.
    if (sent.status !== 'bot') return supportState(userId, token);

    if (result.kind === 'answer' || result.kind === 'greeting' || result.kind === 'thanks') {
      await adminPost('support_messages', { conversation_id: convId, sender: 'bot', kind: result.kind === 'answer' ? 'answer' : 'text', body: result.text });
    } else if (result.kind === 'unknown') {
      await adminPost('support_messages', streak
        ? { conversation_id: convId, sender: 'bot', kind: 'handover', body: BOT.HANDOVER_OFFER_TEXT }
        : { conversation_id: convId, sender: 'bot', kind: 'unknown', body: BOT.UNKNOWN_TEXT });
    }
    return supportState(userId, token);
  };

  const requestHuman = async (userId, token) => {
    const open = await userRest('support_conversations', `?user_id=eq.${userId}&status=neq.resolved&select=id&limit=1`, token);
    let convId = open[0]?.id;
    if (!convId) {
      const sent = await callRpc('support_send_user_message', token, { p_body: 'I would like to talk to a human administrator.' });
      convId = sent.conversation_id;
    }
    await callRpc('support_request_human', token, { p_conversation: convId });
    return supportState(userId, token);
  };

  const adminRoleOf = async token => {
    const rows = await userRest('support_admin_roles', '?select=role&limit=1', token);
    return rows[0]?.role || null;
  };

  const adminRoutes = async (req, res, url, body, token, uid) => {
    const role = await adminRoleOf(token);
    if (!role) throw exposed(403, 'Administrator access required');
    const path = url.pathname;
    const method = req.method;

    if (method === 'GET' && path === '/api/admin/support/conversations') {
      const status = url.searchParams.get('status');
      const priority = url.searchParams.get('priority');
      let q = '?select=id,user_id,status,priority,assigned_to,user_unread,admin_unread,created_at,updated_at,profiles(username,referral_code)&order=updated_at.desc&limit=200';
      if (status && STATUSES.includes(status)) q += `&status=eq.${status}`;
      if (priority && PRIORITIES.includes(priority)) q += `&priority=eq.${priority}`;
      return response(res, 200, { role, conversations: await userRest('support_conversations', q, token) });
    }

    if (method === 'POST' && path === '/api/admin/support/grant') {
      const email = String(body.email ?? '').slice(0, 254);
      return response(res, 200, await callRpc('support_admin_grant', token, { p_email: email, p_role: String(body.role ?? '') }));
    }
    if (method === 'POST' && path === '/api/admin/support/revoke') {
      const email = String(body.email ?? '').slice(0, 254);
      return response(res, 200, await callRpc('support_admin_revoke', token, { p_email: email }));
    }

    const m = path.match(/^\/api\/admin\/support\/conversations\/([0-9a-f-]{36})(?:\/(reply|note|assign|priority|status|read))?$/i);
    if (!m || !UUID.test(m[1])) return response(res, 404, { error: 'Not found' });
    const convId = m[1];
    const action = m[2];

    if (method === 'GET' && !action) {
      const [conversation] = await userRest('support_conversations', `?id=eq.${convId}&select=*,profiles(username,referral_code,created_at)`, token);
      if (!conversation) throw exposed(404, 'Conversation not found');
      const messages = await userRest('support_messages', `?conversation_id=eq.${convId}&select=id,sender,kind,author_id,body,created_at&order=created_at.asc&limit=500`, token);
      return response(res, 200, { role, conversation, messages });
    }
    if (method !== 'POST' || !action) return response(res, 404, { error: 'Not found' });

    if (action === 'reply' || action === 'note') {
      const text = String(body.text ?? '');
      if (text.length > 2000) throw exposed(400, 'Reply must be 2000 characters or fewer');
      const fn = action === 'reply' ? 'support_admin_reply' : 'support_admin_note';
      return response(res, 200, await callRpc(fn, token, { p_conversation: convId, p_body: text }));
    }
    if (action === 'assign') {
      return response(res, 200, await callRpc('support_admin_assign', token, { p_conversation: convId, p_agent: body.agent || uid }));
    }
    if (action === 'priority') {
      return response(res, 200, await callRpc('support_admin_set_priority', token, { p_conversation: convId, p_priority: String(body.priority ?? '') }));
    }
    if (action === 'status') {
      return response(res, 200, await callRpc('support_admin_set_status', token, { p_conversation: convId, p_status: String(body.status ?? '') }));
    }
    if (action === 'read') {
      await callRpc('support_admin_mark_read', token, { p_conversation: convId });
      return response(res, 200, { ok: true });
    }
    return response(res, 404, { error: 'Not found' });
  };

  const supportRoutes = async (req, res, url, body, token, authUser) => {
    const path = url.pathname;
    const method = req.method;
    const uid = authUser.id;
    if (method === 'GET' && path === '/api/support/state') return response(res, 200, await supportState(uid, token));
    if (method === 'POST' && path === '/api/support/message') return response(res, 200, await postSupportMessage(uid, token, body.text));
    if (method === 'POST' && path === '/api/support/human') return response(res, 200, await requestHuman(uid, token));
    if (method === 'POST' && path === '/api/support/read') {
      const st = await supportState(uid, token);
      if (st.conversation) await callRpc('support_mark_read_user', token, { p_conversation: st.conversation.id });
      return response(res, 200, { ok: true });
    }
    if (method === 'GET' && path === '/api/admin/support/me') {
      const role = await adminRoleOf(token);
      if (!role) throw exposed(403, 'Administrator access required');
      return response(res, 200, { role });
    }
    if (path.startsWith('/api/admin/support/')) return adminRoutes(req, res, url, body, token, uid);
    return response(res, 404, { error: 'Not found' });
  };

  return async (req, res, url, body, token) => {
    const route = `${req.method} ${url.pathname}`;
    try {
      if (route === 'POST /api/register') {
        const username = String(body.username || '').trim().toLowerCase();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (!/^[a-z0-9_]{3,20}$/.test(username)) return response(res, 400, { error: 'Username: 3-20 letters, numbers or _' });
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response(res, 400, { error: 'Enter a valid email' });
        if (password.length < 8 || password.length > 128) return response(res, 400, { error: 'Password needs 8-128 characters' });
        const existing = await rest('profiles', `?username=eq.${encodeURIComponent(username)}&select=id&limit=1`);
        if (existing.length) return response(res, 409, { error: 'Username already taken' });
        const signup = await json(`${base}/auth/v1/signup?redirect_to=${encodeURIComponent(appUrl + '/')}`, {
          method: 'POST', headers: authHeaders(publishableKey),
          body: JSON.stringify({ email, password, data: { username } })
        });
        if (signup.user?.id) {
          try { await rewardsCall('rewards_ensure_player', { p_player_id: signup.user.id, p_username: username }); }
          catch (e) { console.error('[rewards] ensure player deferred:', e.message); }
        }
        if (signup.user?.id && body.referral) {
          const ref = (await rest('profiles', `?referral_code=eq.${encodeURIComponent(String(body.referral).trim())}&select=id&limit=1`))[0];
          if (ref && ref.id !== signup.user.id) {
            await adminPatch('profiles', `?id=eq.${signup.user.id}`, { referred_by: ref.id });
            try { await rewardsCall('rewards_register_referral', { p_referrer: ref.id, p_referred: signup.user.id }); }
            catch (e) { console.error('[rewards] referral registration deferred:', e.message); }
          }
        }
        if (!signup.session?.access_token) return response(res, 201, { pendingVerification: true, message: 'Check your email to confirm your account, then log in.' });
        const u = await userView(signup.user, signup.session.access_token);
        return response(res, 201, { token: signup.session.access_token, user: u, config: CONFIG }, cookieHeaders(signup.session));
      }
      if (route === 'POST /api/login') {
        const name = String(body.username || '').trim().toLowerCase();
        const key = loginKey(req, name);
        if (isLimited(key)) return response(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
        const session = await signIn(name, String(body.password || ''));
        if (!session) {
          recordFail(key);
          return response(res, 401, { error: 'Wrong username or password' });
        }
        clearFails(key);
        logEvent(session.user.id, 'login');
        return response(res, 200, { token: session.access_token, user: await userView(session.user, session.access_token), config: CONFIG }, cookieHeaders(session));
      }
      if (route === 'POST /api/forgot') {
        const email = String(body.email || '').trim().toLowerCase();
        if (email && !mailThrottled('forgot:' + email)) await json(`${base}/auth/v1/recover`, { method: 'POST', headers: authHeaders(publishableKey), body: JSON.stringify({ email, redirect_to: appUrl + '/' }) });
        return response(res, 200, { ok: true });
      }
      if (route === 'POST /api/logout') {
        if (token) { try { await json(`${base}/auth/v1/logout`, { method: 'POST', headers: authHeaders(publishableKey, token) }); } catch {} }
        return response(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
      }
      // The link-based verify endpoint is retired in Supabase mode: Supabase confirms email itself.
      if (route === 'POST /api/verify') {
        return response(res, 410, { error: 'This confirmation link is no longer valid. Log in, or request a new email from the login screen.' });
      }
      // Renew the session from the HttpOnly cookie. Supabase rotates the refresh token on every use.
      if (route === 'POST /api/refresh') {
        const rt = readCookie(req);
        if (!rt) return response(res, 401, { error: 'Session expired. Please log in again.' }, { 'Set-Cookie': clearCookie });
        let session = null;
        try {
          session = await json(`${base}/auth/v1/token?grant_type=refresh_token`, {
            method: 'POST', headers: authHeaders(publishableKey), body: JSON.stringify({ refresh_token: rt })
          });
        } catch { session = null; }
        if (!session?.access_token || !session.user) {
          return response(res, 401, { error: 'Session expired. Please log in again.' }, { 'Set-Cookie': clearCookie });
        }
        return response(res, 200, { token: session.access_token, user: await userView(session.user, session.access_token), config: CONFIG }, cookieHeaders(session));
      }
      const authUser = await userAuth(token);
      if (!authUser) return response(res, 401, { error: 'Please log in' });
      if (route === 'GET /api/me') return response(res, 200, { user: await userView(authUser, token), config: CONFIG });
      if (route === 'GET /api/settings') {
        const rows = await userRest('user_settings', `?user_id=eq.${encodeURIComponent(authUser.id)}&select=flag_code,notify_rewards,notify_support&limit=1`, token);
        const s = rows[0] || {};
        return response(res, 200, { flagCode: s.flag_code || '', notifyRewards: s.notify_rewards ?? true, notifySupport: s.notify_support ?? true });
      }
      if (route === 'POST /api/settings') {
        const flagCode = String(body.flagCode ?? '');
        if (!FLAG_CODES.includes(flagCode)) return response(res, 400, { error: 'Choose a flag from the list, or Initial only.' });
        // RLS lets a user write only their own row. The user id comes from the verified token, never from the browser.
        await json(`${base}/rest/v1/user_settings?on_conflict=user_id`, {
          method: 'POST',
          headers: { ...authHeaders(publishableKey, token), Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ user_id: authUser.id, flag_code: flagCode, updated_at: new Date().toISOString() })
        });
        logEvent(authUser.id, 'settings_changed', { field: 'flag_code' });
        return response(res, 200, { flagCode });
      }
      if (route === 'POST /api/reset') {
        const password = String(body.password || '');
        if (password.length < 8 || password.length > 128) return response(res, 400, { error: 'Password needs 8-128 characters' });
        await json(`${base}/auth/v1/user`, { method: 'PUT', headers: authHeaders(publishableKey, token), body: JSON.stringify({ password }) });
        logEvent(authUser.id, 'password_reset');
        return response(res, 200, { ok: true });
      }
      if (route === 'POST /api/resend-verification') {
        if (authUser.email_confirmed_at) return response(res, 200, { ok: true });
        if (mailThrottled('resend:' + authUser.id)) return response(res, 429, { error: 'Please wait a minute before requesting another email.' });
        await json(`${base}/auth/v1/resend`, { method: 'POST', headers: authHeaders(publishableKey), body: JSON.stringify({ type: 'signup', email: authUser.email, options: { emailRedirectTo: appUrl + '/' } }) });
        return response(res, 200, { ok: true });
      }
      if (url.pathname.startsWith('/api/support/') || url.pathname.startsWith('/api/admin/support')) {
        return await supportRoutes(req, res, url, body, token, authUser);
      }
      if (route === 'GET /api/wallet') {
        // Totals and history are computed in Project B from recorded rows only. Nothing is estimated here.
        const s = await rewardsCall('rewards_wallet_summary', { p_player_id: authUser.id });
        const label = { mining: 'Mining Reward', daily: 'Daily Reward', referral: 'Referral Bonus', adjustment: 'Adjustment' };
        const bySource = s.by_kind || {};
        return response(res, 200, {
          available: Number(s.available || 0),
          pending: Number(s.pending || 0),
          totalEarned: Number(s.total_earned || 0),
          bySource: {
            mining: Number(bySource.mining || 0),
            daily: Number(bySource.daily || 0),
            referral: Number(bySource.referral || 0),
            other: Number(bySource.adjustment || 0)
          },
          recent: (s.recent || []).map(r => ({
            reference: 'PXS-' + String(r.id).replace(/-/g, '').slice(0, 8).toUpperCase(),
            type: label[r.kind] || r.kind,
            kind: r.kind,
            amount: Number(r.amount),
            createdAt: Date.parse(r.created_at),
            status: 'Completed'
          })),
          emailVerified: !!authUser.email_confirmed_at,
          launchDate: CONFIG.launchDate
        });
      }
      if (route === 'POST /api/mine') {
        // The browser sends no amount and no player id. Both come from the verified token and the database.
        const verified = !!authUser.email_confirmed_at;
        const p = await profileFor(authUser.id, token);
        await rewardsCall('rewards_ensure_player', { p_player_id: authUser.id, p_username: p?.username || 'member' });
        const active = await rewardsRead('mining_sessions', `?player_id=eq.${authUser.id}&status=eq.active&select=id&limit=1`);
        if (active.length) {
          // One claim per session: the key is the session id, so a repeated request cannot pay twice.
          const claimed = await rewardsCall('rewards_claim_mining', { p_player_id: authUser.id, p_idem: `claim:${active[0].id}`, p_verified: verified });
          return response(res, 200, { user: await userView(authUser, token), collected: Number(claimed.amount || 0) });
        }
        await rewardsCall('rewards_start_mining', { p_player_id: authUser.id, p_idem: `start:${authUser.id}:${Date.now()}` });
        return response(res, 200, { user: await userView(authUser, token), collected: 0 });
      }
      if (route === 'POST /api/daily') {
        const p = await profileFor(authUser.id, token);
        await rewardsCall('rewards_ensure_player', { p_player_id: authUser.id, p_username: p?.username || 'member' });
        const day = new Date().toISOString().slice(0, 10);   // UTC date: one daily key per player per day
        await rewardsCall('rewards_claim_daily', { p_player_id: authUser.id, p_idem: `daily:${authUser.id}:${day}` });
        return response(res, 200, { user: await userView(authUser, token) });
      }
      return response(res, 404, { error: 'Not found' });
    } catch (e) {
      // Only messages written for the browser, or upstream 4xx responses, reach the client.
      // Anything else (network failures, 5xx, bugs) is logged and returned as a generic error.
      if (e.expose || (e.status >= 400 && e.status < 500)) return response(res, e.status || 400, { error: e.message });
      console.error(`[supabase] ${route} failed:`, e.message);
      return response(res, 500, { error: 'Server error' });
    }
  };
};
module.exports = { createSupabaseApi };
