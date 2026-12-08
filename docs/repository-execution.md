# Repository intelligence and Codex execution

Apply the FOS-007 migration to a dedicated test database before enabling integrations. Existing project journals and assessments remain readable. No credentials are stored by the integration tables. The server-side Supabase secret is required for provenance writes, provider health, and the execution queue. Founder sessions can read only their own rows.

## GitHub

Create an expiring fine-grained personal access token for the selected repositories. Grant read access to Metadata, Contents, Pull requests, and Actions. Organization approval may be required. Set the token as `FOS_GITHUB_TOKEN` in the server-only environment, restart FounderOS, and use **Verify GitHub**. Successful authentication and listing are tracked separately from per-repository access to files, pull requests and CI. [GitHub token guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

Browse authorized repositories or enter an owner/repository and branch in an existing project. Public repositories can be linked and synchronized without a token, subject to GitHub rate limits. A sync pins a commit, records up to 200 safe paths, and saves up to ten text excerpts with immutable file, revision and line references. Selected files are size-limited and screened for credential-like content. Keep secrets out of tracked files even when a path looks safe. The displayed Actions results are GitHub workflow records. They do not imply that unobserved runtime behavior passed. Disconnecting preserves already saved journal entries.

New assessments use the fixed FOS-007 v1 category weights for their expert profile. Unknown or unverified findings do not contribute to the numeric score. Source and CI evidence can support a finding but do not automatically verify a rating. GO requires all mandatory categories verified. P0 or P1 findings require NO-GO. New reviews include relevant evidence from the current repository snapshot and do not execute its contents.

## Codex

Set `FOS_CODEX_ENABLE=true`, an absolute native `FOS_CODEX_EXECUTABLE`, and `FOS_CODEX_WORKSPACES`, a JSON object mapping short labels to absolute, explicitly authorized Git roots. For example, use `FOS_CODEX_WORKSPACES='{"project":"C:/work/project"}'` on Windows. Build and start FounderOS with the same profile the worker uses. For WSL, use absolute Linux paths and a local Codex binary for that environment. If the project has a GitHub link, the local origin must match it.

Verify the local ChatGPT login without running a model:

```powershell
npm run codex:worker -- --env .env.local --verify
```

After the founder approves a ticket and the execution budget, run the worker independently of the browser:

```powershell
npm run codex:worker -- --env .env.local --watch --budget 1
```

The worker claims each queue entry once. It reads bounded committed text from the approved checkout, passes only that data and the ticket to `codex exec`, and runs from a temporary directory with a read-only sandbox, no shell or app tools, and no user configuration or inherited provider tokens. It records the session identifier, observed commit, result and the reported status of the ticket’s verification commands. The worker requires every criterion to remain unverified and reports commands as not run. A successful report is associated with the ticket in the existing completion journal. Ephemeral CLI sessions cannot be resumed. [Codex non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode)

For implementation mode, apply `20261208023058_codex_implementation.sql` and set `FOS_CODEX_IMPLEMENTATION=true` in both the app and local worker profiles. The separate approval form lists the exact ticket commands and requires approval of the isolated changes and checks. Planning uses the existing read-only approval. A ticket can have one execution.

The model proposes bounded source replacements. The worker builds a disposable tree from the authorized checkout's committed HEAD, projects regular UTF-8 source without Git metadata, excludes credential-like contents and paths, and applies the proposed replacements through Codex App Server. On Windows it requests the explicit MXC implementation under managed requirements. Each sandbox checks that it can access its working directory, that the outside canary is unreadable and unwritable, and that the loopback canary is unreachable. The worker then executes the approved direct Node commands in a read-only sandbox. Approved forms are `node --test relative/file.cjs` and `node --check relative/file.js` (also `.mjs`). The worker supplies fixed argument vectors. Package scripts, dependencies outside the committed projection, and tests that need network or filesystem writes need a separate verified workflow.

The journal records the observed base commit, modified files, diff, command output, and exit codes. An unsuccessful verification retains its evidence and marks the run failed. All acceptance criteria remain subject to founder review. Review and apply the diff manually in the intended checkout. An interrupted job remains running for operator review, and the worker does not automatically redispatch it. [Codex permissions](https://learn.chatgpt.com/docs/permissions) [Windows MXC compatibility](https://learn.chatgpt.com/docs/windows/windows-sandbox#mxc-compatibility)

OpenAI verification reads model metadata without performing inference. GitHub, Codex, and OpenAI status reflects the last verified check and timestamp. A successful authentication check does not guarantee future execution or spare capacity.

## Verification record

Lint, strict TypeScript checks, the production build, all 56 unit tests, and all eight Playwright scenarios passed. The browser suite synchronized the public GitHub repository `octocat/Hello-World` on `master`, retained its source evidence after disconnect, and exercised the offline assessment and ticket workflow. The five migrations and four database assertion suites passed on a disposable PostgreSQL cluster. The installed Codex CLI authenticated through ChatGPT and the worker saved that verification in disposable Supabase. No Codex ticket was dispatched and no live OpenAI inference ran. Private GitHub access still requires a configured fine-grained token. The original development and hosted Flowteam databases did not receive the FOS-007 migration.

## Personal activation check

The FounderOS browser approved one disposable read-only ticket. The first worker attempt failed before contacting Codex because the service role could not read the journal. The claimed-ticket RPC fixes that path without adding a journal table grant. The new assertions verify that queued, completed, and foreign-owned jobs cannot disclose a ticket through the RPC.

Codex CLI 0.174.0 completed one authorized live planning run in about 13 seconds. Session `01a24de0-8303-7993-a800-b37d9c89625a` inspected committed FounderOS revision `45f8e926ed3bb83e5aa0a33e7569069a55b83940`. The worker saved the structured outcome against the source ticket, the browser rendered the completion, and the duplicate insert was denied. The acceptance criterion remained unverified and the disposable fixture was deleted.

The GitHub connector accessed three private repositories and read a README excerpt from committed PuzzleFlow revision `8df416b1540d2f93fc19e7bfe21b765dd5543422`. FounderOS still needs its own repository-scoped token to link and synchronize a private project. The existing OpenAI credential returned HTTP 401 on Luna and Sol metadata checks. No OpenAI inference ran.

The installed Codex CLI supports a workspace-write sandbox and App Server interruption. The Windows MXC sandbox ran a fixed read-only probe. The host rejected a separate protected-write diagnostic before execution, so protected writes, isolated diffs, controlled test execution, and cancellation remain unverified. The FounderOS worker stays read-only and the manual approval workflow is available for implementation.

The invalid-workspace check ended before inference, persisted a failed job with no session or completion, and returned process exit 1. A fresh build, 56 unit tests, eight Playwright scenarios, and four PostgreSQL assertion suites across six migrations passed. Both disposable smoke accounts were removed.

## FOS-008 hosted PuzzleFlow acceptance

Applied the repository-execution and claimed-ticket migrations to the authorized loopback and hosted Flowteam databases. Hosted migration history matches all six repository versions. All three new public tables have row-level security.

The app verified the saved GitHub credential and linked the real private PuzzleFlow project on its default branch, `main`. It synchronized 10 file excerpts and 114 safe paths at `8df416b1540d2f93fc19e7bfe21b765dd5543422`, with pull requests and Actions data available. Disconnect removed the link while preserving evidence. The project was linked and synchronized again at the same commit.

OpenAI model metadata accepted the saved credential for Luna and Sol. Luna used 138 input and 74 output tokens at an estimated USD 0.000051, but its report was rejected before persistence. The response reader now separates final assistant text from commentary and reasoning. That correction has regression coverage. Sol returned HTTP 429 on the diagnostic retry, with zero metered usage. No further Luna request was sent. The temporary seven-cent acceptance budget was removed after verification.

The manually imported offline assessment cited the private Studio manifest and observed dependency graph Actions evidence. The scorecard used the seven fixed senior engineering categories and marked release test coverage unverified. The highest-priority finding became a real PuzzleFlow ticket. Founder-approved Codex session `01a24e65-5ad5-70a3-b337-f2d7e02ca0bf` observed the pinned commit and imported its structured planning outcome into the source ticket journal. Acceptance remains unverified until the Studio test output and exit status are attached. The isolated acceptance checkout was removed.

The installed Windows App Server reported sandbox readiness as ready. The native scratch-only write checks did not produce a file in either profile, and the earlier protected-path diagnostic was rejected before execution. No policy or sandbox settings changed. The worker remains read-only.

Lint, strict type checking, a production build, 57 unit tests, and eight Playwright scenarios passed. The hosted-profile app was restarted on loopback port 3001 with the validated GitHub token and paid requests disabled. Hosted Auth still reports public signup enabled and anonymous sign-ins disabled.

### Final acceptance continuation

One live Luna attempt reached the provider and recorded 138 input tokens, 71 output tokens, and an estimated USD 0.000050. FounderOS rejected the returned report during validation, so live structured output remains blocked. The temporary smoke-test budget was removed after the run. Both model metadata endpoints returned HTTP 200, while the two earlier Sol requests returned HTTP 429 without token usage. The earlier records lack a provider error code to classify the rejection and a request ID to trace it. New 429 records include recognized error codes and the provider request ID when available.

In a clean PuzzleFlow checkout at `8df416b1540d2f93fc19e7bfe21b765dd5543422`, `npm --prefix studio test` passed 33 tests in 5 files and exited 0. The revision has no tracked Studio lockfile, so dependencies were installed without generating one and with lifecycle scripts disabled. The command output and exit status are attached to ticket `18d6738f-268b-4798-b253-369170e8dfd6` in completion `12ecffd9-0d4a-44ba-a4d9-9c6e0c4026e0`.

Codex CLI 0.174.0 reported Windows sandbox readiness as ready. Its App Server blocked a fixed scratch write under `readOnly` and allowed it under `workspaceWrite` when the scratch directory was the only writable root. Managed protected paths and the FounderOS implementation worker remain outside this verification. The worker continues to use its read-only profile.

Hosted Auth returned `disable_signup: false` and `anonymous_users: false`. In the Flowteam dashboard, open **Authentication → Sign In / Providers**, turn off **Allow new users to sign up**, and save. Confirm that the Auth settings endpoint then reports `disable_signup: true`.

Lint, strict type checking, the production build, 59 unit tests, and all 8 Playwright scenarios passed. The browser suite used the disposable loopback database. Its engineering workflow test now retries the specific Auth deletion error caused by an observed teardown deadlock. The final suite exited 0 and left no founder fixture.

### Bounded Luna retest

The founder authorized one additional Luna Responses request capped at USD 0.002. With the smoke prompt explicitly naming all four report fields, OpenAI returned HTTP 200 and completed the strict JSON-schema response. FounderOS validated, saved, and displayed the expected report. Ledger run `88a9355d-26ab-494f-8102-42e90c287e54` recorded one attempt, 158 input tokens, 47 output tokens, and an estimated USD 0.000040. The temporary one-cent test budget was removed.

The clean PuzzleFlow checkout at `8df416b1540d2f93fc19e7bfe21b765dd5543422` again passed all 33 Studio tests with exit 0. The hosted journal still contains the command output and exit status on the original ticket. Sol model metadata returned HTTP 200 and the cause of the historical generation 429 remains unclassified. Hosted Auth again returned `disable_signup: false` and `anonymous_users: false`.

### Controlled execution acceptance

The live local worker dispatched one approved implementation fixture through the authenticated Codex CLI. Session `01a25360-3bde-72b0-9e55-66f3ace77955` proposed a change to `answer.js` at disposable commit `cb66b93e20218318f223692808432d3988c37539`. The worker applied it in the MXC checkout, ran `node --test answer.test.cjs` with exit 0, and imported the diff and observed results into journal entry `847c64e3-4d14-482d-add1-df08cb8802ab` for run `9eda2bb5-8aee-4d05-8f44-32d4ab455928`. The source checkout retained its existing uncommitted edit. The disposable database fixture was removed after verification.

A separate disposable sandbox run observed both a passing test (exit 0) and an intentional failing test (exit 1). PostgreSQL assertions verified that failed implementation evidence is journaled and that normal authenticated sessions cannot insert queue entries. The targeted Playwright scenario verified that implementation queues only after the separate approval checkbox is selected.

Sol's inference gate stays closed until `FOS_SOL_AVAILABLE=true` is explicitly configured after provider verification. Luna and imported assessments remain available through their existing controls. Hosted Auth still reports signup enabled, and the implementation migration has been verified on the disposable database.

### Operational activation

The implementation migration was applied to the local development PostgreSQL database and hosted Flowteam. The repository migration filename matches the hosted migration ledger. Both apps run on loopback with implementation enabled. Their credentials come from ignored profile files. Start them from a current build using the appropriate profile:

```powershell
node --env-file=.env.activation.local --env-file=.env.local node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3000
node --env-file=.env.activation.local --env-file=.env.flowteam.local node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3001
```

Founder sessions reached both Overview pages, and unauthenticated project requests redirected to sign-in. Direct authenticated queue insertion was denied. The separate approval in the running hosted-profile app queued PuzzleFlow ticket `e07cc042-389b-4d7c-862a-ad4a933a637e`. Codex run `0417d4e2-3c13-4755-96f7-68c7c7681ec4` at commit `8df416b1540d2f93fc19e7bfe21b765dd5543422` added only `studio/tests/package-manifest.test.cjs` in its isolated checkout. The worker ran `node --test studio/tests/package-manifest.test.cjs` and observed one pass with exit 0. The running app displayed the reviewed diff and exit code from journal entry `e66218f2-093b-4669-83c0-1e688851bd87`. The original checkout retained its revision and working-tree state.

Luna retains its local budget. The founder chose to leave the hosted budget unset. Sol remains gated in both profiles. The existing manual procedure covers unsupported npm verification.
