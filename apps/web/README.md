# @chula-marketplace/web

Next.js App Router web application and BFF for ตลาดหอ (Chula Dorm Marketplace).

## Local Development

Start the local infrastructure and API first from the repository root (`chula-marketplace/`), then copy `.env.local.example` to `.env.local` inside `apps/web/`. Make sure `GOOGLE_CLIENT_ID` in the repo root `.env` matches `GOOGLE_CLIENT_ID` in `apps/web/.env.local` so the API validates Google ID tokens issued to your web client.

Windows (PowerShell):

```powershell
Copy-Item apps\web\.env.local.example apps\web\.env.local
# Edit apps\web\.env.local with INTERNAL_API_TOKEN (from root .env) and Google OAuth dev credentials.
pnpm -F @chula-marketplace/web dev
```

Linux / macOS:

```bash
cp apps/web/.env.local.example apps/web/.env.local
# Edit apps/web/.env.local with INTERNAL_API_TOKEN (from root .env) and Google OAuth dev credentials.
pnpm -F @chula-marketplace/web dev
```

Open `http://localhost:3000` (use `localhost`, not `127.0.0.1`, so `__Host-` session cookies are accepted in local development).

## Commands

Run from `chula-marketplace/`:

- `pnpm -F @chula-marketplace/web dev` — Start the Next.js development server on port 3000
- `pnpm -F @chula-marketplace/web typecheck` — Generate Next.js route types and run TypeScript checks
- `pnpm -F @chula-marketplace/web lint` — Run ESLint
- `pnpm -F @chula-marketplace/web test` — Run unit tests with Vitest
- `pnpm -F @chula-marketplace/web build` — Create a production build
