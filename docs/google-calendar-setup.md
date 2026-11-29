# Google Calendar setup

Google Calendar connects a signed-in RideVector account through Google's server-side OAuth consent flow. It uses `https://www.googleapis.com/auth/calendar.app.created` for secondary calendars created by this app and `openid email` for the verified Google email displayed on Connections. It does not sign the rider into RideVector and does not request access to the rider's primary calendar.

## Google Cloud Console

For the current preview, create a testing project (for example **RideVector Preview**) in [Google Cloud Console](https://console.cloud.google.com/). Google requires separate testing and production projects; prepare **RideVector** production separately when ready to launch.

1. Enable **Google Calendar API** under APIs & Services → Library.
2. Open **Google Auth Platform → Branding** (Get started for a new project). Set the application name, user support email and developer contact email. Review and accept Google's required developer terms yourself.
3. Under **Audience**, choose **External**, leave the preview in Testing, and add your own Google email under **Test users**. Only listed test accounts can authorize while Testing. Google test-mode refresh tokens can expire after seven days; reconnect when requested.
4. Under **Data Access → Add or remove scopes**, add `https://www.googleapis.com/auth/calendar.app.created`, `openid` and `https://www.googleapis.com/auth/userinfo.email`. If a scope is missing from the picker, enter it manually and save.
5. Under **Clients → Create client**, choose **Web application**. Add the exact redirect URI below. JavaScript origins are not required by this server-side flow. Do not use the Supabase Auth callback URI for this calendar connection.
6. Copy the client ID and secret into Vercel's environment settings, not chat or source files.

Preview redirect URI:

```text
https://cyclingdata-git-feat-refreshed-interface-ty-s-adventure.vercel.app/api/google-calendar/callback
```

Production project/client redirect URI (when ready):

```text
https://ridevector.app/api/google-calendar/callback
```

Production also needs accurate application links (home `https://ridevector.app/`, privacy `https://ridevector.app/privacy`), authorized domain `ridevector.app`, and any branding/domain verification Google requests. Review Google's publishing requirements before changing Audience to Production. Do not put preview/test URLs in the production OAuth client.

## Vercel settings

Use the existing **cyclingdata** Vercel project, under Settings → Environment Variables. For the preview, select **Preview**, ideally scoped to branch `feat/refreshed-interface`:

| Name | Value |
| --- | --- |
| `GOOGLE_CALENDAR_CLIENT_ID` | Google preview Web application's client ID |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | That client's secret; server only |
| `GOOGLE_CALENDAR_TOKEN_KEY` | A stable random 32-byte key encoded as 64 hex characters; server only |
| `GOOGLE_CALENDAR_ORIGIN` | `https://cyclingdata-git-feat-refreshed-interface-ty-s-adventure.vercel.app` |

Generate the token encryption key on your own trusted computer:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep the value private and stable; changing it makes existing Google tokens unreadable. Do not use a public environment-variable prefix. Vercel already supplies the Supabase server configuration; preserve it. After saving variables, redeploy the branch preview because existing deployments do not acquire changed values automatically.

For Production later, use the production project's client ID/secret and `GOOGLE_CALENDAR_ORIGIN=https://ridevector.app`. Use a separate stable token key for a separate database; if Preview and Production share this database, disconnect the preview connection before reconnecting with the production client. The current schema deliberately holds one Google Calendar connection per RideVector account, not one per deployment. Use a separate Supabase development project for complete environment isolation.

## Database and behavior

Migration `20261128215259_private_google_calendar_connections.sql` creates two server-only tables with RLS and no anonymous/authenticated grants. Tokens use AES-256-GCM with the RideVector account ID as authenticated associated data. OAuth state is single-use, browser-cookie bound, expires after ten minutes and uses PKCE. Connect, reconnect, sync and disconnect mutations use an account lease; disconnect invalidates pending OAuth attempts. No credentials are stored in browser storage or Auth metadata.

After configuration, sign in to RideVector and open **Connections → Google Calendar → Sign in with Google**. Choose your Google test account and grant the requested permission. On return, Connections displays the Google email if it was shared. For earlier connections, choose **Confirm Google account** and select the account that manages the existing RideVector calendar. Then choose **Sync now** when you want to send updates. The first sync creates **RideVector training** in that Google account, then sends saved plans and races as all-day private entries. Check the correct Google account under Other calendars/My calendars if it is not immediately visible. The Open Google Calendar shortcut opens Google's default signed-in account; switch accounts there if necessary.

Google and Apple export saved plan and race titles, dates, target minutes and completion status as all-day entries. Turn on **Include recorded workouts** in **Connections → Calendar sync settings** to add cycling and other workouts to both exports. Workout entries share titles, sports, start times and recorded durations. The setting starts off, including for existing subscriptions. Changing it takes effect after the next Google sync or Apple refresh. GPS, sensor data and personal notes stay in RideVector. Edits in Google are not imported; future sync overwrites changes to RideVector-managed entries. Archived/deleted/skipped source entries are removed on the next sync. Unrelated Google events are left alone. IDs are stable, so retries update entries instead of duplicating them. Keep RideVector open during a large sync so it can continue through each batch. Choose Sync now again if it pauses.

Disconnect revokes the grant and removes stored tokens but retains the Google calendar and its entries. Reconnect intentionally creates a new calendar on first sync, allowing a different Google account to be chosen safely. Remove an old calendar yourself in Google if no longer needed. If revocation cannot be confirmed, remove RideVector from your Google Account's third-party connections. Revoking this dedicated Google OAuth client's grant does not affect Apple subscriptions, Strava or Wahoo.

## Troubleshooting

- **Setup pending:** missing client ID/secret or a token key that is not exactly 64 hexadecimal characters. Save all four preview variables and redeploy.
- **redirect_uri_mismatch:** verify the complete preview callback above in Google's Web client, and the matching origin in Vercel, with no trailing slash.
- **Access blocked / testing:** add the exact account selected in Google's chooser under Audience → Test users; Workspace admins may impose additional restrictions.
- **Sign-in expired:** restart from RideVector in the same browser. Starting another authorization or disconnecting invalidates earlier flows.
- **Google Calendar unavailable / API disabled:** enable Calendar API in the project that owns this exact client.
- **Reconnect requested:** Google grant or test-mode refresh token may have expired. Disconnect and sign in again.
- **Calendar removed:** disconnect and reconnect to create a new calendar. The integration does not write to a guessed or replacement primary calendar.

References: [Google consent setup](https://developers.google.com/workspace/guides/configure-oauth-consent), [Web server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth), [Testing and production projects](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance).

The migration was applied to the existing project as version `20261128215259`. Transaction-rollback checks passed for server reads/writes and browser-role denial on both tables; synthetic users and credentials were removed by rollback. Security advisors report the intentional RLS-without-policy informational notices for these server-only tables.
