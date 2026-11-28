# RideVector

A private cycling dashboard deployed to https://ridevector.app through the existing Vercel project. Supabase provides email/password authentication and user-owned ride records.

## Release journal

The public release notes live at https://ridevector.app/releases and are linked from the dashboard. They share the app's light/dark theme and include an illustrated timeline, searchable/filterable updates, expandable details, direct links, and interactive examples using sample data. Pending integrations are explicitly separated from shipped releases.

Every product update must include an addition or revision to the newest entry in `public/releases.json`. Follow `AGENTS.md` and `docs/release-process.md`, then regenerate `public/releases.html` with `node scripts/build-releases.mjs`. The Vercel build generates and validates the journal. The release-notes CI workflow checks that product changes also update the latest release entry. This workflow does not alter repository branch-protection rules.

## Features

- Responsive dashboard with a clearly labeled demo before sign-in, weekly distance, elevation gain, riding time, and ride count.
- Five dashboard ranges: Last week (trailing 7 days), Last month (trailing 30 days), Last 90 days, Last 6 months (calendar months), and Year to Date (January 1 through today), using the browser’s local timezone. Totals, adaptive daily/weekly/monthly charts, and recent rides follow the selected range. The weekly goal always uses the current Monday–Sunday week. Full paginated ride loading prevents totals from being limited to the first 500 records.
- FIT, GPX and TCX imports, CSV import (template provided), and manual ride entry. Batch upload accepts up to 100 files, 10 MB each, 50 MB combined and 2,000 rides; each CSV supports up to 1,000 rides. Original files are parsed in the browser. Available route coordinates and sensor samples are stored privately with the ride, subject to ownership-based RLS. FIT accepts recorded cycling sessions and uses device timer duration; GPX duration is elapsed track time; TCX uses lap time. GPS-derived elevation uses a 3-meter noise threshold, so results can differ from device software.
- SHA-256 file identity prevents repeated uploads of identical files.
- Confidently matched source recordings count once in the dashboard, calendar, coach and records. Source rows remain intact so a disconnect does not remove independently uploaded history. Manual rides and uncertain matches remain separate. Connections provides a switch to count and manage every source copy separately.
- Supabase sign-up, email confirmation, sign-in, sign-out, and password reset.
- Strava authorization with expiring single-use state bound to an HttpOnly browser cookie, server-only tokens, refresh, import covering Year to Date and the last six months (up to 500 activities per import), activity webhooks, and disconnect with data removal. Imports are throttled to once per minute.

## Browser configuration

Strava is optional. The demo and account-creation flow prominently offer Continue without Strava; file uploads and manual entry work with a RideVector account alone.

In Vercel → cyclingdata → Environment Variables, add `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` from the Strava API application. Select Production and keep them secret. The Supabase integration supplies `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` (legacy service-role key is a fallback). Secrets must never use a public prefix.

In Strava API settings, use Website `https://ridevector.app` and Authorization Callback Domain `ridevector.app`. The callback is `/api/strava/callback`. A dedicated Strava application is required: the first connection automatically registers `/api/strava/webhook`. Strava controls the application's athlete capacity and API limits.

Supabase's Site URL is `https://ridevector.app`; the redirect allowlist contains `https://ridevector.app/`. Email confirmation remains enabled. Supabase's default mail service can restrict delivery and rate-limit email; configure custom SMTP before a broad public launch.

## Database

`supabase/migrations/001_cyclingdata.sql` records the schema already applied to the connected project. RLS isolates rides and settings by `auth.uid()`. Strava connections, states, and webhook configuration deliberately have no client-access policies and are accessible only to the server service role.

## Deployment

Push changes to `main`; the existing GitHub-connected Vercel project deploys them. This is a static frontend in `public/` with dependency-free Node 22 Vercel functions in `api/`. The browser SDK is pinned to Supabase JS 2.102.0. `vercel.json` selects the public directory and security headers. After changing secrets, redeploy so functions receive them.

## Validation

