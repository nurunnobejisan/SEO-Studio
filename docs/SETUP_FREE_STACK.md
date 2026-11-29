# Free-stack setup (Vercel Hobby + Supabase Free)

SEO Studio requires durable storage in production. In-memory maps disappear when
Vercel routes the next crawl batch to another serverless instance, which used to
surface as `Crawl run … not found`. These steps use only free tiers.

## Supabase (required for crawl runs, pages, tasks and property profiles)

1. Create a **Supabase Free** project at <https://supabase.com>.
2. Open **SQL Editor** and run every migration in order:
   `supabase/migrations/0001_init.sql`, `0002_task_runs.sql`,
   `0003_site_crawl.sql`, `0004_ai_training.sql`,
   `0005_enterprise_clients.sql`, `0006_durable_storage_indexes.sql`.
3. In **Project Settings → API**, copy the **Project URL** and the
   **service_role** key. Add them to Vercel → Project → Settings → Environment
   Variables for **Production and Preview**:
   - `SUPABASE_URL` — Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` — service_role key (secret; never commit it)
4. Redeploy the Vercel project.
5. Verify with `GET /api/tasks/site-crawl/runs`. The response must include
   `"storage": { "persistent": true, "label": "Supabase (durable)" }`. In local
   development without Supabase, `persistent` is `false` and the Keyword Matrix
   warns that data is not saved.

Production without Supabase now returns HTTP 503 with
`"code": "storage_not_configured"` and this setup message instead of pretending
the pipeline is running. To opt into ephemeral storage deliberately (tests,
local previews), set `ALLOW_EPHEMERAL_STORAGE=true`.

## Environment variables (all free-tier)

| Variable | Where | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Vercel Production + Preview | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel Production + Preview | Durable store access |
| `ALLOW_EPHEMERAL_STORAGE` | Optional, local only | Explicitly allow in-memory stores |
| `GOOGLE_SERVICE_ACCOUNT_B64` | Vercel Production + Preview | Base64 Search Console service-account JSON |
| `PLATFORM_OPERATOR_TOKEN` | Vercel Production + Preview | Operator-console sign-in token |
| `PLATFORM_SESSION_SECRET` | Vercel Production + Preview | HMAC key for signed `cw_session` cookies |
| `GOOGLE_TEMPLATE_DOC_ID_A` | Vercel Production + Preview | Your own Format A keyword-report template Doc ID |

Never put values in `.env.example`; it lists names only, with empty values.

## Operator Console sign-in (free)

Generate two independent random values locally with `openssl rand -hex 32` and
add them to Vercel (Production + Preview) as `PLATFORM_OPERATOR_TOKEN` and
`PLATFORM_SESSION_SECRET`. Redeploy, open `/platform`, paste the operator token
into the sign-in field, and the console will mint a signed `cw_session` cookie.
Without these values the console stays signed out and its protected panels are
hidden — it will not claim that the health endpoint is unreachable. The trained
client roster is also hidden: `GET /api/properties/search` requires the same
operator token or signed `cw_session` cookie, and signed-out users only see
"Add property by URL" plus a sign-in link to `/platform`.

`GET /api/platform/health` is public and read-only; it returns
`{ ok, version, storage, uptimeMs }` with no secrets. On Vercel the platform's
NDJSON state lives in `/tmp`, which is wiped on every cold start, so the badge
reports `storage: "memory"` (ephemeral) until a durable store is configured.
Use Supabase for the application's durable crawl/task data.

## Connect Google Search Console (free)

1. Create a Google Cloud project.
2. Enable the **Google Search Console API** for that project.
3. Create a **service account**, download its JSON key, and base64-encode the
   whole file: `base64 -i service-account.json | tr -d '\n'`.
4. Set the result as `GOOGLE_SERVICE_ACCOUNT_B64` in Vercel (Production +
   Preview) and redeploy.
5. In Search Console → **Settings → Users and permissions**, add the service
   account's `client_email` as a **Restricted user** on **each** client property.
6. Redeploy/retry **Check connection** on the Search Console page.

`GET /api/gsc/status` (operator-protected) reports exactly one of:

- `missing_credentials` — set `GOOGLE_SERVICE_ACCOUNT_B64`.
- `invalid_credentials` — bad JSON or failed token exchange; fix the key.
- `no_access` — add the reported service-account email as a Restricted user.
- `connected` — lists the sites the account can see and the matched property.

Property matching tries `sc-domain:example.com`, then `https://www.example.com/`
(and the bare URL), and uses whichever the account lists.
