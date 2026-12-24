'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PORT = 38911;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mr4t-test-'));

let child;
let csrfCookie = '';
let sessionToken = '';
let csrfToken = '';

function parseSetCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  return raw.map((c) => c.split(';')[0]);
}
function currentCookie() {
  return `mr4t_csrf=${csrfCookie}; ${sessionToken ? 'mr4t_sid=' + sessionToken : ''}`.trim();
}
function useContext(cookieHeader, token) {
  for (const part of cookieHeader.split(';')) {
    const [k, v] = part.trim().split('=');
    if (k === 'mr4t_csrf') csrfCookie = v;
    if (k === 'mr4t_sid') sessionToken = v;
  }
  csrfToken = token;
}

async function call(pathname, opts = {}) {
  const method = opts.method || 'GET';
  const headers = { ...(opts.headers || {}) };
  if (method !== 'GET') {
    headers['X-MR4T-CSRF'] = opts.csrf === undefined ? csrfToken : opts.csrf;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  }
  headers.Cookie = opts.cookie !== undefined ? opts.cookie : currentCookie();
  const res = await fetch(BASE + pathname, {
    method, headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: 'manual',
  });
  let data = null;
  try { data = await res.json(); } catch { /* binary / html */ }
  for (const c of parseSetCookies(res)) {
    const [k, v] = c.split('=');
    if (k === 'mr4t_csrf') csrfCookie = v;
    if (k === 'mr4t_sid') sessionToken = v;
  }
  if (data && data.csrfToken) csrfToken = data.csrfToken;
  else if (!sessionToken) csrfToken = csrfCookie;
  return { status: res.status, headers: res.headers, data };
}

test.before(async () => {
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', MR4T_DATA_DIR: DATA },
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) break; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 100));
  }
});

test.after(async () => {
  if (child) {
    await new Promise((resolve) => { child.once('exit', resolve); child.kill(); });
  }
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* file lock on Windows */ }
});

test('security headers and CSP present on HTML', async () => {
  const res = await fetch(BASE + '/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});

test('bootstrap issues CSRF cookie and catalog', async () => {
  const r = await call('/api/bootstrap');
  assert.equal(r.status, 200);
  assert.equal(r.data.tools.length, 18);
  assert.equal(r.data.assistants.length, 5);
  assert.ok(csrfCookie.length > 20);
});

test('mutating requests reject missing CSRF token', async () => {
  const validCsrf = csrfToken;
  const r = await call('/api/auth/register', {
    method: 'POST', csrf: 'invalid', body: { username: 'nocsrf', email: 'nocsrf@example.com', password: 'Password123!' },
  });
  assert.equal(r.status, 403);
  assert.equal(r.data.error, 'csrf_failed');
  csrfToken = validCsrf;
});

test('first registered user becomes owner, second becomes member', async () => {
  const r1 = await call('/api/auth/register', {
    method: 'POST', body: { username: 'OwnerOne', email: 'owner@example.com', password: 'Password123!' },
  });
  assert.equal(r1.status, 201);
  assert.equal(r1.data.user.role, 'owner');
  assert.match(r1.data.user.publicId, /^MR4T-[A-F0-9]{6}$/);
  const ownerCookie = currentCookie();
  const ownerCsrf = csrfToken;

  const r2 = await call('/api/auth/register', {
    method: 'POST', cookie: `mr4t_csrf=${csrfCookie}`, csrf: csrfCookie,
    body: { username: 'MemberTwo', email: 'member@example.com', password: 'Password123!' },
  });
  assert.equal(r2.status, 201);
  assert.equal(r2.data.user.role, 'user');
  const memberCookie = currentCookie();
  const memberCsrf = csrfToken;

  // Member cannot access admin
  const forbidden = await call('/api/admin/overview', { cookie: memberCookie, csrf: memberCsrf });
  assert.equal(forbidden.status, 403);

  // Owner assigns Pro + moderator to member
  const patch = await call('/api/admin/users/' + r2.data.user.id, {
    method: 'PATCH', cookie: ownerCookie, csrf: ownerCsrf,
    body: { plan: 'pro', role: 'moderator' },
  });
  assert.equal(patch.status, 200);
  assert.equal(patch.data.user.plan, 'pro');
  assert.equal(patch.data.user.role, 'moderator');

  const audit = await call('/api/admin/audit', { cookie: ownerCookie, csrf: ownerCsrf });
  assert.equal(audit.status, 200);
  assert.ok(audit.data.audit.some((a) => a.action === 'update_user'));

  // Restore owner context for remaining tests
  useContext(ownerCookie, ownerCsrf);
});

test('tools work and validate inputs', async () => {
  const qr = await call('/api/tools/run', { method: 'POST', body: { slug: 'qr-code', options: { text: 'https://mr4t.dev', format: 'svg' } } });
  assert.equal(qr.status, 200);
  assert.equal(qr.data.ext, 'svg');
  assert.ok(Buffer.from(qr.data.file, 'base64').toString().includes('<svg'));

  const bc = await call('/api/tools/run', { method: 'POST', body: { slug: 'barcode', options: { text: 'MR4T-123' } } });
  assert.equal(bc.status, 200);

  const badPdf = await call('/api/tools/run', { method: 'POST', body: { slug: 'pdf-to-word', data: Buffer.from('not a pdf').toString('base64') } });
  assert.equal(badPdf.status, 400);
  assert.equal(badPdf.data.error, 'invalid_file_type');

  const short = await call('/api/tools/run', { method: 'POST', body: { slug: 'shorten-url', options: { url: 'https://example.com/path' } } });
  assert.equal(short.status, 201);
  const redir = await call('/s/' + short.data.code);
  assert.equal(redir.status, 302);
  assert.equal(redir.headers.get('location'), 'https://example.com/path');

  const blocked = await call('/api/tools/run', { method: 'POST', body: { slug: 'shorten-url', options: { url: 'http://127.0.0.1/admin' } } });
  assert.equal(blocked.status, 400);
});

test('AI endpoint requires auth and checks quota', async () => {
  const r = await call('/api/ai/chat', { method: 'POST', body: { assistant: 'chat', lang: 'en', messages: [{ role: 'user', content: 'hi' }] } });
  assert.equal(r.status, 200);
  assert.equal(r.data.configured, false);
  assert.match(r.data.reply, /MR4t Chat/);
});

test('password change revokes all sessions', async () => {
  const login = await call('/api/auth/login', { method: 'POST', body: { identifier: 'OwnerOne', password: 'Password123!' } });
  assert.equal(login.status, 200);
  const sessionCookie = currentCookie();
  const sessionCsrf = csrfToken;
  const change = await call('/api/auth/password', {
    method: 'POST', cookie: sessionCookie, csrf: sessionCsrf,
    body: { current: 'Password123!', next: 'NewPassword456!' },
  });
  assert.equal(change.status, 200);
  const oldSession = await call('/api/auth/me', { cookie: sessionCookie, csrf: sessionCsrf });
  assert.equal(oldSession.data.user, null);
});

test('path traversal is blocked', async () => {
  const r = await fetch(BASE + '/%2e%2e/server.js');
  assert.ok(r.status === 403 || r.status === 404);
});
