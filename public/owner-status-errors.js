const providers = {
  strava: 'Strava',
  wahoo: 'Wahoo',
  whoop: 'WHOOP',
  googleHealth: 'Google Health',
  googleCalendar: 'Google Calendar',
};

export const syncErrorLabels = {
  authorization: 'Authorization rejected',
  busy: 'Connection busy or unavailable',
  rate_limit: 'Rate limit reached',
  timeout: 'Request timed out',
  unavailable: 'Provider or storage unavailable',
  request_failed: 'Sync request failed',
  incomplete: 'Some data remains to be synced',
};

export function formatSyncDuration(milliseconds) {
  return milliseconds < 1000 ? milliseconds + ' ms' : (milliseconds / 1000).toFixed(1) + ' s';
}

const dateFormat = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC'});
const utcDaysAgo = days => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

export function createSyncErrorsView(request) {
  const form = document.getElementById('status-error-filters');
  const message = document.getElementById('status-error-message');
  const table = document.getElementById('status-error-table');
  const rows = document.getElementById('status-error-rows');
  const more = document.getElementById('status-error-more');
  const providerFilter = form.elements.namedItem('provider');
  const reasonFilter = form.elements.namedItem('reason');
  const from = form.elements.namedItem('from');
  const through = form.elements.namedItem('through');
  for (const [value, label] of Object.entries(providers)) providerFilter.add(new Option(label, value));
  for (const [value, label] of Object.entries(syncErrorLabels)) {
    if (value !== 'incomplete') reasonFilter.add(new Option(label, value));
  }
  for (const input of [from, through]) {
    input.min = utcDaysAgo(29);
    input.max = utcDaysAgo(0);
  }
  from.value = utcDaysAgo(6);
  through.value = utcDaysAgo(0);

  let currentRequest;
  let activeFilters;
  let cursor;

  function clear() {
    currentRequest?.abort();
    currentRequest = null;
    cursor = null;
    rows.replaceChildren();
    table.hidden = true;
    more.hidden = true;
    message.textContent = '';
  }

  async function loadPage(append = false) {
    currentRequest?.abort();
    const controller = new AbortController();
    currentRequest = controller;
    more.disabled = true;
    message.textContent = 'Loading sync errors…';
    const params = new URLSearchParams(activeFilters);
    if (append && cursor) params.set('cursor', cursor);

    try {
      const data = await request(params, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]));
      if (controller.signal.aborted) return;
      for (const entry of data.entries) {
        const row = rows.insertRow();
        for (const value of [
          dateFormat.format(new Date(entry.at)),
          providers[entry.provider] || entry.provider,
          syncErrorLabels[entry.reason] || 'Sync request failed',
          formatSyncDuration(entry.durationMs),
        ]) row.insertCell().textContent = value;
      }
      if (data.totalErrors === 0) {
        message.textContent = 'No sync errors match these filters.';
      } else {
        const accountLabel = data.affectedAccounts === 1 ? 'account' : 'accounts';
        const errorLabel = data.totalErrors === 1 ? 'error' : 'errors';
        message.textContent = data.totalErrors.toLocaleString() + ' ' + errorLabel + ' across ' +
          data.affectedAccounts.toLocaleString() + ' ' + accountLabel + '. Showing ' + rows.rows.length.toLocaleString() + '.';
      }
      cursor = data.nextCursor;
      table.hidden = rows.rows.length === 0;
      more.hidden = !cursor;
    } catch (problem) {
      if (!controller.signal.aborted) {
        message.textContent = problem.name === 'TimeoutError' ? 'Loading sync errors timed out. Try again.' : problem.message;
      }
    } finally {
      if (currentRequest === controller) more.disabled = false;
    }
  }

  function load() {
    clear();
    activeFilters = new URLSearchParams({view: 'sync-errors', from: from.value, through: through.value});
    if (providerFilter.value) activeFilters.set('provider', providerFilter.value);
    if (reasonFilter.value) activeFilters.set('reason', reasonFilter.value);
    return loadPage();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    void load();
  });
  more.addEventListener('click', () => void loadPage(true));
  return {clear, load};
}