Run the ride and range tests in `tests/` for metrics, CSV, range boundaries, chart totals, leap years, and year rollover. Browser QA checks the real dashboard and GPX/TCX parsing. Database isolation checks ran inside a rollback transaction, including cross-user insert rejection, anonymous restrictions, and lack of client access to Strava tokens. Strava imports need real app credentials and athlete authorization to test end to end.

Run `node --test tests/*.test.mjs` for the complete JavaScript suite. `tests/imports.test.mjs` covers a synthetic reference-encoded FIT file, sensor/GPS data, corruption rejection, batch limits and partial failures, binary file identity, cross-source matching, owner separation and preservation of uploaded copies. `tests/additional-sources.sql` verifies the new source policies using synthetic users and rolls back its test data.

### Provider expansion and iPhone companion

The `additional_ride_sources` migration allows FIT and Apple Health imports while reserving Garmin/Wahoo identities for server writes. Apply it before deploying the updated importer. The current snapshot has no working Garmin/Wahoo connector or connector credentials; neither provider has approved production access yet. See `docs/provider-integrations.md` for the application status and implementation prerequisites.

`ios/RideVector.xcodeproj` contains a foreground iPhone HealthKit companion. It imports the last 90 days of cycling workouts and available route/HR/power samples into the signed-in RideVector account. It uses read-only Health access, workout UUIDs for idempotency, and an account-bound web bridge without exporting access tokens. See `ios/README.md` for signing, build and device-validation requirements. It is development source, not a compiled or distributed App Store app.

The browser FIT parser is a pinned, locally vendored MIT-licensed `fit-file-parser` 6.2.7 bundle; provenance and licenses are in `public/vendor/fit-file-parser-6.2.7`. Its lazy import does not add a CDN request or send activity files to a third-party parser.

## Ride recordings and imperial units

Distances and goals display in miles, elevation in feet, and speed in mph. Underlying ride measurements remain in meters for accurate conversion; goals use a miles column with existing kilometer goals converted. CSV uploads accept the new miles/feet template and legacy kilometer/meter files.

Click a ride to view its private GPS route on OpenStreetMap, heart-rate and power streams when recorded, speed, elevation profile, distance over elapsed time, and elapsed/moving/stopped time. Strava details load on demand and are cached privately for up to 24 hours; activity-change webhooks invalidate cached recordings. Estimated Strava power and GPS-derived moving time are labeled. New GPX/TCX uploads retain available route and sensor samples; older summary-only uploads cannot recover recordings without the original file.

Charts support pointer inspection and arrow-key sample inspection. Route and graph samples are downsampled to at most 1,200 aligned points. OpenStreetMap receives map-tile requests for the displayed area; route coordinates themselves are drawn locally. Leaflet 1.9.4 is pinned with integrity checks, and visible map attribution is retained.

## Training trends and race planner

The Fitness vs. Fatigue chart follows all five dashboard ranges, preserving daily values when ranges change. It uses recorded duration in minutes as a volume proxy, with exponential responses of 42 days (Fitness) and 7 days (Fatigue), including zero-load rest days. The exact daily update is previous + (daily minutes - previous) * (1 - exp(-1 / response days)). These estimates are not TSS, Strava Fitness, readiness predictions, or intensity measurements. Starting values before the earliest recorded ride are zero; unavailable history can bias estimates downward. All loaded ride history contributes before cropping to the selected range. Pointer and keyboard inspection show both values and that day's recorded duration.

Upcoming races are saved in Supabase races with ownership RLS and no anonymous access. Add, edit, archive, and restore events with date, discipline, optional miles/feet, goal, and personal notes. Upcoming events always appear independently of the ride-date filter; past and archived events have a separate view. Browser-local calendar dates avoid UTC date shifts. Deterministic preparation tips adapt to the discipline, countdown, goal, course elevation, and longest recorded ride in the last 30 days. Free-text notes remain notes. Tips include links to USA Cycling and British Cycling and do not infer readiness from the volume chart. No external AI service receives race or ride data.

Race dates support an optional inclusive end date. Blank end dates preserve single-day events; date ordering is validated in both the client and database. Multi-day events remain on Upcoming races through the final day, with a Day N of M status while underway. Displayed distance and elevation are event totals; preparation tips explain stage planning and label average daily distance as an estimate. Fitness/Fatigue explanations are visible above the graph.

