'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');
const { TOOLS, UPDATES } = require('./catalog');

fs.mkdirSync(config.DATA_DIR, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(config.DATA_DIR, 'mr4t.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('owner','admin','moderator','user')),
    plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free','pro','ultimate')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
    ai_daily_used INTEGER NOT NULL DEFAULT 0,
    ai_day TEXT NOT NULL DEFAULT '',
    ai_total_used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    last_login TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    csrf_token TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    ip TEXT NOT NULL DEFAULT '',
    ua TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS shortlinks (
    code TEXT PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    target_url TEXT NOT NULL,
    clicks INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS usage_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    tool_slug TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_log(user_id, created_at);

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_ar TEXT NOT NULL,
    title_en TEXT NOT NULL,
    body_ar TEXT NOT NULL,
    body_en TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'info',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tools_meta (
    slug TEXT PRIMARY KEY,
    usage_count INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1
  );
`);

const nowIso = () => new Date().toISOString();
const todayStr = () => new Date().toISOString().slice(0, 10);

function seed() {
  for (const t of TOOLS) {
    db.prepare('INSERT OR IGNORE INTO tools_meta (slug) VALUES (?)').run(t.slug);
  }
  const count = db.prepare('SELECT COUNT(*) AS c FROM announcements').get().c;
  if (count === 0) {
    const stmt = db.prepare('INSERT INTO announcements (title_ar,title_en,body_ar,body_en,kind,active,created_at) VALUES (?,?,?,?,?,?,?)');
    for (const u of UPDATES) stmt.run(u.title_ar, u.title_en, u.body_ar, u.body_en, u.kind, 1, u.date + 'T00:00:00.000Z');
  }
}
seed();

function generatePublicId() {
  for (let i = 0; i < 20; i++) {
    const code = 'MR4T-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const exists = db.prepare('SELECT 1 FROM users WHERE public_id = ?').get(code);
    if (!exists) return code;
  }
  throw new Error('Could not allocate unique public ID');
}

function audit(actorId, action, targetType = '', targetId = '', details = '', ip = '') {
  db.prepare('INSERT INTO audit_log (actor_id,action,target_type,target_id,details,ip,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(actorId || null, action, targetType, targetId, details, ip, nowIso());
}

function logUsage(userId, slug) {
  const safeSlug = String(slug || '').slice(0, 64);
  db.prepare('INSERT INTO usage_log (user_id,tool_slug,created_at) VALUES (?,?,?)').run(userId || null, safeSlug, nowIso());
  db.prepare('UPDATE tools_meta SET usage_count = usage_count + 1 WHERE slug = ?').run(safeSlug);
}

function pruneSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
}

module.exports = { db, nowIso, todayStr, generatePublicId, audit, logUsage, pruneSessions };
