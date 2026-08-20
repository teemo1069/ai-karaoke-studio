# Security Policy

## Supported version

Only the latest commit on `main` is supported.

## Reporting a vulnerability

Do not open a public issue containing exploit details, private URLs, credentials, or user data. Use GitHub's private vulnerability reporting feature for this repository. Include the affected route or service, reproduction steps, impact, and a minimal proof of concept.

## Secret handling

- Real credentials belong only in the deployment platform's encrypted environment variables.
- `.env*`, private keys, local runtime state, uploads, build output, and model output are excluded from Git.
- `REALTIME_SIGNING_SECRET` and `AI_KARAOKE_REALTIME_SIGNING_SECRET` must contain the same randomly generated value of at least 32 characters; neither value may be committed.
- Local PostgreSQL and MinIO passwords are also required through ignored environment variables; the Compose file contains no default password.
- Rotate a credential immediately if it is ever printed, committed, attached to an issue, or sent through chat.

## Runtime controls

The web edge applies same-origin mutation checks, per-IP/session rate limits, strict upload length checks, short-lived HMAC WebSocket credentials, and browser security headers. The GPU containers run as unprivileged users and never execute user-controlled shell commands.