The My Races sidebar tab shares the dashboard race data, forms, archive/restore controls, and preparation tips. Both views refresh after edits.

The canonical public domain is https://ridevector.app. Browser visits to cyclingdata.vercel.app preserve path/query/fragment and redirect to the custom domain. The existing Strava webhook subscription stays at https://cyclingdata.vercel.app/api/strava/webhook to avoid interrupting activity notifications; API routes remain accessible at that host. OAuth callbacks and post-connection redirects use the custom domain. Supabase Site URL and redirect allowlist include the custom domain.

Strava callback failures return fixed, non-sensitive reason codes with actionable browser-session, expired-link, permission, and server-save messages. Logs record only the stage/reason, never OAuth codes, state values, credentials, or tokens. OAuth state/cookie validation stays required; scope parsing accepts comma- or whitespace-separated scopes.

Strava private-activity access is optional. New authorization requests include activity:read and activity:read_all as separate choices. The callback accepts either activity permission and stores the granted scope (preferring the token response when present). Connections shows whether private activities are included. Basic activity:read covers Everyone and Followers activities; Strava excludes Only You activities and privacy-zone data. Declining all activity access still blocks ride imports. Existing full-access connections continue to work.

## Training calendar, weekly recaps, and personal records

The Training tab combines all recorded rides, saved races (on every inclusive stage day), and private planned sessions/rest days. Sessions are stored in training_sessions with indexed user/date access and ownership RLS. Add/edit targets and notes, mark plans completed or skipped, and archive/restore plans. Completion is a planning check-in and never creates a ride or contributes to actual mileage. Month navigation and keyboard date selection use local calendar days, including across daylight-saving changes.

Weekly recaps appear on the dashboard and Training tab. Current-week totals compare the same elapsed weekdays with the prior week; historical completed weeks compare full Monday–Sunday periods. Recaps show recorded distance, climbing, time, rides, riding days, and separately tracked completion of due riding plans. Rest days are excluded from that completion denominator. Personal records cover the longest ride, most single-ride elevation gain, longest recorded duration, and biggest Monday–Sunday mileage week. Records link to ride details or the training calendar. They use all available imported ride history and include indoor/e-bike activities; no power best-effort records are inferred from summary data.

## Race-focused weekly coach

The Coach tab stores private coach_profiles and coach_checkins with ownership RLS; a selected race must belong to the same user. Setup captures experience, 1–6 available riding days, weekly time budget, maximum session length, preferred longer-ride day, a planning pace, and optional recent baseline mileage. The coach uses the preceding four complete weeks including zero-ride weeks unless the user supplies a baseline. It never infers competitiveness from mileage alone.

Weekly drafts use Base, Build, Recovery, Taper, and Race week phases. Numerical progression/reduction defaults are transparent RideVector heuristics, not a clinically or scientifically validated prescription. New/returning riders have no automatic preview growth; returning riders start lower for two weeks. Intermediate/experienced growth is capped at 3%/5% per preview week, for at most four weeks, within budget/session caps. Every fourth coach week reduces volume; the last two pre-race weeks and race week reduce it further. A tired check-in lowers suggestions; a user-edited mileage target takes precedence within the configured time budget. The weekly goal displayed elsewhere remains the user's independent manual goal.

Full-week allocations are calculated before filtering past days. Completed riding (distance and time), committed calendar targets, race days, and existing/archived coach entries prevent additional prescriptions or duplicates. The Add suggestions action saves only remaining proposed sessions/rest days without overwriting any plan; unique (user_id,coach_key) keys make repeated adds idempotent. Existing calendar sessions remain editable and are not silently regenerated after setup/check-in changes. No external AI service receives coaching profiles or check-ins.


