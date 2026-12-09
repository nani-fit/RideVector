# RideVector contribution instructions

## Scope and architecture

RideVector is the current implementation source for the cycling, Strava, Supabase identity, and server-side OAuth/provider code. Its present standalone behavior may continue temporarily; that does not mean the Nani Summit migration is complete or shipped.

The target is one `nanisummit.app` shell with RideVector, RunVector, and ActivityVector as segmented views sharing:

- one Nani Summit account and session;
- the existing Supabase ownership and row-level-security model;
- one Strava app/client ID;
- one Strava callback and webhook endpoint; and
- one server-only provider-token and connection-state store.

Do not create or configure separate Strava app IDs, client credentials, callbacks, webhook subscriptions, or token stores for RunVector or ActivityVector. Do not describe segmented views, shared identity, or provider unification as shipped until the implementation and production validation prove it. Consult the private `nani-fit/nani-context` repository for cross-repository decisions and the latest migration plan when access is available; never copy secrets or private account data into this repository.

## Security and deployment boundaries

- Preserve the existing GitHub/Vercel deployment and Supabase ownership model. Do not move this application to another hosting platform as part of a page edit.
- Keep provider credentials, OAuth state, refresh/access tokens, service-role keys, webhook secrets, and private account or provider data server-only. Never place them in `public/`, client bundles, logs, release notes, documentation, shell history, or public environment variables.
- Derive identity from a validated Supabase session or consumed server-bound OAuth state. Never trust caller-supplied user IDs for authorization.
- Preserve ownership-scoped reads/writes and RLS. Browser roles must not gain access to provider-token or connection-state tables.
- OAuth changes must retain expiring, single-use, browser-bound state; validate granted scopes, callback origins, token refresh, disconnect/revocation, and cross-account isolation.
- Keep account and API responses out of the service-worker cache. Cache only the explicit public offline allowlist.
- Do not log OAuth codes, state values, credentials, tokens, private provider responses, or private rider data.

## Cursor and Codex

Work is assigned per task, not per app. The operating rules, the status board, and cross-repository decisions live in the private `nani-fit/nani-context` repository: `WORKFLOW.md`, `STATUS.md`, and `DECISIONS.md`. Read those before editing. If that repository cannot be read, stop and ask for access before making a cross-repository decision.

Start only from an issue with exactly one of `agent:cursor` or `agent:codex`. That label names the agent who implements, on a `cursor/` or `codex/` branch, in one pull request that uses this repository's template. The other agent reviews only when asked, and only by commenting on the pull request. Do not push to the other agent's branch. The repository owner merges and deploys unless the issue says otherwise.

Update `nani-context` `STATUS.md` when the task changes a fact the next agent needs across repositories. A routine fix can stay in the pull request body.

## Cloud-agent baton

Before implementation, read this file, the relevant product docs, and the applicable private `nani-fit/nani-context` guidance. Inspect the branch diff and tests rather than assuming an earlier agent's work is complete or deployed.

At every handoff, state:

1. the user-visible objective and whether it is current behavior or target architecture;
2. files changed, tests/builds run, and their results;
3. unresolved decisions, deployment/configuration steps, and any unverified provider behavior; and
4. the next safe action.

A baton may use a compact repo-local `HANDOFF.md`, but it must contain no secrets, private account data, or absolute paths. Do not overwrite another agent's uncommitted work or treat undocumented provider configuration as available. Never use a proposed architecture, pending approval, or unverified preview as evidence that a feature shipped.

## Release notes are part of every product update

When adding or changing a user-facing feature, behavior, fix, integration, or product UI, update the public release notes in the same change. This is a standing requirement.

1. Add a dated entry to `public/releases.json`, newest first, or extend the newest entry when continuing the same release. Keep existing release IDs stable because readers can link to them. The journal groups entries with the same date into one daily update; extend that day's overview when needed, and preserve old direct-link aliases.
2. Describe concrete rider-facing behavior with `new`, `improved`, or `fixed`. Include relevant limits or availability. Never present a pending provider approval, unbuilt companion, development-only feature, or target Nani Summit architecture as shipped.
3. Use the user's America/New_York calendar date for publication. Do not invent semantic versions or retrospective dates. The existing history is based on verified repository commits.
4. Run `node scripts/build-releases.mjs` and include the generated `public/releases.html`.
5. Run `node scripts/build-pwa.mjs` after generating release notes and include `public/sw.js`. Verify with `node scripts/build-pwa.mjs --check`. The worker version must change with public assets, and only the explicit public offline allowlist may be cached.
6. Run `node scripts/check-release-notes.mjs` and the appropriate tests. Where Git history is available, also run `node scripts/check-release-notes.mjs --base <base-sha> --head HEAD`.
7. Keep dashboard links to `/releases` working and preserve light/dark themes, keyboard navigation, mobile layouts, and reduced-motion behavior.

Follow `docs/release-process.md` for the schema and checks. The build creates a static readable journal; JavaScript adds search, filters, direct-link sharing, and illustrative demos. Update the workshop section only when a previously pending feature actually ships.

## Implementation and validation

Make focused changes and use existing patterns. Run the smallest relevant test or build, escalating to the full checks when required. Preserve accessible names, focus order, keyboard and screen-reader behavior, responsive layouts, and reduced-motion behavior. Product demos must use labeled sample data, avoid mutating rider accounts, and keep real provider authorization in authenticated server flows.

For database or provider work, test ownership isolation, anonymous denial, OAuth failure/expiry paths, scope handling, replay prevention, token refresh, rate limits, and disconnect behavior with synthetic data or consenting real riders as applicable. Report live-provider validation that was not performed instead of implying end-to-end completion.
