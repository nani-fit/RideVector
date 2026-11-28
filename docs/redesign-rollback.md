# Classic interface and preserved versions

RideVector keeps the original Classic appearance across all pages. The optional Refreshed interface, its assets and appearance switch have been removed at the owner’s request. Existing `experience` URL parameters and `ridevector-experience` local storage values are ignored; no private account or layout preference needs changing.

The existing `workspace-ui.js` continues to provide section arrangement, saved orders, restore defaults and the first-sign-in guide. Sign-up/authentication flows, multisport Training, calendar improvements and Google Calendar setup remain intact.

The working preview branch retains its existing name `feat/refreshed-interface` so its Vercel URL and registered Google OAuth callback do not change. Its name no longer describes an alternative visual design. Production follows `main` through the existing GitHub/Vercel integration.

The annotated tag `ridevector-classic-2026-11-28` preserves production baseline `28c2f661e2b1da55f05455847dff84de701b838a`. The discarded visual experiment remains in Git history (commit `5eecdd0` and PR #5 history), so no shared history was reset.

For deployment rollback, redeploy a known Vercel deployment or revert the relevant changes through a new pull request. Do not force-reset shared history or revert earlier training/workspace database migrations. The Classic interface restoration needs no database migration. Additive Google Calendar connection tables can remain if rolling back its UI; see [Google Calendar setup](google-calendar-setup.md).