### Power and heart-rate zones
Training → Power & heart-rate zones stores a private per-user FTP and optional four heart-rate bpm boundaries in `rider_zones`. Power zones use integer watt starts immediately above 55%, 75%, 90%, 105%, 120%, and 150% of FTP. Heart-rate boundaries are user editable; an optional general max-HR preset fills 60/70/80/90% starts without assuming age or maximum heart rate.
Individual ride details show time-weighted elapsed-recording distributions using current settings, including zero watts and stopped intervals with valid sensor data. Missing values and gaps over 120 seconds are excluded and reported. Data may already be downsampled by the existing telemetry importer, so distributions are estimates; averages alone never generate a distribution. Changes recalculate old rides. Duration-based Fitness/Fatigue remains unchanged; the coach now uses usable cached zone evidence as described below. Private RLS permits only owner select/insert/update. Sensor settings can be disabled by saving blank fields.

### Time, intensity, consistency, and recovery coach
The primary baseline is recorded ride minutes in the previous four complete weeks, including zero weeks. Mileage is a secondary estimate using the rider's planning pace and no longer ends the remaining time budget. User-entered baseline and target minutes adapt to the existing `baseline_miles` and `override_distance_m` fields through planning pace, preserving the existing schema. Legacy overrides are interpreted at the current planning pace; review overrides after a pace change. Calendar limits, archived coach keys, race stage days, no catch-up allocation, and existing plans are preserved.

Consistency shows unique riding days and active weeks. Preview growth pauses below three active weeks in four. Recovery check-ins retain normal/fresh/tired states; missing check-ins explicitly show recovery as unknown. A tired check-in reduces default time and keeps rides easy. Explicit edited time still takes precedence over volume reductions within budget/session caps.

Intensity is deterministic browser-side analysis of already-cached ride recordings from the last seven days, loaded through existing authenticated RLS. No AI service receives sensor data. Measured/unknown-device power with configured FTP is preferred; explicitly estimated power is excluded. Configured HR is a fallback, not an equivalent power score. Coverage must reach 60% of recorded duration for a ride to contribute. Zones 4+ are reported separately from missing evidence; gaps over two minutes remain excluded by `timeInZones`. Opening ride details updates coach evidence without bulk fetching all streams.

RideVector's conservative planning heuristics reduce the current week's default by 15% after a ride with at least 20 classified minutes in zones 4+ ending within 48 hours, or when rolling seven-day time exceeds baseline by 30%. Near-term sessions after the intensity flag remain easy; future preview weeks do not inherit today's 15% cut. These are not validated physiological recovery, injury risk, TSS, or readiness measures. Climbing is displayed as context and does not independently infer intensity. Existing Fitness/Fatigue charts are unchanged. These rules and their data limitations are explained in the coach.


### Apple Calendar subscriptions and adaptive sessions
Training → Calendar sync settings provides a private, revocable iCalendar subscription. Links are disabled until the rider creates one. The feed contains only saved training/race titles, dates, target duration and completion status, not recorded rides, routes, health streams or notes. Events are all-day because the planner has no start-time field. Multi-day race DTEND values are exclusive, event UIDs are stable, and text is escaped/folded by RFC 5545. Apple controls refresh timing; this is one-way sync. Revocation stops future reads but cannot erase a calendar client's existing cache.

Calendar links use a nonce stored in server-managed Auth app_metadata, signed with a domain-separated HMAC using the existing server secret. The feed validates signature before loading fresh server-side revocation state, then scopes every service-role table read to the verified user. Authenticated link management derives identity from the access token, never caller-supplied user IDs or user_metadata. No new database migration, public policy or calendar-service credential is required.

The coach now reduces default targets after missed due sessions or a recorded-volume drop below a manual baseline. It can raise defaults by at most 3% (intermediate) or 5% (experienced) after a more frequent, modestly higher-time week, with adequate history and a normal/fresh check-in; recovery/intensity flags and race phase can block growth. Current-week past scheduled time with neither riding nor a completed-plan check-in is removed from the default goal, instead of becoming catch-up work. Explicit weekly overrides keep precedence.

