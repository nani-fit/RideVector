import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createStatusHandler, syncErrorFilters} from '../lib/owner-status.mjs';

const host = 'status.nanisummit.app';
const owner = '00000000-0000-4000-8000-000000000001';
const otherUser = '00000000-0000-4000-8000-000000000002';

async function call(handler, {requestHost = host, method = 'GET', body, token, query} = {}) {
  const headers = {};
  const response = {
    setHeader(key, value) { headers[key] = value; },
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
  };
  await handler({method, headers: {host: requestHost, authorization: token}, body, query}, response);
  return {code: response.code, payload: response.data, headers};
}

test('wrong hosts, methods and anonymous requests never read status data', async () => {
  const handler = createStatusHandler({query: async () => assert.fail('Unexpected DB call')});
  assert.equal((await call(handler, {requestHost: 'train.nanisummit.app'})).code, 404);
  assert.equal((await call(handler, {method: 'POST'})).code, 405);
  const anonymous = await call(handler);
  assert.equal(anonymous.code, 401);
  assert.equal(anonymous.headers['Cache-Control'], 'no-store');
  assert.equal(anonymous.headers['X-Robots-Tag'], 'noindex, nofollow');
});

test('a signed-in non-owner cannot impersonate the owner or trigger probes', async () => {
  const handler = createStatusHandler({
    account: async () => otherUser,
    query: async (path, options) => {
      assert.equal(path, 'rpc/trainingvector_status_snapshot');
      assert.deepEqual(options, {method: 'POST', body: {account_id: otherUser}});
      return null;
    },
    features: async () => assert.fail('Unexpected runtime probes'),
  });
  const result = await call(handler, {body: {account_id: owner}});
  assert.equal(result.code, 403);
  assert.deepEqual(result.payload, {error: 'This account does not have access.'});
});

test('the owner receives only aggregate counts and explicit connection flags', async () => {
  const deployment = {commit: 'a'.repeat(40), id: 'deployment'};
  const whoop = {lastSuccess: '2026-12-10T20:00:00Z', weeklyRuns: 1, weeklyErrors: 0, weeklyPartial: 0, lastError: null, attempts: []};
  const handler = createStatusHandler({
    account: async () => owner,
    query: async (path, {body}) => {
      assert.deepEqual(body, {account_id: owner});
      return {totalUsers: 12, newSignups: 3, connections: {whoop: true, private: 'ignored'}, providerSync: {whoop, private: 'ignored'}, email: 'ignored'};
    },
    features: async () => [{name: 'FIT import', passed: true, scope: 'Synthetic recording'}],
    deployment: () => deployment,
  });
  const result = await call(handler);
  assert.equal(result.code, 200);
  assert.equal(result.headers['Cache-Control'], 'no-store');
  assert.deepEqual(result.payload.users, {total: 12, newSignups: 3});
  assert.equal(result.payload.providers.find(provider => provider.name === 'WHOOP').connected, true);
  assert.deepEqual(result.payload.providers.find(provider => provider.name === 'WHOOP').sync, whoop);
  assert.equal(result.payload.providers.length, 5);
  assert.equal(result.payload.features[0].passed, true);
  assert.deepEqual(result.payload.deployment, deployment);
  assert.ok(!JSON.stringify(result.payload).includes('ignored'));
});

test('invalid or failed aggregate results expose no details', async () => {
  const handler = createStatusHandler({
    account: async () => owner,
    query: async () => { throw new Error('sensitive database diagnostic'); },
  });
  const result = await call(handler);
  assert.equal(result.code, 503);
  assert.deepEqual(result.payload, {error: 'Status is temporarily unavailable.'});
});

test('sync error filters use an inclusive UTC range and validate providers, reasons and opaque page cursors', () => {
  const now = Date.parse('2026-12-10T22:30:00Z');
  assert.deepEqual(syncErrorFilters({}, now), {
    provider_filter: null, reason_filter: null, date_from: '2026-12-04', date_through: '2026-12-10', before_id: null,
  });
  assert.deepEqual(syncErrorFilters({
    provider: 'googleHealth', reason: 'authorization', from: '2026-12-01', through: '2026-12-08', cursor: '55',
  }, now), {
    provider_filter: 'googleHealth', reason_filter: 'authorization', date_from: '2026-12-01',
    date_through: '2026-12-08', before_id: '55',
  });
  for (const filter of [
    {provider: ['strava', 'wahoo']}, {provider: 'invalid'}, {reason: 'incomplete'},
    {from: '2026-11-10'}, {from: '2026-12-09', through: '2026-12-08'},
    {through: '2026-12-11'}, {from: '2026-11-31'}, {cursor: '9223372036854775808'}, {cursor: '-1'},
  ]) assert.equal(syncErrorFilters(filter, now), null);
});

test('the owner endpoint forwards validated filters and strips user details from sync errors', async () => {
  const entry = {at: '2026-12-10T20:00:00Z', provider: 'wahoo', reason: 'timeout', durationMs: 5000};
  const handler = createStatusHandler({
    account: async () => owner,
    query: async (path, {body}) => {
      assert.equal(path, 'rpc/trainingvector_all_users_sync_errors');
      assert.equal(body.account_id, owner);
      assert.equal(body.provider_filter, 'wahoo');
      assert.equal(body.reason_filter, 'timeout');
      assert.equal(body.before_id, '61');
      return {totalErrors: 1, affectedAccounts: 1, entries: [{...entry, userId: otherUser, privateMessage: 'ignored'}], nextCursor: null};
    },
    features: async () => assert.fail('Unexpected feature probes'),
  });
  const result = await call(handler, {
    query: {view: 'sync-errors', provider: 'wahoo', reason: 'timeout', cursor: '61', account_id: otherUser},
  });
  assert.equal(result.code, 200);
  assert.equal(result.headers['Cache-Control'], 'no-store');
  assert.deepEqual(result.payload, {totalErrors: 1, affectedAccounts: 1, entries: [entry], nextCursor: null});
});

test('signed-out and non-owner accounts are denied and invalid filters never reach the database', async () => {
  const filter = {view: 'sync-errors'};
  const anonymous = createStatusHandler({query: async () => assert.fail('Unexpected database access')});
  assert.equal((await call(anonymous, {query: filter})).code, 401);
  const outsider = createStatusHandler({
    account: async () => otherUser,
    query: async (_path, {body}) => {
      assert.equal(body.account_id, otherUser);
      return null;
    },
  });
  assert.equal((await call(outsider, {query: filter})).code, 403);
  const badFilter = createStatusHandler({
    account: async () => owner,
    query: async () => assert.fail('Unexpected database access'),
  });
  assert.equal((await call(badFilter, {query: {...filter, reason: 'unexpected'}})).code, 400);
});
