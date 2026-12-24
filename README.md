# MR4t — Everything You Need. In One Place.

منصة رقمية متكاملة تجمع **18 أداة رقمية** و**5 مساعدات ذكاء اصطناعي** مع حسابات ومعرّفات فريدة، رتب واشتراكات، لوحة تحكم للمستخدم، لوحة إدارة كاملة، ودعم عربي/إنجليزي مع RTL/LTR ووضع داكن فاخر.

A complete, self-hosted productivity platform: 18 digital tools, 5 AI assistants, accounts with unique public IDs, roles & subscriptions, a user dashboard, a full admin panel, and Arabic/English RTL/LTR luxury dark UI.

## Features

### Tools (18)
| Category | Tools |
| --- | --- |
| Documents & Files | PDF → Word, Word → PDF, Merge PDF, Split PDF, Compress / ZIP Files |
| Images | Convert Image, Compress Image, Remove Background, OCR (Arabic + English) |
| Text | Word & Character Counter, Text Compare |
| Links & Codes | QR Code (PNG/SVG), Barcode (CODE128), URL Shortener |
| Utilities | Currency & Unit Converter, Percentage Calculator, Random Password Generator, Date & Time |

Image tools, OCR, text tools, converters, password generator and date/time run **locally in the browser** (OCR uses vendored Tesseract.js + Arabic/English models — no external CDN). PDF/DOCX/ZIP/QR/Barcode/URL shortening run on the Node server with magic-byte validation.

### AI Assistants (5)
MR4t Chat · MR4t Writer · MR4t Study · MR4t Code · MR4t Business

The AI module proxies an OpenAI-compatible endpoint when `MR4T_AI_URL` is configured. Without configuration the API responds honestly that the AI engine is not connected — no fake responses.

### Accounts, Roles & Plans
- **First registered account automatically becomes `owner`** — no hardcoded default admin password.
- Roles: `owner`, `admin`, `moderator`, `user`.
- Plans: `free`, `pro`, `ultimate` (with daily AI quota and gated tools), assigned by the owner/admin in the Admin Panel.
- Every account receives a unique public ID such as `MR4T-52FFEC`.

### Admin Panel
Overview metrics, user search, role/plan/status management, quota reset, user deletion, announcements & updates publishing, tool enable/disable switches, and an append-only audit trail.

## Requirements
- **Node.js 22.13+** (tested on Node.js 26) with `node:sqlite` (`DatabaseSync`). No ORM, no external database service.
- npm dependencies listed in `package.json`.

## Quick start

```powershell
npm install
npm start
```

Open <http://localhost:3000> and register. The first account becomes the platform Owner.

Run the security test suite:

```powershell
npm test
```

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `MR4T_DATA_DIR` | `./data` | SQLite database directory |
| `COOKIE_SECURE` | `true` when `NODE_ENV=production` | Set `false` for plain HTTP deployments |
| `TRUST_PROXY` | `false` | Trust `X-Forwarded-For` behind a reverse proxy |
| `MR4T_BASE_URL` | auto from request | Public base URL used for short links |
| `MR4T_AI_URL` | empty | OpenAI-compatible chat completions URL, e.g. `http://127.0.0.1:11434/v1/chat/completions` |
| `MR4T_AI_KEY` | empty | Bearer token for the AI endpoint |
| `MR4T_AI_MODEL` | `mr4t-assistant` | Model name |
| `MR4T_AI_TIMEOUT_MS` | `45000` | AI request timeout |

Copy `.env.example` to `.env.local` (or set environment variables in your host). Node 22+ can load env files with `node --env-file=.env.local server.js`.

> **HTTPS note:** when `NODE_ENV=production` or `COOKIE_SECURE=true`, login cookies are `Secure` and require HTTPS. For local HTTP testing use `COOKIE_SECURE=false`.

## Permanent public deployment (Render)

The repository includes `render.yaml` and a `Dockerfile`, so deployment takes one click:

1. Open **https://render.com/deploy?repo=https://github.com/mrsal203719-beep/MR4t-Platform**
2. Sign in with GitHub and click **Apply**.
3. Render gives you a permanent public HTTPS URL (e.g. `https://mr4t-platform.onrender.com`).
4. Register — the first account becomes the Owner.

> On the **Free** plan the instance sleeps after ~15 minutes of inactivity, wakes automatically on the first request (30–60s cold start), and its filesystem is ephemeral (SQLite resets on restart). For **always-on 24/7 + persistent accounts**, upgrade to the Starter plan and uncomment the `disk` block in `render.yaml`.

## Local helper (PowerShell)

```powershell
.\mr4t.ps1 start      # start the server
.\mr4t.ps1 stop       # stop the server
.\mr4t.ps1 restart    # stop + start
.\mr4t.ps1 refresh    # restart + reopen page without cached assets
.\mr4t.ps1 status     # check if running
```

## Deploy on GitHub Codespaces (live login URL)

1. Publish this repository on GitHub.
2. Click **Code → Codespaces → Create codespace on main**.
3. Once ready, open the forwarded port **3000** (or run `npm start` in the Codespaces terminal).
4. Register the first account — you are the Owner. Sign in at `https://<codespace>-3000.app.github.dev/`.

## Security

See [SECURITY.md](SECURITY.md) for the full threat model and controls. Highlights: strict CSP, HttpOnly + SameSite session cookies with SHA-256 hashed tokens, scrypt password hashing, double-submit CSRF + Origin validation, per-IP rate limiting, magic-byte file type validation, SSRF-safe URL shortener, parameterized SQL, path-traversal protection, and audit logging.

## License
MIT