New coach suggestions use an Adaptive coach draft note. Only those future planned, unarchived sessions can be reconciled automatically, on app loads, ride refresh/import, sensor-detail load, or check-in/setup/calendar changes. Personal edits change the provenance key to a locked key; legacy plans, manual plans, completed/past sessions and archived keys remain protected. Updates use conditional owner/key/status/archive/notes checks against concurrent user edits. Subscription feeds show the resulting saved changes at the client's next refresh. RideVector does not promise background rescheduling while the app is closed.


## Multisport Training

Training now includes a private multisport history with sport/period filters, recorded-time totals, manual non-cycling logging, and FIT imports for running, functional strength, elliptical, walking/hiking, swimming, rowing, yoga/mobility and other workouts. Cycling remains in `rides`; non-cycling summaries use `training_workouts`. Available duration, distance, average heart rate and calories are retained. Missing metrics stay null. Exercise sets/reps/weights and non-cycling route/sensor graphs are not imported. Cycling mileage, weekly recaps, records, calendar and race coach keep their existing ride-only calculations.

**Deployment order:** apply `supabase/migrations/20261128012033_multisport_training.sql` to the existing Supabase project before deploying this branch through the existing GitHub/Vercel flow. It enables ownership RLS, prohibits anonymous access and reserves Strava/Wahoo writes for the server. Authenticated users may write manual/FIT summaries and delete their own source copies. Run provider imports again to backfill non-cycling history within their existing history limits. The migration was applied to the existing production project as version `20261128012033`. Live transaction-rollback checks passed for owner/server writes, account isolation, provider spoof/edit prevention, duration constraints and anonymous denial; synthetic users and recordings were rolled back. No real provider import was triggered by these checks.

Strava imports non-cycling activities through its existing authorization and sync endpoint; webhooks update/reclassify/delete them and disconnect removes both its rides and workouts. Wahoo uses the documented workout-type IDs at https://cloud-api.wahooligan.com/ and imports only completed supported types. Generic Wahoo WORKOUT/CARDIO_CLASS remains Other, since the provider type does not establish functional strength. Motorcycling, transitions, aggregate multisport and unknown IDs are excluded. Wahoo disconnect retains imported records. Garmin direct sync still awaits approval; export completed FIT activities from Garmin and import them in Training. Repeated FIT imports use the file hash plus original session index, keeping mixed-file identities stable.

Training groups measured-distance copies only within the same known sport, using the existing conservative ride matcher with different-source and ownership checks. Time-only and unknown-sport workouts remain separate; no duration-only strength deduplication is inferred. Original recordings remain available; removing the displayed source copy can reveal another copy. Workout summaries and account/API responses are never service-worker cached.

Validation: `node --test tests/*.test.mjs`, release/PWA checks, and browser checks of desktop/mobile Training, manual persistence with a local database stub, filtering and escaped activity names. Live provider persistence and database RLS require the migration and consenting connected accounts.

Weekly training recaps on Overview and Training include a separate **Training workouts** section below the existing cycling recap. It uses the cycling recap's exact selected-week bounds (including the current-week cutoff) and the same source-copy grouping as All your training. Counts, recorded time, active days, calorie totals with recording coverage, sport breakdowns and all individual summary metrics are shown. Missing calories remain unknown; heart-rate averages stay per-workout rather than implying a weekly measurement. Workout load failures are shown explicitly. Saving, importing, removing or resetting workouts refreshes both recap locations. Cycling statistics and comparisons remain unchanged. This uses existing loaded workout data and needs no database migration.

Workout names in All your training and both weekly recap locations open a keyboard-accessible detail dialog with recorded summary metrics and matching recording sources. Cycling names retain the existing ride-detail flow. No extra provider fetch is required. Closing restores focus to the selected name; account resets close and clear private workout details. Non-cycling routes, graphs and exercise sets are not available from the stored summary data.

## Personal workspace and getting started

Overview, Training and Connections support **Arrange sections**. Section handles support mouse/touch dragging, earlier/later buttons and Arrow/Home/End keys. Overview chart cards move individually, while dashboard metric tiles and footer tiles reorder within their rows. Existing card nodes/listeners are preserved; render-driven contents regain arrangement controls. Cards remain within their page, navigation and page filters stay fixed, and single-card pages have no redundant arrangement controls. **Restore default order** restores all supported pages. Unknown/removed saved keys are ignored and newly added sections remain visible. No ride, workout or coaching totals are changed.

