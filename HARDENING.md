## Production hardening checklist

- **TLS/HTTPS**: Terminate TLS at a reverse proxy (Nginx/Caddy/ALB). Use Let’s Encrypt or your CA. Point the frontend to `https://your-domain` and set `CLIENT_ORIGIN` accordingly.
- **Secrets**: Set strong `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET` in environment (never defaults). Use a secrets manager or encrypted env vars.
- **Cookies**: If you switch to cookie-based tokens, set `Secure`, `HttpOnly`, `SameSite=Lax` (or `Strict` if OK), and ensure the proxy sets `X-Forwarded-Proto` with `app.set('trust proxy', 1)`.
- **CORS**: Set `CLIENT_ORIGIN` to the exact domain(s); avoid `*`.
- **Rate limiting**: Already enabled; tune limits per production traffic.
- **Headers**: Helmet is enabled; add a Content Security Policy in the proxy for stricter script-src.
- **Database**: Use managed Mongo with auth + IP allowlists/VPC peering. Set `MONGO_URI` to TLS-enabled connection strings.
- **Backups/restore**: Enable automated backups for Mongo; test restores.
- **Logging/monitoring**: Forward API logs to a collector; add health checks and uptime monitoring.
- **Tests before deploy**: Run `npm test` and `npm run lint` in `backend`; add API smoke checks post-deploy.
- **Build artifacts**: Use prod builds (`vite build`) and serve static frontend via CDN/proxy; run backend with `NODE_ENV=production`.

