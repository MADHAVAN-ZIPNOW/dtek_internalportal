@AGENTS.md

# Using Claude inside this portal (same method as Team-Pulse)

Used today by: Finance > Invoices > AI draft (`server/services/finance/ai-invoice.ts`). Any new AI feature should follow the same rules.

## How it authenticates
- Preferred: **Claude subscription login token** in `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`). The code runs the Claude Code engine through `@anthropic-ai/claude-agent-sdk` (`query()`), exactly like Team-Pulse's `claude_code_service.py`. No API billing.
- Fallback: `ANTHROPIC_API_KEY` (pay per use) with `@anthropic-ai/sdk`. If a key is set it wins.
- `aiConfigured()` is true when either is set. Without both, the UI says "fill by hand" and everything else keeps working.
- The token is a secret: server side only, never logged, never sent to the browser, never committed (`.env` is git-ignored). Errors are redacted before logging.

## Rules for the subscription path (copy `extractViaClaudeCode`)
1. Pass `env: { ...process.env, ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "" }` so billing can never silently switch.
2. No tools: `tools: []`, `allowedTools: []`, `settingSources: []`. The model only reads text and returns data; it must not touch files, shell or network.
3. Force the answer shape with `outputFormat: { type: "json_schema", schema }`, built from the same zod schema used to validate (`z.toJSONSchema`). Re-validate with zod after.
4. Set `maxTurns` small, add an `AbortController` timeout (90 s), and map every failure to a friendly `HttpError(502)`.
5. Put user text inside delimiters and tell the model to ignore instructions inside it (prompt injection). The model never does arithmetic or invents IDs; plain code (`lib/finance/ai-guard.ts`, `gst.ts`) re-checks every value against the user's text.
6. Free-only project: never add paid services. Do not put the token in code, logs, tests or commits.

## Deploy notes
- Render runs the Dockerfile; the SDK ships a Linux `claude` binary through `npm ci` (optional dependency in the lockfile).
- Set `CLAUDE_CODE_OAUTH_TOKEN` in Render > dtek-internalportal > Environment. Changing env or pushing redeploys and wipes `uploads/` (free plan).
- Test locally: set the token in `.env`, leave `ANTHROPIC_API_KEY` empty, draft one invoice, and check extracted values by eye.

## How to deploy via the Render API (no dashboard needed)
- Service: `dtek-internalportal`, id `srv-dc7t5hu7bikc73eubavg`, https://dtek-internalportal.onrender.com. `autoDeploy` is on, so **every push to `main` already deploys**. Use the API to deploy without a push, set env vars, or watch status.
- Key: `RENDER_API_KEY` from this project's `.env` if filled; otherwise from `../Automation/Team-Pulse/.env` (the line is `RENDER_API_KEY =` with a space before `=`, so match with `grep -E '^RENDER_API_KEY *='` and strip quotes/CR/spaces). Only use another project's key/token after the user says so. Never print, log or commit a key or token.
- All calls: `-H "Authorization: Bearer $RK"` against `https://api.render.com/v1`.

```bash
S=srv-dc7t5hu7bikc73eubavg
# list env var NAMES (never values)
curl -s -H "Authorization: Bearer $RK" "https://api.render.com/v1/services/$S/env-vars"
# set or change one env var (write the JSON body to a temp file so the value never shows in the command line or history)
curl -X PUT -H "Authorization: Bearer $RK" -H "Content-Type: application/json" -d @body.json "https://api.render.com/v1/services/$S/env-vars/NAME"   # body: {"value":"..."}
# trigger a deploy (needed after changing an env var; a push deploys by itself)
curl -X POST -H "Authorization: Bearer $RK" -H "Content-Type: application/json" -d '{"clearCache":"do_not_clear"}' "https://api.render.com/v1/services/$S/deploys"
# watch: status goes build_in_progress -> update_in_progress -> live (build_failed / update_failed = problem)
curl -s -H "Authorization: Bearer $RK" "https://api.render.com/v1/services/$S/deploys?limit=1"
```
- Setting an env var does NOT redeploy by itself: trigger a deploy afterwards.
- Every deploy wipes `uploads/` (free plan, no disk) and the site is slow for about a minute. Warn the user before deploying close to a demo.
- A failed build leaves the previous deploy live. Read logs with `GET /v1/logs?ownerId=...&resource=$S` or the dashboard.
- Finish by checking the deploy is `live`, then open `/admin/employees` (expect a 307 to login) and test the feature you changed.

## The Claude assistant (chat panel "Ask Claude" on every portal page)
- Code: `server/services/assistant/` (accounts, store, tools, chat), `app/api/assistant/{chat,status,account}`, `features/assistant/assistant-panel.tsx` (mounted in `app/(portal)/layout.tsx`).
- **Accounts like Team-Pulse:** `SHARED_CLAUDE_TOKENS="Name=sk-ant-...;Name=sk-ant-..."` on the server (plus `CLAUDE_CODE_OAUTH_TOKEN` counts as "Default"). An admin (`settings.manage`) picks the account for everybody in the chat panel; only the NAME is saved (system setting `assistant.account`). Tokens never reach a browser.
- **Read-only, permission-scoped:** the model gets NO built-in tools (no shell/files/web), only the in-process tools in `tools.ts`. Each tool runs as the signed-in person, is offered only if their role allows it, and re-checks inside. Add new tools there, always read-only, always through the existing services.
- The Claude process gets a minimal environment (no DATABASE_URL, AUTH_SECRET or other tokens), a throw-away config folder, a 120 s timeout, and `ASSISTANT_DAILY_LIMIT` questions per person per day.
- Next phase: creating PPT/Word files (Claude returns content, our code builds the file with a library).

## Android app
- Source lives OUTSIDE this repo: `../dtek_portal_android` (Capacitor shell that opens the live portal; has its own README, `release.ps1`, and the signing key, which must be backed up and never committed).
- Download page `public/get-app.html`; APK `public/downloads/dtek-portal.apk`; update info `public/downloads/version.json`. Paths with a dot skip the sign-in check, so these are public on purpose (the APK is only a shell).
- The in-app "Update available" pop-up is `components/layout/app-update.tsx` (mounted in `app/(portal)/layout.tsx`); it only appears inside the app. Portal changes never need a new APK; only shell changes do. To publish one: run `release.ps1` in the Android folder, then commit and push `public/downloads`.