**How to use RideVector** opens a six-step guide. It opens automatically for signed-in accounts without a recorded completion/dismissal (including existing accounts once after launch), after account data loads and other dialogs close. Back/Next, Skip, Escape and replay are supported. Completion and dismissal are account-wide, not tied to a browser. Demo visitors may open the guide manually; arranging requires sign-in.

`workspace_preferences` stores only `section_order` and `onboarding_seen`, with ownership RLS and no anonymous access. Migration `20261128151114_private_workspace_preferences.sql` was applied before deployment. Live rollback checks verified owner insert/read/update, cross-account denial, reassignment and JSON-shape restrictions, and anonymous denial. All synthetic rows were rolled back. Existing server-only provider tables remain inaccessible to browser roles. Saves are serialized, scoped to the initiating account and checked against account changes; failed reads disable edits until retry and failed saves keep the current in-session arrangement with an explicit retry action. Preferences and private account responses are not added to the service-worker cache.

Validation includes model tests for corrupt/stale orders and boundary moves, plus Chromium fixtures for first visit, tour skip/replay/finish, desktop pointer and mobile touch dragging, keyboard moves, reload persistence, account switching, restored defaults, dynamic card refresh, mobile overflow and failed-read/write retries.

## Classic appearance and personal workspace

RideVector uses its original Classic design across all pages. Rearrangement and the first-sign-in guide remain available through the existing workspace controls; sign-up, authentication, saved orders and onboarding preferences are preserved. The optional Refreshed interface was removed at the owner's request. Old `experience` query parameters and local preferences no longer select a different design. The preserved `ridevector-classic-2026-11-28` production tag remains available; see [interface history and rollback](docs/redesign-rollback.md).

The Training calendar includes recorded non-cycling workouts on the viewer’s local date, using the same source-copy grouping as Training history. Cycling markers and agenda entries are green, other recorded workouts blue, with text labels and a legend. Day agendas open existing workout details and display available metrics; failed workout loads are surfaced. This applies in both interfaces and requires no schema change. Apple Calendar subscriptions continue to contain saved plans and races, as documented above.

## Google Calendar OAuth preview

Training includes **Sign in with Google**, followed by manual **Sync now** for saved plans and races in a dedicated app-created Google calendar. Apple subscriptions remain available. Live Google sign-in requires owner configuration; see [Google Cloud and Vercel setup](docs/google-calendar-setup.md) for exact scopes, callback URLs, private variables, storage and deployment steps. Google integration does not use Supabase social sign-in or require a Google Calendar plugin in ChatGPT.

## Interactive getting started

Sign-up uses Email → Password → Confirm email steps around the existing Supabase auth calls, including edit/back, show/hide password, inline validation, confirmation and error states. Pending requests disable duplicate actions; outdated responses do not overwrite a different auth screen. Sign-in and password recovery remain separate flows.

The welcome guide offers a session-only starting-page choice and optional hands-on steps for connection options, date ranges, sport filtering, race forms and section rearrangement. Practice closes the guide modal and highlights the real controls, with a sticky Continue/Back/Finish later bar. No sample data is inserted. Explicit saves and layout moves use existing handlers and account persistence. Finishing opens the selected page; skip/Escape/replay and the existing account-wide completion flag remain available. Account switches and password recovery clear active practice state. Prior completed/dismissed guides are not forced open again. No database migration is required.

Chromium fixtures cover interactive practice and return, skip/replay, saved arrangement, account reset, signup validation/edit/password visibility/error/confirmation, pending/stale response handling, mobile/tablet overflow, dark theme and reduced motion. Auth fixtures use local synthetic responses and do not send email or create real accounts.

Optional browser regression command: `python tests/interactive-onboarding.browser.py` (requires Python Playwright and Chromium; set `RIDEVECTOR_CHROMIUM` if the executable is not `/usr/bin/chromium`). The suite starts its own local static server and stubs account APIs.
