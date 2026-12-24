'use strict';

const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.MR4T_DATA_DIR || path.join(ROOT, 'data');
const PUBLIC_DIR = path.join(ROOT, 'public');

const config = {
  ROOT,
  DATA_DIR,
  PUBLIC_DIR,
  PORT: Number(process.env.PORT || 3000),
  HOST: process.env.HOST || '0.0.0.0',
  COOKIE_NAME: 'mr4t_sid',
  SESSION_TTL_MS: 7 * 24 * 60 * 60 * 1000,
  COOKIE_SECURE: process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production',
  MAX_JSON_BYTES: 12 * 1024 * 1024, // 12 MB for base64 file tools
  MAX_UPLOAD_BYTES: 8 * 1024 * 1024, // 8 MB decoded file
  TRUST_PROXY: process.env.TRUST_PROXY === 'true',
  AI_URL: process.env.MR4T_AI_URL || '',
  AI_KEY: process.env.MR4T_AI_KEY || '',
  AI_MODEL: process.env.MR4T_AI_MODEL || 'mr4t-assistant',
  AI_TIMEOUT_MS: Number(process.env.MR4T_AI_TIMEOUT_MS || 45000),
  BASE_URL: process.env.MR4T_BASE_URL || '',
};

module.exports = config;
