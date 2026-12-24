'use strict';

const crypto = require('node:crypto');
const config = require('./config');
const { db, nowIso, pruneSessions } = require('./db');

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(password, parts[1], expected.length, SCRYPT_PARAMS);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function createSession(userId, ip, ua) {
  pruneSessions();
  const token = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const expiresAt = Date.now() + config.SESSION_TTL_MS;
  db.prepare('INSERT INTO sessions (user_id,token_hash,csrf_token,expires_at,created_at,ip,ua) VALUES (?,?,?,?,?,?,?)')
    .run(userId, sha256(token), csrfToken, expiresAt, nowIso(), String(ip || '').slice(0, 64), String(ua || '').slice(0, 300));
  return { token, csrfToken, expiresAt };
}

function getSession(token) {
  if (!token || typeof token !== 'string' || token.length > 128) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(sha256(token));
  if (!row || row.expires_at < Date.now()) return null;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user || user.status !== 'active') return null;
  return { session: row, user };
}

function destroySession(token) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

function destroyAllSessions(userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

// In-memory sliding-window limiter keyed by scope + client IP
const buckets = new Map();
function rateLimit(scope, req, limit, windowMs) {
  const key = `${scope}:${getClientIp(req)}`;
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || now - entry.start >= windowMs) {
    entry = { start: now, hits: 1 };
    buckets.set(key, entry);
  } else {
    entry.hits += 1;
  }
  if (buckets.size > 10000) {
    for (const [k, v] of buckets) if (now - v.start >= windowMs) buckets.delete(k);
  }
  return { allowed: entry.hits <= limit, remaining: Math.max(0, limit - entry.hits), resetIn: Math.ceil((entry.start + windowMs - now) / 1000) };
}

function getClientIp(req) {
  if (config.TRUST_PROXY) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string') return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function parseCookies(header) {
  const out = {};
  if (typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function serializeCookie(name, value, opts = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${opts.path || '/'}`);
  parts.push(`Max-Age=${opts.maxAge === undefined ? 0 : opts.maxAge}`);
  parts.push('HttpOnly');
  parts.push('SameSite=Lax');
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

function isSameOrigin(req) {
  const host = req.headers.host;
  const origin = req.headers.origin;
  if (!origin) {
    const referer = req.headers.referer;
    if (!referer) return true; // non-browser clients
    try { return new URL(referer).host === host; } catch { return false; }
  }
  return origin === `http://${host}` || origin === `https://${host}`;
}

function validateUsername(v) {
  return typeof v === 'string' && /^[a-zA-Z0-9_-]{3,24}$/.test(v);
}
function validateEmail(v) {
  return typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
}
function validatePassword(v) {
  return typeof v === 'string' && v.length >= 10 && v.length <= 128 &&
    /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v);
}

function safeShortlinkUrl(raw) {
  let url;
  try { url = new URL(String(raw || '')); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  // Block loopback/private/link-local to prevent abuse of the redirector
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return null;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return null;
  if (host === '::1' || host.startsWith('[')) return null;
  if (url.href.length > 2048) return null;
  return url.href;
}

const ALLOWED_MAGIC = {
  pdf: [(b) => b.subarray(0, 5).toString('ascii') === '%PDF-'],
  png: [(b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  jpg: [(b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  webp: [(b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP'],
  zip_docx: [(b) => b.subarray(0, 2).toString('ascii') === 'PK'],
};

function decodeUpload(dataBase64, expectedTypes, maxBytes = config.MAX_UPLOAD_BYTES) {
  if (typeof dataBase64 !== 'string' || dataBase64.length > Math.ceil(maxBytes * 4 / 3) + 16) {
    return { error: 'invalid_upload_size' };
  }
  const buf = Buffer.from(dataBase64, 'base64');
  if (buf.length === 0 || buf.length > maxBytes) return { error: 'invalid_upload_size' };
  // Validate base64 round-trip to reject junk
  if (buf.toString('base64').replace(/=+$/, '') !== dataBase64.replace(/=+$/, '')) {
    return { error: 'invalid_encoding' };
  }
  const checks = expectedTypes.flatMap((t) => ALLOWED_MAGIC[t] || []);
  if (checks.length && !checks.some((fn) => fn(buf))) return { error: 'invalid_file_type' };
  return { buffer: buf };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

module.exports = {
  hashPassword, verifyPassword, sha256, createSession, getSession, destroySession, destroyAllSessions,
  rateLimit, getClientIp, parseCookies, serializeCookie, isSameOrigin,
  validateUsername, validateEmail, validatePassword, safeShortlinkUrl, decodeUpload, escapeHtml,
};
