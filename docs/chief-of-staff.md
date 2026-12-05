# Chief of Staff

The existing Agents page accepts a task type and founder-provided context. Routine, classification, extraction, and summarization use `gpt-6-luna`. Strategy, complex analysis, and executive recommendations use `gpt-6.2-sol`. There is one model decision per submission and no automatic escalation. The server calls Responses with storage disabled and no tools. It validates the response envelope and the report before persisting a concise rationale, recommendations, and proposed actions. A proposal starts pending. Only the signed-in founder can approve or reject it. Approval records a human decision for manual execution.

## Configuration

Keep `FOS_ENABLE_OPENAI=false` for development, CI, and verification. The server also blocks test and CI environments. Live use requires explicit approval, the existing server-side `OPENAI_API_KEY`, a server-only `SUPABASE_SECRET_KEY` from the same Supabase project, the database migration, and a positive workspace budget. The Supabase key gives the server access to ledger RPCs which browser and authenticated roles cannot invoke. Store both secrets in the server environment or a Git-ignored local env file. Preview, staging, and production inherit their own secret configuration.

| Setting | Default |
| --- | --- |
| `OPENAI_DEFAULT_MODEL` | `gpt-6-luna` |
| `OPENAI_STRATEGIC_MODEL` | `gpt-6.2-sol` |
| `FOS_AGENT_INPUT_TOKENS` | 65536 |
| `FOS_AGENT_OUTPUT_TOKENS` | 12288 |
| `FOS_AGENT_TIMEOUT_MS` | 90000 per attempt |
| `FOS_AGENT_RETRIES` | 1, configurable up to 2 and further capped by the founder's maximum iterations |
| `FOS_ROUTINE_INPUT_RATE` / `FOS_ROUTINE_OUTPUT_RATE` | USD 0.10 / 0.50 per million tokens |
| `FOS_STRATEGIC_INPUT_RATE` / `FOS_STRATEGIC_OUTPUT_RATE` | USD 2 / 10 per million tokens |

Set both rates when overriding a model ID. The defaults use standard short-context, uncached rates. At 2,000 input and 500 output tokens, Luna costs an estimated USD 0.00045 and Sol costs USD 0.009. These rates apply to spend reservations and reported token usage. [Luna pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) and [Sol pricing](https://developers.openai.com/api/docs/models/gpt-6.2-sol). Cached usage is conservatively estimated at the uncached input rate.

A database lock on the owner's budget row serializes reservations and finalization. The database checks the per-run limit, UTC monthly limit, and attempt cap before dispatch, and accepts a submission UUID once. A later explicit new request gets a fresh UUID. The input charge estimate uses serialized UTF-8 bytes plus a framing allowance. The provider enforces the output cap. At 2,000 input and 500 output tokens, Standard estimates before cache discounts are USD 0.000450 for Luna and USD 0.009000 for Sol. Expected charges are reserved for one potentially billable attempt. Only explicit HTTP 429 rejection is retried with bounded exponential delay. The server honors Retry-After within a five-second wait ceiling. The built-in Sol model uses high reasoning effort for strategic modes. The built-in Luna model uses low reasoning effort for routine modes. Timeouts, network errors, and ambiguous responses are never retried. Reported usage replaces the reservation when available. Ambiguous failures retain the estimate. The estimates cover this ledger and can differ from provider invoices.

## Verification and remaining risks

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` with live mode disabled. Run both SQL assertion files after applying all migrations to a disposable PostgreSQL database. The test suite uses mocked provider responses and the Playwright server environment disables OpenAI. The browser tests requiring full local Supabase need the loopback URL, publishable key, and admin key in the existing test variables.

A crash between reservation and finalization leaves the ledger in running state and retains the reservation, including across month boundaries. Investigate stale rows against provider usage before reconciling them. The input-token ceiling is an estimate using request size and must be reconciled with provider usage. Confirm model access, actual rates, and the server-side Supabase credential in the intended project before enabling the feature. Production and any live smoke test require separate approval.

### Phase 2 verification record

| Check | Result |
| --- | --- |
| `npm run lint` | Exit 0 |
| `npm run typecheck` | Exit 0 |
| `npm test` | Exit 0, 39 tests passed across 3 files |
| PostgreSQL 18 integration | Bootstrap, all migrations, existing ownership assertions, and Chief of Staff assertions passed with `ON_ERROR_STOP=1` |
| `npm run build` | Exit 0 with live mode off and a dummy credential |
| Browser bundle scan | Neither the dummy credential nor the provider key variable name appeared in `.next/static` |
| `npm run test:e2e` | Exit 0, 1 passed and 5 skipped because disposable Supabase Auth and PostgREST were unavailable |

The existing OpenAI credential was checked for presence only. Verification used mocked provider responses and issued no live OpenAI requests.

### FOS-003 personal-readiness verification

The pricing defaults had used half-price processing rates for Standard requests. The corrected rates feed both preflight reservations and measured usage estimates. The database already converted workspace cents to USD correctly. Its regression now checks that a reservation exactly at the remaining monthly balance succeeds and one microdollar over fails.

| Check | Result |
| --- | --- |
| Lint, type check, production build, Git whitespace check | Exit 0 |
| Unit tests | 41 passed |
| PostgreSQL 16 integration | All migrations, ownership assertions, and Chief of Staff cost and approval assertions passed |
| Playwright with Edge | 7 passed, including the five previously skipped scenarios and the ledger and approval integration test |

Docker Desktop remained in startup. Verification instead used a fresh WSL PostgreSQL 16.15 cluster, Supabase Auth 2.199.0, PostgREST 16.6, and a temporary loopback gateway. The browser fixture used 65-second access tokens and local test credentials. OpenAI stayed disabled. No production or personal data was used.

For daily use, connect an authorized personal development Supabase database, apply the checked-in migrations, and assign the founder account. The project and task workflow can run with OpenAI disabled. Enable the agent only when paid use is authorized and the existing OpenAI key, server-only Supabase key, and positive workspace budget are in place.
