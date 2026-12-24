'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./lib/config');
const { db, nowIso, todayStr, generatePublicId, audit, logUsage } = require('./lib/db');
const sec = require('./lib/security');
const catalog = require('./lib/catalog');
const processors = require('./lib/processors');
const ai = require('./lib/ai');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.gz': 'application/gzip',
  '.wasm': 'application/wasm',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Server': 'MR4t',
};

function send(res, status, body, headers = {}) {
  const isBuffer = Buffer.isBuffer(body);
  const payload = isBuffer ? body : (typeof body === 'string' ? body : JSON.stringify(body));
  const out = { ...SECURITY_HEADERS, ...headers };
  if (!isBuffer && !out['Content-Type']) out['Content-Type'] = 'application/json; charset=utf-8';
  out['Content-Length'] = Buffer.byteLength(payload);
  res.writeHead(status, out);
  res.end(payload);
}

function json(res, status, data, extra = {}) {
  return send(res, status, data, { 'Cache-Control': 'no-store', ...extra });
}

function error(res, status, code, message) {
  return json(res, status, { error: code, message: message || code });
}

function setSessionCookie(res, token) {
  const cookie = sec.serializeCookie(config.COOKIE_NAME, token, {
    maxAge: Math.floor(config.SESSION_TTL_MS / 1000),
    secure: config.COOKIE_SECURE,
  });
  res.appendHeader('Set-Cookie', cookie);
}

function clearSessionCookie(res) {
  res.appendHeader('Set-Cookie', sec.serializeCookie(config.COOKIE_NAME, '', { maxAge: 0, secure: config.COOKIE_SECURE }));
}

function ensureCsrfCookie(req, res) {
  const cookies = sec.parseCookies(req.headers.cookie);
  let token = cookies.mr4t_csrf;
  if (!token || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) {
    token = crypto.randomBytes(24).toString('base64url');
    res.appendHeader('Set-Cookie', sec.serializeCookie('mr4t_csrf', token, {
      maxAge: 604800, secure: config.COOKIE_SECURE,
    }));
  }
  return token;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

function checkCsrf(req, res, ctx) {
  if (!sec.isSameOrigin(req)) return false;
  const provided = req.headers['x-mr4t-csrf'];
  if (ctx && ctx.session) return safeEqual(provided, ctx.session.csrf_token);
  const cookies = sec.parseCookies(req.headers.cookie);
  return safeEqual(provided, cookies.mr4t_csrf);
}

function readBody(req, maxBytes = config.MAX_JSON_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('payload_too_large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad_json');
        resolve(parsed);
      } catch { reject(Object.assign(new Error('bad_json'), { status: 400 })); }
    });
    req.on('error', () => reject(Object.assign(new Error('read_error'), { status: 400 })));
  });
}

function publicUser(row) {
  return {
    id: row.id,
    publicId: row.public_id,
    username: row.username,
    email: row.email,
    role: row.role,
    plan: row.plan,
    status: row.status,
    aiDailyUsed: row.ai_daily_used,
    aiTotalUsed: row.ai_total_used,
    createdAt: row.created_at,
    lastLogin: row.last_login,
  };
}

const ROLE_RANK = { user: 0, moderator: 1, admin: 2, owner: 3 };
const PLAN_RANK = { free: 0, pro: 1, ultimate: 2 };
const hasRole = (user, min) => ROLE_RANK[user.role] >= ROLE_RANK[min];
const planLimit = (user) => (catalog.PLANS.find((p) => p.key === user.plan) || catalog.PLANS[0]);
const hasPlan = (user, min) => PLAN_RANK[user.plan] >= PLAN_RANK[min];

function requireAuth(ctx) {
  if (!ctx.user) throw Object.assign(new Error('authentication_required'), { status: 401 });
}

function getCatalogState() {
  const meta = db.prepare('SELECT slug, usage_count, enabled FROM tools_meta').all();
  const map = Object.fromEntries(meta.map((m) => [m.slug, m]));
  return {
    categories: catalog.CATEGORIES,
    tools: catalog.TOOLS.map((t) => ({ ...t, usageCount: map[t.slug]?.usage_count || 0, enabled: map[t.slug]?.enabled !== 0 })),
    assistants: catalog.AI_ASSISTANTS,
    plans: catalog.PLANS,
    roles: catalog.ROLE_LABELS,
    help: catalog.HELP_TOPICS,
    updates: catalog.UPDATES,
    announcements: db.prepare('SELECT * FROM announcements WHERE active = 1 ORDER BY created_at DESC LIMIT 10').all(),
    aiConfigured: Boolean(config.AI_URL),
  };
}

