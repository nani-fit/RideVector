# TrainingVector provider sign-in cutover

Reuse the existing provider applications and credentials. The cutover changes only where new authorizations start and return. Existing connections, scopes, encryption keys, workout imports, Google Calendar IDs, and the Strava webhook subscription stay in place.

## Production callback registrations

| Provider | Value to register on the existing application | Rollout value |
| --- | --- | --- |
| Strava | Authorization Callback Domain `train.nanisummit.app` | `strava` |
| Wahoo | `https://train.nanisummit.app/api/wahoo/callback` | `wahoo` |
| WHOOP | `https://train.nanisummit.app/api/whoop/callback` | `whoop` |
| Google Health | `https://train.nanisummit.app/api/google-health/callback` | `google-health` |
| Google Calendar | `https://train.nanisummit.app/api/google-calendar/callback` | `google-calendar` |

For WHOOP and the two Google clients, add the new URI alongside the existing one. Use the existing Google Health pilot client and the existing Google Calendar production client. Keep their legacy `GOOGLE_HEALTH_ORIGIN` and `GOOGLE_CALENDAR_ORIGIN` values unchanged. Register a second URI for Wahoo if its existing application supports one. Strava uses a single callback domain. Leave the webhook URL at `https://cyclingdata.vercel.app/api/strava/webhook`.

## Rollout and rollback

1. Deploy the callback handlers with `TRAININGVECTOR_OAUTH_PROVIDERS` unset. All providers continue to start on their existing host. The new handlers accept unexpired states on the host where they were issued.
2. Register the destination with each provider. For providers allowing just one callback setting, coordinate that change with the next deployment. A sign-in already in progress when the provider switches may need to be restarted.
3. Set `TRAININGVECTOR_OAUTH_PROVIDERS` in the Vercel Production environment to the comma-separated provider values that are ready. Redeploy. Providers not named in that value continue to use their existing host.
4. Exercise an authorized new sign-in or an existing provider's supported reconnect flow and verify that it returns to TrainingVector. Use a test account for any flow that would replace or revoke a real connection. Confirm an existing connection can still read or sync. Check that Strava's existing webhook remains registered.
5. To roll back a provider, remove its rollout value and redeploy. If a single provider callback setting was changed, restore the legacy value in coordination with the deployment. Keep the same credentials and encryption keys in either direction.
