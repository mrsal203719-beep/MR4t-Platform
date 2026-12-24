# Security Policy — MR4t

## Reporting
Please report suspected vulnerabilities privately via GitHub Security Advisories rather than opening a public issue.

## Controls implemented

| Area | Control |
| --- | --- |
| Transport / Browser | Strict CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` |
| Passwords | `crypto.scryptSync` with 16-byte random salt and timing-safe comparison; minimum 10 characters; no plaintext storage |
| Sessions | 32-byte random token stored in `HttpOnly; SameSite=Lax; Path=/` cookie (`Secure` under HTTPS/production); only SHA-256 hash persisted in SQLite; 7-day expiry; all sessions revoked on password change, suspension, or deletion |
| Authorization | Role hierarchy (`owner > admin > moderator > user`), owner-only destructive actions, owner cannot be demoted or deleted by others; server-side checks on every admin route |
| CSRF | Double-submit token (`mr4t_csrf` cookie + `X-MR4T-CSRF` header) verified with timing-safe equality plus `Origin` header check for state-changing requests |
| Rate limiting | Sliding-window per-IP limits on auth, AI, and tool endpoints; 413 on oversized JSON; 8 MB decoded upload cap |
| Upload safety | Magic-byte sniffing for PDF, DOCX/ZIP, PNG, JPEG, WebP, GIF; PDFs parsed with `pdf-lib`, DOCX extracted with `JSZip` XML parsing; files are processed in memory and never persisted |
| SSRF | URL shortener rejects non-http(s), private/loopback/link-local/metadata IPs, credentials in URLs and DNS names resolving to private ranges |
| SQL | Parameterized statements only (`node:sqlite` `DatabaseSync`), no string interpolation of user input into SQL |
| XSS | DOM rendering escapes all user-controlled strings with `esc()`; no `innerHTML` of raw untrusted content |
| Files | Static file serving restricted to `public/`, normalized path check blocks `..` traversal and hidden files |
| AI | Configurable upstream endpoint, fixed timeout, response size cap, per-user daily quota, no secret exposure to the browser |
| Auditing | Admin actions, logins, registrations, and tool runs recorded in SQLite audit/usage tables |

## Operational recommendations
- Always terminate TLS (reverse proxy / Codespaces / cloud host) and set `COOKIE_SECURE=true` in production.
- Set `TRUST_PROXY=true` only behind a trusted reverse proxy that overwrites `X-Forwarded-For`.
- Back up `data/mr4t.sqlite` regularly; keep it outside the web root (it already is).
- Restrict `MR4T_AI_URL` to a trusted local or authenticated provider.
