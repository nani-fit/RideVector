import {db, serviceKey, supabaseURL} from './server.mjs';

function errorCategory(problem) {
  if (problem?.name === 'TimeoutError' || problem?.status === 408 || problem?.status === 504) return 'timeout';
  switch (problem?.status) {
    case 401:
    case 403: return 'authorization';
    case 409: return 'busy';
    case 429: return 'rate_limit';
    case 502:
    case 503: return 'unavailable';
    default: return 'request_failed';
  }
}

function syncOutcome(provider, result) {
  if (provider === 'whoop') {
    const missing = result.unavailable?.length || 0;
    return {items: 3 - missing, partial: missing > 0};
  }
  if (provider === 'googleCalendar') return {items: result.writes, partial: result.hasMore};
  return {items: (result.imported || 0) + (result.workoutsImported || 0), partial: false};
}

export async function recordProviderSync(provider, user, run, {write = db, clock = Date.now} = {}) {
  const start = clock();

  async function record(outcome, items, reason) {
    if (write === db && (!serviceKey() || !supabaseURL())) return;
    try {
      await write('rpc/trainingvector_record_provider_sync', {
        method: 'POST',
        timeoutMs: 1500,
        body: {
          account_id: user,
          provider_key: provider,
          result: outcome,
          elapsed: Math.max(0, Math.min(180000, clock() - start)),
          items,
          result_reason: reason,
        },
      });
    } catch {
      console.warn('Could not record provider sync history', provider);
    }
  }

  let result;
  try {
    result = await run();
  } catch (problem) {
    await record('error', null, errorCategory(problem));
    throw problem;
  }
  const {items, partial} = syncOutcome(provider, result);
  await record(partial ? 'partial' : 'success', items, partial ? 'incomplete' : null);
  return result;
}
