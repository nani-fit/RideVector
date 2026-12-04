# Google Health invitation-only pilot

Invited RideVector users can connect Google Health at `https://ridevector.app` and import cycling and other workout summaries from Fitbit, Pixel Watch, and compatible sources. Each request imports up to 25 workouts from a 90-day window. Riders can request older pages, reconnect, or disconnect and remove their Google Health imports. Health imports stay in RideVector and are excluded from Apple and Google Calendar exports.

## Google Cloud setup

1. Use a dedicated Google Cloud project for the Google Health pilot. Keep Google Auth Platform's audience **External** and publishing status **Testing**. This OAuth testing status applies to the Google connection. The RideVector website can use its live production domain. Keep existing Google Calendar OAuth settings separate.
2. Enable the **Google Health API** and add only the `https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly` scope in **Data Access**.
3. In **Clients**, create a **Web application** OAuth client. Register `https://ridevector.app/api/google-health/callback` as the exact authorized redirect URI. Use a separate test OAuth project and exact preview callback for any staging environment.
4. Provide the OAuth client settings through Vercel **Production**, using the configuration below.

Google caps unverified test projects at 100 test users. Google testing grants can expire after seven days, at which point the rider should use **Reconnect Google Health**. Keep public access to this connection disabled until Google verifies the restricted scope. [Google Health setup](https://developers.google.com/health/setup), [App verification](https://developers.google.com/health/app-verification)

## RideVector deployment

Apply both Google Health migrations to the Supabase project for the target environment. Production uses the existing RideVector database. Use a separate Supabase project and encryption key for preview testing with real Google accounts. Configure these server-side variables in **Vercel → Project Settings → Environment Variables → Production**:

| Variable | Value |
| --- | --- |
| `GOOGLE_HEALTH_ORIGIN` | `https://ridevector.app` |
| `GOOGLE_HEALTH_CLIENT_ID` | Dedicated Google Health pilot OAuth client ID |
| `GOOGLE_HEALTH_CLIENT_SECRET` | Dedicated OAuth client secret |
| `GOOGLE_HEALTH_TOKEN_KEY` | Independent 32-byte random secret encoded as 64 hexadecimal characters |

Store credentials only in Vercel. Deploy after applying the migrations and configuring the variables. Without valid settings, Google Health stays hidden. The production API only accepts the canonical RideVector origin for this configuration.

## Invite or remove a rider

1. Have the rider create their regular RideVector account.
2. In **Google Auth Platform → Audience → Test users → Add users**, add the Google email they use for Google Health.
3. In the production Supabase project, add their RideVector user ID to `google_health_invites`. The RideVector sign-in email can differ from the Google Health email. For example, run this query in the Supabase SQL Editor with the rider's actual RideVector sign-in address and verify that it returns a user ID:

```sql
insert into public.google_health_invites (user_id)
select id
from auth.users
where lower(email) = lower('rider@example.com')
on conflict (user_id) do nothing
returning user_id;
```

4. Ask the rider to sign in at RideVector and open **Connections → Google Health**. They can now consent and import. Inviting the next rider requires the same two allowlist updates and takes effect without a deployment.

To remove a rider, delete their row from `google_health_invites` by user ID and remove their Google email from the Google test-user list. RideVector immediately blocks subsequent connection and import requests. A connected rider can still disconnect and remove their previously saved Google Health imports. Removing an invite alone does not delete activity data.

Verify with one invited and one uninvited RideVector account. For the invited account, authorize, import a completed ride or run, check that a repeat import does not duplicate it, then remove the invite and check that importing is blocked while disconnect still works. Confirm the uninvited account has no Google Health connection card and that direct API requests to connect or import are rejected.

## Cycling import and Overview reliability

Cycling summaries can omit distance. Import preserves their recorded time with `distance_m = null` and does not infer indoor status. Migration `20261204011449_google_health_optional_ride_distance.sql` was applied before this fix; it permits this only for server-managed Google Health rides and retains positive-duration and existing client/source constraints. Live transaction-rollback tests verified the new records, unchanged manual-ride constraints, owner reads, cross-account/anonymous denial and rejection of client-spoofed provider writes. No real rider workouts were read or modified during validation.

Google timestamp and duration comparisons retain nanosecond precision before rounding stored duration to whole seconds. Per-page responses now return aggregate skip reasons for missing identity/type, invalid time, invalid duration, out-of-window entries and duplicates; these diagnostics contain no workout identifiers or content. Successful imports establish the connected Overview state even when zero records are imported. A temporary status failure preserves a connection already confirmed for the same account; resetting accounts clears it. Connection metadata loads independently of rider settings and coaching so those failures do not suppress the card. Imported history failures are visible rather than left indefinitely loading.

For a previously skipped import, reload RideVector and choose **Import recent workouts** again. Existing source identities are stable, so retries update instead of duplicating records. Reconnecting is unnecessary for this parsing fix unless the authorization itself expired. The home card still summarizes only the last seven local days, while the importer covers the last 90 days.

Validation: Node Google Health suites and the optional `python tests/google-health.browser.py` regression (requires Python Playwright and Chromium; set `RIDEVECTOR_CHROMIUM` for another executable). The browser suite uses synthetic accounts and checks home-card availability despite settings errors, missing-distance rides, explicit skip feedback, transient status failures, phone/tablet layouts, dark mode and account switching.
