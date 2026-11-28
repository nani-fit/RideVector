# Refreshed interface preview and rollback

The preview is developed on `feat/refreshed-interface`; production stays on `main` until the preview is reviewed and merged through the existing GitHub/Vercel flow.

Open a preview URL with `?experience=refreshed#overview` to enable the new interface. **Use Classic** in the top bar restores the previous layout immediately. **Try Refreshed** enables it again. The preference uses browser-local storage (`ridevector-experience`), like the theme; it does not change account preferences or workout data. With no stored preference, Classic is the default. A URL query parameter takes precedence over local storage.

This change is additive: existing cards, inputs and event handlers are retained. Classic restores moved disclosure contents to their original positions, and unsaved form values remain available. Existing saved section orders are shared between both interfaces. Rearrangement temporarily shows all page sections. The interface redesign itself needs no database migration. The later Google Calendar connection preview uses separate server-only tables; see [Google Calendar setup](google-calendar-setup.md).

## Preserved baseline

The pushed annotated tag `ridevector-classic-2026-11-28` points at the production baseline `28c2f661e2b1da55f05455847dff84de701b838a` (PR #4). It is independent of any later branch updates.

For a complete deployment rollback, redeploy the Vercel deployment associated with that commit, or revert the redesign merge with a new pull request and deploy through the existing integration. Do not force-reset shared history. Reverting the UI does not require dropping the additive Google Calendar tables; do not revert earlier training or workspace migrations.

## Validation

Run `node --test tests/*.test.mjs`, release-note validation and both generated-artifact checks. Browser fixtures cover all six pages, disclosures, ride/workout/plan dialogs, repeated Classic/Refreshed switches, unsaved form preservation, phone/tablet overflow, dark mode and reduced motion. Fixtures use synthetic account data; they do not exercise live provider authorization.
