import {readFile} from 'node:fs/promises';
import {configured as stravaConfigured, db, identify, json} from './server.mjs';
import {configured as wahooConfigured} from './wahoo.mjs';
import {configured as whoopConfigured} from './whoop.mjs';
import {settings as googleHealthSettings} from './google-health.mjs';
import {configured as googleCalendarConfigured} from './google-calendar.mjs';
import {parseFIT} from '../public/fit.js';

const statusHost = 'status.nanisummit.app';
const appOrigin = 'https://train.nanisummit.app';
const featureMarkers = [
  ['Ride dashboard', 'data-view="overview"'],
  ['Run dashboard', 'data-view="run"'],
  ['Activity dashboard', 'data-view="training"'],
];
const providers = [
  ['Strava', 'strava', stravaConfigured],
  ['Wahoo', 'wahoo', wahooConfigured],
  ['WHOOP', 'whoop', whoopConfigured],
  ['Google Health', 'googleHealth', googleHealthSettings],
  ['Google Calendar', 'googleCalendar', googleCalendarConfigured],
];

async function probePage(path, getBody = false) {
  const result = await fetch(appOrigin + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!result.ok) throw new Error('Application asset unavailable');
  if (getBody) return result.text();
  await result.body?.cancel();
}

async function probeFIT() {
  const bytes = await readFile(new URL('../tests/fixtures/qa-sensors.fit', import.meta.url));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const [ride] = parseFIT(buffer, 'status-check.fit');
  if (ride?.distance_m !== 25000 || ride.duration_s !== 3500) throw new Error('FIT check failed');
}

async function checkFeatures() {
  const [dashboard, script, fit] = await Promise.allSettled([
    probePage('/', true),
    probePage('/app.js'),
    probeFIT(),
  ]);
  return [
    ...featureMarkers.map(([name, marker]) => ({
      name,
      passed: dashboard.status === 'fulfilled' && script.status === 'fulfilled' && dashboard.value.includes(marker),
      scope: 'Production page, dashboard entry, and app script',
    })),
    {name: 'FIT import', passed: fit.status === 'fulfilled', scope: 'Synthetic recording parsed in memory'},
  ];
}

function getDeployment() {
  const env = process.env;
  return {
    id: env.VERCEL_DEPLOYMENT_ID || null,
    commit: env.VERCEL_GIT_COMMIT_SHA || null,
    message: env.VERCEL_GIT_COMMIT_MESSAGE?.split('\n')[0] || null,
    environment: env.VERCEL_ENV || null,
  };
}

export function createStatusHandler({account = identify, query = db, features = checkFeatures, deployment = getDeployment} = {}) {
  return async (req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Vary', 'Authorization');
    if (req.headers.host !== statusHost) return json(res, 404, {error: 'Not found.'});
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return json(res, 405, {error: 'Method not allowed.'});
    }
    try {
      const accountId = await account(req);
      const snapshot = await query('rpc/trainingvector_status_snapshot', {
        method: 'POST',
        body: {account_id: accountId},
      });
      if (snapshot === null) return json(res, 403, {error: 'This account does not have access.'});
      if (!Number.isSafeInteger(snapshot?.totalUsers) || !Number.isSafeInteger(snapshot.newSignups)) {
        return json(res, 503, {error: 'Status is temporarily unavailable.'});
      }
      const featureChecks = await features();
      return json(res, 200, {
        users: {total: snapshot.totalUsers, newSignups: snapshot.newSignups},
        features: featureChecks,
        providers: providers.map(([name, key, configured]) => ({
          name,
          configured: Boolean(configured()),
          connected: snapshot.connections?.[key] === true,
          sync: snapshot.providerSync?.[key] || null,
        })),
        deployment: deployment(),
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err.status === 401) return json(res, 401, {error: 'Sign in with your TrainingVector account.'});
      return json(res, 503, {error: 'Status is temporarily unavailable.'});
    }
  };
}
