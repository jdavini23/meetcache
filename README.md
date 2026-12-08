<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Cache

Cache is a passwordless AI parenting coach that retains a parent-provided child context. The landing page lives at `/`; the product lives at `/app`.

## Run Locally

**Prerequisites:** Node.js, a Supabase project, and a Gemini API key.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local` and set every value.
3. Apply the SQL migrations in `supabase/migrations/` to your Supabase project.
4. In Supabase Auth, enable Email sign-in and add `http://localhost:3000/app` plus your production `/app` URL to **Redirect URLs**.
5. Start the API in one terminal: `npm run dev:api`
6. Start Vite in another terminal: `npm run dev`

For production, `npm run build` compiles both the client and API into `dist/`.
Run the combined server with `npm start` (or `npm run preview`). Do not deploy the
Vite static bundle by itself: account and chat actions require the Express API.

## Testing

- `npm test` runs unit, component, and mocked API tests.
- `npm run test:e2e` runs the Chromium browser smoke tests.
- `npm run test:all` runs both suites.

The test suite uses mocked Supabase and Gemini responses, so it does not require local secrets or access to production services.

## Security notes

- `VITE_SUPABASE_*` values are intentionally browser-visible. `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` must only be available to `server.ts`.
- `GEMINI_MODEL` defaults to `gemini-3.6-flash`, so the server model can be updated without changing application code.
- `GEMINI_THINKING_LEVEL` (`minimal`, `low`, `medium` or `high`, default `low`) sets how much Gemini thinks before a chat reply. Less thinking starts replies sooner. Each reply logs a `chat_timing` event with the milliseconds to each step (auth, limits, context, first Gemini chunk, first streamed word, generated, saved), the model and the attempt count, and never message text.
- When Gemini is overloaded (429, 500, 503 or 504 before any text arrives),
  chat retries the primary model twice (after 1s and 2s), then tries
  `GEMINI_FALLBACK_MODEL` once if it is set, all within the generation timeout.
  A streaming attempt that sends nothing within
  `CHAT_FIRST_RESPONSE_TIMEOUT_SECONDS` (default 15) is abandoned, because an
  overloaded model can hang for about 30 seconds before it answers 503; the
  next attempt goes straight to the fallback model when one is set.
  A reply that already started streaming is never restarted. Each retry logs a
  `chat_generation_retry` event; a final overload returns 503 with a "Cache is
  very busy" message.
- Chat generation defaults to 10 attempts per user per 60 seconds. Configure
  `CHAT_RATE_LIMIT_MAX` and `CHAT_RATE_LIMIT_WINDOW_SECONDS` to change that
  durable database-backed limit.
- Each account is also limited to 100 response attempts per UTC day by default.
  Configure `CHAT_DAILY_LIMIT_MAX` to adjust that cost ceiling.
- `/api/chat` streams Gemini replies as server-sent events (`delta`, then one
  `done` with the saved messages, or `error`) when the browser sends
  `Accept: text/event-stream`. Nothing streams until the model's
  `safetyCategory` is `none`, so a flagged reply only ever shows the handoff.
  Instant replies (greetings, saved-context summaries, keyword safety handoffs,
  already-answered retries) still return JSON. Generation is cut off after
  `CHAT_GENERATION_TIMEOUT_SECONDS` (45 by default), below the 60-second
  Vercel function limit, so a stuck reply is marked failed and can be retried.
- Pending requests older than `CHAT_REQUEST_STALE_SECONDS` (90 seconds by
  default) can be reclaimed safely after an interrupted server request.
- The chat endpoint verifies a Supabase access token, reads the caller's profile, and persists messages server-side. Database row-level security keeps browser access scoped to its owner.
- `GET /healthz` is the process liveness endpoint. `GET /readyz` also checks
  Supabase connectivity and returns `503` when Cache cannot safely serve chat.
- Authenticated parents can download a versioned JSON export at
  `GET /api/account/export`, or permanently delete their account at
  `DELETE /api/account`. Account deletion revokes refresh sessions before
  deleting the Supabase Auth user; the existing foreign-key cascades remove
  application data immediately. Provider backups follow their normal
  retention lifecycle.
- Gemini sees the last 20 messages of a conversation verbatim. Older messages
  reach it through a rolling summary in `conversation_summaries`: once at least
  10 messages have fallen out of that window, the API folds them (up to 40 at a
  time) into the summary after the reply is sent, so it adds no wait for the
  parent. Parents can read their own summary row; only the API writes it, and it
  is included in the account export. `/app` loads the latest 50 messages and
  pages back with "Show earlier messages".
- Parents review, edit, and remove saved memories from the context panel through
  `GET /api/memories`, `PATCH /api/memories/:id`, and `DELETE /api/memories/:id`.
  Edits and removals run through the `update_child_memory` and
  `delete_child_memory` database functions, which check ownership. Each child
  can keep up to 12 memories; at the limit, saving a suggestion returns `409`
  with `code: memory_limit_reached`, and the app links to the memory manager.
- `/app` records an `app_session_started` product event once per browser tab and
  a `memory_use_disclosure_opened` event when a parent expands "Using saved
  context". Events go through `POST /api/product-events`, carry only IDs, and are
  included in the account export. Read the funnel from the Supabase SQL editor
  with `select * from private.cache_funnel;` (per-person detail lives in
  `private.cache_user_activity`). Both views are private to the database owner
  and service role. Add your own test addresses to `private.internal_emails`
  in the SQL editor so the funnel counts only real parents; never commit them
  to a migration.
- Urgent-safety messages are caught in two layers. A keyword detector in
  `src/lib/safety.ts` answers clear emergencies immediately without calling
  Gemini. Every other reply asks Gemini for a required `safetyCategory`; when it
  is not `none`, the generated reply is replaced with the matching handoff and
  a `model_safety_handoff` event is logged. Review those events to find phrasing
  the keyword detector should learn.
- Set `SENTRY_DSN` and `VITE_SENTRY_DSN` to enable sanitized server and browser
  error reporting. Cache removes request bodies, headers, cookies, and user
  data before reporting events. Monitor `/readyz` and create an alert for
  repeated `chat_request_failed`, `readiness_failed`, `safety_handoff`, or
  `model_safety_handoff` events; never add prompts or profile data to operational logs.
