# Connect WHOOP

WHOOP in Connections shows recent workouts, recovery, and the most recent main sleep from the last seven days. The view reads data on demand and returns at most 25 workouts. It stores encrypted OAuth credentials and short-lived connection state. Recovery, sleep, and workout results stay in the open view and are excluded from saved history, training calculations, and external calendar exports.

1. Create a dedicated app for each Vector site in the [WHOOP Developer Dashboard](https://developer.whoop.com/). Select workout, recovery, and sleep read access. The code requests offline authorization for token refresh.
2. Register the exact production callback for the corresponding app:
   - RideVector: https://ridevector.app/api/whoop/callback
   - ActivityVector: https://activity.ridevector.app/api/whoop/callback
3. Set WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET in each app's Production environment on Vercel. Store the secret as a server-side Secret. The existing Supabase server URL and key must be configured. Deploy after applying the WHOOP connection migration to the corresponding database.
4. In the WHOOP phone app, pair your device and let it sync. Sign in to the Vector app, choose Connections, connect WHOOP, then choose Load WHOOP data. Recent workouts and scored sleep or recovery appear as WHOOP makes them available.
5. Test disconnect. It revokes access on WHOOP and removes the saved credentials. If credentials are rotated, disconnect and connect again so the stored authorization can be recreated.

New developer apps start in WHOOP's Sandbox tier. See [WHOOP app approval](https://developer.whoop.com/docs/developing/app-approval/) before adding a wider audience.
