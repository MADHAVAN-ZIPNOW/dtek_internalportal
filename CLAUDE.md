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
