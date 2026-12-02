# Nexora Employee Portal

One place for everything an employee needs for work, and for HR / IT admins to run it. Built as a complete, working MVP with realistic demo data,
and structured so the HR, payroll, IT and SSO systems can be connected later.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Prisma 6 + PostgreSQL · Zod · TanStack Query · Recharts. All free and open source.

## Run it locally

```bash
npm install
docker run -d --name nexora-portal-db -e POSTGRES_USER=nexora -e POSTGRES_PASSWORD=nexora -e POSTGRES_DB=portal -p 5442:5432 postgres:16-alpine
cp .env.example .env        # then set AUTH_SECRET to a long random string
npm run db:push             # creates the tables
ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='a long password 1' npm run db:seed   # roles, settings and the first Super Admin
npm run dev                 # http://localhost:3000
```

### Environment variables

| Variable | What it is |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (add `?schema=portal` to keep the portal in its own schema) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Create the first Super Admin when the database has no users |
| `AUTH_SECRET` | Secret that signs sessions and reset links (32+ random characters) |
| `APP_URL` | Public address of the portal (used in reset links) |
| `UPLOAD_DIR` | Where uploaded files are stored (local-disk adapter; swap for S3 in `server/services/files.ts`) |
| `MAIL_FROM`, `AZURE_*` or `SMTP_*` | E-mail sending (leave / work-from-home applied and decided, and more). Without them, e-mails are printed to the server log. `MAIL_TO_OVERRIDE` sends all mail to one real inbox for demos |
| `SHOW_RESET_LINK` | `1` shows the password-reset link on screen (prototype only; otherwise it goes to the server log as an e-mail placeholder) |

## First sign-in (no demo data)

The portal starts empty. On first start it adds only what it cannot work without (roles, permissions, leave types, document categories, default settings) and creates **one Super Admin** from `ADMIN_EMAIL` and `ADMIN_PASSWORD` (10+ characters). Sign in with that account, change the password under **My profile**, then add people (Admin → Employees, or CSV import), HR content and the rest.

For local development with a full set of fake people, leave and tickets: `npm run db:seed:demo` (never run it on a live database). `npm run db:wipe` (with `WIPE_CONFIRM=yes`) clears every table.

## Deploy (Render, free plan)

The repository has a `Dockerfile`. On start it applies the schema and adds what is missing (including the first Super Admin). Set `DATABASE_URL`, `AUTH_SECRET` and `APP_URL`.

## Scripts

`npm run dev` · `npm run build` · `npm run db:push` · `npm run db:seed` · `npm run db:seed:demo` · `npm run db:wipe` · `npm run typecheck`

See [`HANDOVER.md`](./HANDOVER.md) for the architecture, data model, security model and the next steps for real integrations.

## Attendance machines

Admin → **Attendance devices** registers a fingerprint / face / card / QR machine. Three ways in: the machine pushes (ZKTeco/eSSL "ADMS" cloud setting), any system posts to `POST /api/devices/punches` with the machine key, or the bridge program in `scripts/device-bridge` reads a machine on the office network. The first punch of the day is the check-in and the last is the check-out. The machine's user ID must equal the employee code (for example `NX1001`).
