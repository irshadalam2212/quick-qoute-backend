# quick-qoute-backend
backend for quickquote app

Set `REDIS_URL` (for example, `redis://localhost:6379`) in the backend environment
to enable shared rate limiting. Login allows 10 attempts per client IP in a
15-minute window; registration allows 5 attempts per IP in an hour. In
development, the backend falls back to per-process limits when Redis is
unavailable. Those local limits are not shared across backend instances and
reset when the backend restarts. In production, the endpoints fail closed with
`503` if Redis is unavailable. Set `NODE_ENV=production` in deployed environments,
use a trusted Redis service, and keep its URL secret.
