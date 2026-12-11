import assert from 'node:assert/strict';
import {test} from 'node:test';
import {recordProviderSync} from '../lib/provider-sync-history.mjs';

function fixture() {
  const writes = [];
  const times = [230, 430];
  return {writes, clock: () => times.shift(), write: async (path, options) => writes.push({path, ...options})};
}

test('workout import history records counts and duration without copying the response payload', async () => {
  const options = fixture();
  const result = {imported: 2, workoutsImported: 5, hasMore: true, privateDetail: 'ignored'};
  assert.equal(await recordProviderSync('wahoo', 'owner', async () => result, options), result);
  assert.deepEqual(options.writes, [{
    path: 'rpc/trainingvector_record_provider_sync',
    method: 'POST',
    timeoutMs: 1500,
    body: {account_id: 'owner', provider_key: 'wahoo', result: 'success', elapsed: 200, items: 7, result_reason: null},
  }]);
});

test('partial WHOOP and Calendar results are distinct from full successes', async () => {
  for (const [provider, result, items] of [
    ['whoop', {unavailable: ['sleep']}, 2],
    ['googleCalendar', {hasMore: true, writes: 10}, 10],
  ]) {
    const options = fixture();
    await recordProviderSync(provider, 'owner', async () => result, options);
    assert.equal(options.writes[0].body.result, 'partial');
    assert.equal(options.writes[0].body.items, items);
    assert.equal(options.writes[0].body.result_reason, 'incomplete');
  }
});

test('provider errors are recorded as safe categories and still reach the caller', async () => {
  const options = fixture();
  const failure = Object.assign(new Error('sensitive upstream diagnostic'), {status: 401});
  await assert.rejects(recordProviderSync('googleHealth', 'owner', async () => {throw failure;}, options), error => error === failure);
  assert.deepEqual(options.writes[0].body, {
    account_id: 'owner', provider_key: 'googleHealth', result: 'error',
    elapsed: 200, items: null, result_reason: 'authorization',
  });
  assert.ok(!JSON.stringify(options.writes).includes('sensitive'));
});

test('a telemetry write failure leaves the original successful result intact', async context => {
  const warning = context.mock.method(console, 'warn', () => {});
  const write = async () => { throw new Error('storage unavailable'); };
  const result = {imported: 3};
  assert.equal(await recordProviderSync('strava', 'owner', async () => result, {write}), result);
  assert.deepEqual(warning.mock.calls[0].arguments, ['Could not record provider sync history', 'strava']);
});