function getUserStats(userId) {
  const links = db.prepare('SELECT code, target_url, clicks, created_at FROM shortlinks WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(userId);
  const history = db.prepare('SELECT tool_slug, created_at FROM usage_log WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(userId);
  const totalRuns = db.prepare('SELECT COUNT(*) AS c FROM usage_log WHERE user_id = ?').get(userId).c;
  const favorite = db.prepare('SELECT tool_slug, COUNT(*) AS c FROM usage_log WHERE user_id = ? GROUP BY tool_slug ORDER BY c DESC LIMIT 5').all(userId);
  return { links, history, totalRuns, favorite };
}

async function serveStatic(req, res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return error(res, 400, 'bad_path'); }
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const full = path.resolve(config.PUBLIC_DIR, rel);
  if (!full.startsWith(config.PUBLIC_DIR + path.sep) && full !== path.join(config.PUBLIC_DIR, 'index.html')) {
    return error(res, 403, 'forbidden');
  }
  if (rel.split('/').some((seg) => seg.startsWith('.'))) return error(res, 404, 'not_found');
  let stat;
  try { stat = fs.statSync(full); } catch { return error(res, 404, 'not_found'); }
  if (!stat.isFile()) return error(res, 404, 'not_found');
  const ext = path.extname(full).toLowerCase();
  const body = fs.readFileSync(full);
  return send(res, 200, body, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = req.method || 'GET';
    if (process.env.MR4T_ACCESS_LOG === 'true' && !pathname.startsWith('/assets/') && !pathname.startsWith('/vendor/')) {
      console.log(new Date().toISOString(), method, pathname);
    }
    const cookies = sec.parseCookies(req.headers.cookie);
    const ctx = { req, res, cookies, user: null, session: null, csrfCookie: null };
    if (cookies[config.COOKIE_NAME]) {
      const auth = sec.getSession(cookies[config.COOKIE_NAME]);
      if (auth) { ctx.user = auth.user; ctx.session = auth.session; }
    }
    ctx.csrfCookie = ensureCsrfCookie(req, res);

    // Health
    if (method === 'GET' && pathname === '/api/health') {
      return json(res, 200, { ok: true, service: 'MR4t', version: '1.0.0', aiConfigured: Boolean(config.AI_URL) });
    }

    // Public bootstrap
    if (method === 'GET' && pathname === '/api/bootstrap') {
      return json(res, 200, {
        ...getCatalogState(),
        me: ctx.user ? publicUser(ctx.user) : null,
        csrfToken: ctx.session ? ctx.session.csrf_token : ctx.csrfCookie,
        sessionToken: ctx.session ? cookies[config.COOKIE_NAME] : null,
      });
    }

    // Shortlink redirect
    if (method === 'GET' && pathname.startsWith('/s/')) {
      const code = pathname.slice(3);
      if (!/^[A-Za-z0-9_-]{4,16}$/.test(code)) return error(res, 404, 'not_found');
      const link = db.prepare('SELECT target_url FROM shortlinks WHERE code = ?').get(code);
      if (!link) return error(res, 404, 'link_not_found');
      db.prepare('UPDATE shortlinks SET clicks = clicks + 1 WHERE code = ?').run(code);
      res.writeHead(302, { Location: link.target_url, ...SECURITY_HEADERS, 'Cache-Control': 'no-store' });
      return res.end();
    }

    // All remaining /api routes
    if (pathname.startsWith('/api/')) {
      if (method !== 'GET' && !checkCsrf(req, res, ctx)) {
        return error(res, 403, 'csrf_failed', 'Invalid or missing CSRF token / origin.');
      }

      // ---- AUTH ----
      if (pathname === '/api/auth/register' && method === 'POST') {
        const lim = sec.rateLimit('register', req, 8, 15 * 60 * 1000);
        if (!lim.allowed) return error(res, 429, 'rate_limited', 'Too many attempts. Try again later.');
        const body = await readBody(req, 4096);
        const { username, email, password } = body;
        if (!sec.validateUsername(username)) return error(res, 400, 'invalid_username', '3–24 chars: letters, numbers, _ or -.');
        if (!sec.validateEmail(email)) return error(res, 400, 'invalid_email');
        if (!sec.validatePassword(password)) return error(res, 400, 'weak_password', 'At least 10 chars with lowercase, uppercase and a digit.');
        const exists = db.prepare('SELECT 1 FROM users WHERE username = ? OR email = ?').get(username, email);
        if (exists) return error(res, 409, 'account_exists');
        const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
        const role = userCount === 0 ? 'owner' : 'user';
        const publicId = generatePublicId();
        const info = db.prepare('INSERT INTO users (public_id,username,email,password_hash,role,plan,status,created_at) VALUES (?,?,?,?,?,?,?,?)')
          .run(publicId, username, email.trim().toLowerCase(), sec.hashPassword(password), role, 'free', 'active', nowIso());
        const userId = Number(info.lastInsertRowid);
        audit(userId, role === 'owner' ? 'owner_bootstrap' : 'register', 'user', String(userId), '', sec.getClientIp(req));
        const sess = sec.createSession(userId, sec.getClientIp(req), req.headers['user-agent']);
        setSessionCookie(res, sess.token);
        const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
        return json(res, 201, { user: publicUser(user), csrfToken: sess.csrfToken });
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const lim = sec.rateLimit('login', req, 12, 15 * 60 * 1000);
        if (!lim.allowed) return error(res, 429, 'rate_limited', 'Too many login attempts. Try again later.');
        const body = await readBody(req, 4096);
        const identifier = String(body.identifier || body.username || '').trim().slice(0, 254);
        const password = String(body.password || '').slice(0, 128);
        if (!identifier || !password) return error(res, 400, 'missing_credentials');
        const user = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE').get(identifier, identifier);
        // Constant-time dummy hash on unknown user to reduce timing leakage
        const dummy = 'scrypt$00000000000000000000000000000000$' + '0'.repeat(128);
        const ok = sec.verifyPassword(password, user ? user.password_hash : dummy);
        if (!user || !ok) return error(res, 401, 'invalid_credentials');
        if (user.status !== 'active') return error(res, 403, 'account_suspended');
        if (ctx.session) sec.destroySession(cookies[config.COOKIE_NAME]);
        const sess = sec.createSession(user.id, sec.getClientIp(req), req.headers['user-agent']);
        db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(nowIso(), user.id);
        setSessionCookie(res, sess.token);
        return json(res, 200, { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)), csrfToken: sess.csrfToken });
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        if (ctx.session) sec.destroySession(cookies[config.COOKIE_NAME]);
        clearSessionCookie(res);
        return json(res, 200, { ok: true, csrfToken: ctx.csrfCookie });
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        if (!ctx.user) return json(res, 200, { user: null, csrfToken: ctx.csrfCookie, stats: null });
        return json(res, 200, { user: publicUser(ctx.user), csrfToken: ctx.session.csrf_token, stats: getUserStats(ctx.user.id), plan: planLimit(ctx.user) });
      }

      if (pathname === '/api/auth/password' && method === 'POST') {
        requireAuth(ctx);
        const body = await readBody(req, 4096);
        if (!sec.verifyPassword(String(body.current || ''), ctx.user.password_hash)) return error(res, 400, 'wrong_password');
        if (!sec.validatePassword(body.next)) return error(res, 400, 'weak_password');
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(sec.hashPassword(body.next), ctx.user.id);
        sec.destroyAllSessions(ctx.user.id);
        const sess = sec.createSession(ctx.user.id, sec.getClientIp(req), req.headers['user-agent']);
        setSessionCookie(res, sess.token);
        audit(ctx.user.id, 'password_change', 'user', String(ctx.user.id), '', sec.getClientIp(req));
        return json(res, 200, { ok: true, csrfToken: sess.csrfToken });
      }

      // ---- AI ----
      if (pathname === '/api/ai/chat' && method === 'POST') {
        requireAuth(ctx);
        const lim = sec.rateLimit('ai', req, 60, 60 * 60 * 1000);
        if (!lim.allowed) return error(res, 429, 'rate_limited');
        const body = await readBody(req, 65536);
        const assistant = String(body.assistant || 'chat');
        if (!ai.getAssistant(assistant)) return error(res, 400, 'unknown_assistant');
        const lang = body.lang === 'en' ? 'en' : 'ar';
        const messages = Array.isArray(body.messages) ? body.messages : [];
        if (!messages.length) return error(res, 400, 'empty_messages');
        const day = todayStr();
        const limit = planLimit(ctx.user).daily_ai;
        if (ctx.user.ai_day !== day) db.prepare('UPDATE users SET ai_daily_used = 0, ai_day = ? WHERE id = ?').run(day, ctx.user.id);
        const fresh = db.prepare('SELECT ai_daily_used FROM users WHERE id = ?').get(ctx.user.id);
        if (fresh.ai_daily_used >= limit && !hasRole(ctx.user, 'admin')) {
          return error(res, 429, 'quota_exceeded', `Daily AI limit (${limit}) reached for your plan.`);
        }
        const result = await ai.complete(assistant, messages, lang);
        db.prepare('UPDATE users SET ai_daily_used = ai_daily_used + 1, ai_total_used = ai_total_used + 1 WHERE id = ?').run(ctx.user.id);
        logUsage(ctx.user.id, 'ai:' + assistant);
        return json(res, 200, result);
      }

      // ---- TOOLS ----
      if (pathname === '/api/tools/run' && method === 'POST') {
        const lim = sec.rateLimit('tools', req, 90, 60 * 60 * 1000);
        if (!lim.allowed) return error(res, 429, 'rate_limited');
        const body = await readBody(req);
        const slug = String(body.slug || '');
        const tool = catalog.TOOLS.find((t) => t.slug === slug);
        if (!tool || tool.engine !== 'server') return error(res, 400, 'unsupported_tool');
        const meta = db.prepare('SELECT enabled FROM tools_meta WHERE slug = ?').get(slug);
        if (meta && !meta.enabled) return error(res, 403, 'tool_disabled');
        if (tool.min_plan !== 'free') {
          requireAuth(ctx);
          if (!hasPlan(ctx.user, tool.min_plan) && !hasRole(ctx.user, 'admin')) return error(res, 403, 'plan_required');
        }
        const maxBytes = ctx.user ? planLimit(ctx.user).max_upload_mb * 1024 * 1024 : 5 * 1024 * 1024;
        const opts = body.options && typeof body.options === 'object' ? body.options : {};
        let result;

        switch (slug) {
          case 'pdf-to-word':
          case 'word-to-pdf': {
            const types = slug === 'pdf-to-word' ? ['pdf'] : ['zip_docx'];
            const up = sec.decodeUpload(body.data, types, maxBytes);
            if (up.error) return error(res, 400, up.error);
            result = slug === 'pdf-to-word' ? await processors.pdfToWord(up.buffer) : await processors.wordToPdf(up.buffer);
            break;
          }
          case 'pdf-merge': {
            if (!Array.isArray(body.files) || body.files.length < 2 || body.files.length > 12) return error(res, 400, 'invalid_file_count');
            const buffers = [];
            for (const item of body.files) {
              const up = sec.decodeUpload(item.data, ['pdf'], maxBytes);
              if (up.error) return error(res, 400, up.error);
              buffers.push(up.buffer);
            }
            result = await processors.mergePdfs(buffers);
            break;
          }
          case 'pdf-split': {
            const up = sec.decodeUpload(body.data, ['pdf'], maxBytes);
            if (up.error) return error(res, 400, up.error);
            result = await processors.splitPdf(up.buffer, opts.range);
            break;
          }
          case 'compress-file': {
            if (!Array.isArray(body.files) || body.files.length < 1 || body.files.length > 20) return error(res, 400, 'invalid_file_count');
            const files = [];
            for (const item of body.files) {
              const up = sec.decodeUpload(item.data, [], maxBytes);
              if (up.error) return error(res, 400, up.error);
              files.push({ name: String(item.name || 'file'), buffer: up.buffer });
            }
            result = await processors.compressFiles(files);
            break;
          }
          case 'qr-code': {
            const text = String(opts.text || '').slice(0, 1000);
            if (!text) return error(res, 400, 'missing_text');
            result = await processors.makeQrCode(text, opts.format === 'svg' ? 'svg' : 'png');
            break;
          }
          case 'barcode': {
            try { result = processors.makeBarcode(opts.text); }
            catch { return error(res, 400, 'invalid_barcode_text'); }
            break;
          }
          case 'shorten-url': {
            const target = sec.safeShortlinkUrl(opts.url);
            if (!target) return error(res, 400, 'invalid_url');
            const code = crypto.randomBytes(4).toString('base64url');
            db.prepare('INSERT INTO shortlinks (code,user_id,target_url,created_at) VALUES (?,?,?,?)')
              .run(code, ctx.user ? ctx.user.id : null, target, nowIso());
            const base = config.BASE_URL || `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;
            return json(res, 201, { code, shortUrl: `${base}/s/${code}`, targetUrl: target });
          }
          default:
            return error(res, 400, 'unsupported_tool');
        }
        logUsage(ctx.user ? ctx.user.id : null, slug);
        return json(res, 200, { file: result.data.toString('base64'), mime: result.mime, ext: result.ext });
      }

      // ---- USER DASHBOARD ----
      if (pathname === '/api/dashboard' && method === 'GET') {
        requireAuth(ctx);
        return json(res, 200, { user: publicUser(ctx.user), plan: planLimit(ctx.user), stats: getUserStats(ctx.user.id) });
      }

      // ---- ADMIN ----
      if (pathname.startsWith('/api/admin/')) {
        requireAuth(ctx);
        if (!hasRole(ctx.user, 'moderator')) return error(res, 403, 'forbidden');

        if (pathname === '/api/admin/overview' && method === 'GET') {
          const counts = {
            users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
            links: db.prepare('SELECT COUNT(*) AS c FROM shortlinks').get().c,
            toolRuns: db.prepare('SELECT COUNT(*) AS c FROM usage_log').get().c,
            aiMessages: db.prepare('SELECT COALESCE(SUM(ai_total_used),0) AS c FROM users').get().c,
            suspended: db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'suspended'").get().c,
          };
          const byPlan = db.prepare('SELECT plan, COUNT(*) AS c FROM users GROUP BY plan').all();
          const recentUsers = db.prepare('SELECT * FROM users ORDER BY id DESC LIMIT 8').all().map(publicUser);
          const auditRows = db.prepare('SELECT a.*, u.username FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 30').all();
          return json(res, 200, { counts, byPlan, recentUsers, audit: auditRows, aiConfigured: Boolean(config.AI_URL) });
        }

        if (pathname === '/api/admin/users' && method === 'GET') {
          if (!hasRole(ctx.user, 'admin')) return error(res, 403, 'forbidden');
          const q = String(url.searchParams.get('q') || '').trim().slice(0, 64);
          const rows = q
            ? db.prepare('SELECT * FROM users WHERE username LIKE ? OR email LIKE ? OR public_id LIKE ? ORDER BY id DESC LIMIT 200').all(`%${q}%`, `%${q}%`, `%${q}%`)
            : db.prepare('SELECT * FROM users ORDER BY id DESC LIMIT 200').all();
          return json(res, 200, { users: rows.map(publicUser) });
        }

        const userMatch = /^\/api\/admin\/users\/(\d+)$/.exec(pathname);
        if (userMatch && method === 'PATCH') {
          if (!hasRole(ctx.user, 'admin')) return error(res, 403, 'forbidden');
          const targetId = Number(userMatch[1]);
          const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
          if (!target) return error(res, 404, 'user_not_found');
          const body = await readBody(req, 4096);
          const updates = [];
          const params = [];
          if (body.role !== undefined) {
            if (!catalog.ROLE_LABELS[body.role]) return error(res, 400, 'invalid_role');
            if (target.role === 'owner' && body.role !== 'owner') return error(res, 403, 'cannot_demote_owner');
            if (body.role === 'owner' && !hasRole(ctx.user, 'owner')) return error(res, 403, 'forbidden');
            updates.push('role = ?'); params.push(body.role);
          }
          if (body.plan !== undefined) {
            if (!catalog.PLANS.some((p) => p.key === body.plan)) return error(res, 400, 'invalid_plan');
            updates.push('plan = ?'); params.push(body.plan);
          }
          if (body.status !== undefined) {
            if (!['active', 'suspended'].includes(body.status)) return error(res, 400, 'invalid_status');
            if (target.role === 'owner' && body.status !== 'active') return error(res, 403, 'cannot_suspend_owner');
            if (target.id === ctx.user.id && body.status !== 'active') return error(res, 403, 'cannot_suspend_self');
            updates.push('status = ?'); params.push(body.status);
            if (body.status === 'suspended') sec.destroyAllSessions(target.id);
          }
          if (body.resetQuota === true) {
            updates.push('ai_daily_used = 0', 'ai_day = ?'); params.push(todayStr());
          }
          if (!updates.length) return error(res, 400, 'no_changes');
          params.push(targetId);
          db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
          audit(ctx.user.id, 'update_user', 'user', String(targetId), JSON.stringify({ role: body.role, plan: body.plan, status: body.status, resetQuota: body.resetQuota }), sec.getClientIp(req));
          return json(res, 200, { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(targetId)) });
        }

        if (userMatch && method === 'DELETE') {
          if (!hasRole(ctx.user, 'owner')) return error(res, 403, 'owner_only');
          const targetId = Number(userMatch[1]);
          const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
          if (!target) return error(res, 404, 'user_not_found');
          if (target.role === 'owner') return error(res, 403, 'cannot_delete_owner');
          db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
          audit(ctx.user.id, 'delete_user', 'user', String(targetId), target.username, sec.getClientIp(req));
          return json(res, 200, { ok: true });
        }

        if (pathname === '/api/admin/audit' && method === 'GET') {
          if (!hasRole(ctx.user, 'admin')) return error(res, 403, 'forbidden');
          return json(res, 200, { audit: db.prepare('SELECT a.*, u.username FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 100').all() });
        }

        if (pathname === '/api/admin/announcements' && method === 'POST') {
          const body = await readBody(req, 8192);
          const titleAr = String(body.title_ar || '').trim().slice(0, 160);
          const titleEn = String(body.title_en || '').trim().slice(0, 160);
          const bodyAr = String(body.body_ar || '').trim().slice(0, 2000);
          const bodyEn = String(body.body_en || '').trim().slice(0, 2000);
          if (!titleAr || !titleEn) return error(res, 400, 'missing_title');
          const info = db.prepare('INSERT INTO announcements (title_ar,title_en,body_ar,body_en,kind,active,created_at) VALUES (?,?,?,?,?,?,?)')
            .run(titleAr, titleEn, bodyAr, bodyEn, ['info', 'major', 'security'].includes(body.kind) ? body.kind : 'info', 1, nowIso());
          audit(ctx.user.id, 'create_announcement', 'announcement', String(info.lastInsertRowid), titleEn, sec.getClientIp(req));
          return json(res, 201, { ok: true });
        }

        const annMatch = /^\/api\/admin\/announcements\/(\d+)$/.exec(pathname);
        if (annMatch && method === 'DELETE') {
          db.prepare('DELETE FROM announcements WHERE id = ?').run(Number(annMatch[1]));
          audit(ctx.user.id, 'delete_announcement', 'announcement', annMatch[1], '', sec.getClientIp(req));
          return json(res, 200, { ok: true });
        }

        const toolMatch = /^\/api\/admin\/tools\/([a-z0-9-]+)$/.exec(pathname);
        if (toolMatch && method === 'PATCH') {
          if (!hasRole(ctx.user, 'admin')) return error(res, 403, 'forbidden');
          const body = await readBody(req, 1024);
          db.prepare('UPDATE tools_meta SET enabled = ? WHERE slug = ?').run(body.enabled ? 1 : 0, toolMatch[1]);
          audit(ctx.user.id, 'toggle_tool', 'tool', toolMatch[1], body.enabled ? 'enabled' : 'disabled', sec.getClientIp(req));
          return json(res, 200, { ok: true });
        }

        return error(res, 404, 'not_found');
      }

      return error(res, 404, 'not_found');
    }

    // Static frontend (SPA fallback)
    if (method !== 'GET' && method !== 'HEAD') return error(res, 405, 'method_not_allowed');
    return serveStatic(req, res, pathname);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('[MR4t]', err);
    return error(res, status, err.message || 'internal_error');
  }
});

server.listen(config.PORT, config.HOST, () => {
  console.log(`MR4t Platform running at http://localhost:${config.PORT}`);
  console.log(`AI engine: ${config.AI_URL ? 'connected (' + config.AI_MODEL + ')' : 'not configured (set MR4T_AI_URL)'}`);
  console.log('First registered account becomes the platform Owner automatically.');
});
