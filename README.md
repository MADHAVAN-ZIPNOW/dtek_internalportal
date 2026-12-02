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
npm run db:seed             # 52 employees and realistic demo data
npm run dev                 # http://localhost:3000
```

### Environment variables

| Variable | What it is |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (add `?schema=portal` to keep the portal in its own schema) |
| `AUTH_SECRET` | Secret that signs sessions and reset links (32+ random characters) |
| `APP_URL` | Public address of the portal (used in reset links) |
| `UPLOAD_DIR` | Where uploaded files are stored (local-disk adapter; swap for S3 in `server/services/files.ts`) |
| `MAIL_FROM`, `AZURE_*` or `SMTP_*` | E-mail sending (leave / work-from-home applied and decided, and more). Without them, e-mails are printed to the server log. `MAIL_TO_OVERRIDE` sends all mail to one real inbox for demos |
| `SHOW_RESET_LINK` | `1` shows the password-reset link on screen (prototype only; otherwise it goes to the server log as an e-mail placeholder) |

## Demo accounts

Password for every account: **`Nexora@2026`**

| Role | Email | What to try |
|---|---|---|
| Employee | `priya.raman@nexora.example` | Dashboard, apply leave, raise an IT ticket, payslips |
| Manager | `arjun.krishnan@nexora.example` | Approvals, team attendance, team leave calendar |
| HR Admin | `kavya.menon@nexora.example` | Employees, announcements, policies, leave policy, HR queue, audit log |
| IT Admin | `vikram.shetty@nexora.example` | IT service desk, assets, knowledge base, ticket metrics |
| Super Admin | `admin@nexora.example` | Everything, plus roles and system settings |

`nandini.balaji@nexora.example` has not finished first-time setup, so signing in as her shows the onboarding screen.

## Deploy (Render, free plan)

The repository has a `Dockerfile`. On start it applies the schema and, if the database is empty, loads the demo data. Set `DATABASE_URL`, `AUTH_SECRET` and `APP_URL`.

## Scripts

`npm run dev` · `npm run build` · `npm run db:push` · `npm run db:seed` · `npm run db:reset` · `npm run typecheck`

See [`HANDOVER.md`](./HANDOVER.md) for the architecture, data model, security model and the next steps for real integrations.

## Attendance machines

Admin → **Attendance devices** registers a fingerprint / face / card / QR machine. Three ways in: the machine pushes (ZKTeco/eSSL "ADMS" cloud setting), any system posts to `POST /api/devices/punches` with the machine key, or the bridge program in `scripts/device-bridge` reads a machine on the office network. The first punch of the day is the check-in and the last is the check-out. The machine's user ID must equal the employee code (for example `NX1001`).
