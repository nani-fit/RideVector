import {createSyncErrorsView, formatSyncDuration, syncErrorLabels} from './owner-status-errors.js';
import {createRideVectorAuthClient} from './ridevector-auth.js';

const element = id => document.getElementById('status-' + id);
const form = element('signin');
const refresh = element('refresh');
const signout = element('signout');
const message = element('message');
const report = element('report');

function renderList(list, values) {
  list.replaceChildren(...values.map(({name, detail}) => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = name;
    item.append(title, ' · ' + detail);
    return item;
  }));
}

const outcomeLabels = {success: 'Succeeded', partial: 'Partial', error: 'Failed'};
const dateLabel = value => value ? new Date(value).toLocaleString() : 'No successful sync recorded';

function attemptDetail(provider, attempt) {
  const labels = [];
  if (Number.isInteger(attempt.items)) {
    const units = provider === 'WHOOP' ? 'sections loaded' :
      provider === 'Google Calendar' ? 'calendar changes written' : 'workouts saved or updated';
    labels.push(attempt.items.toLocaleString() + ' ' + units);
  }
  if (Number.isInteger(attempt.durationMs)) {
    labels.push(formatSyncDuration(attempt.durationMs));
  }
  if (attempt.reason) labels.push(syncErrorLabels[attempt.reason] || 'Sync did not complete');
  return labels.join(' · ');
}

function renderProviders(providers) {
  const list = element('providers');
  const openCards = new Set([...list.querySelectorAll('details[open]')].map(details => details.dataset.provider));
  list.replaceChildren(...providers.map(provider => {
    const card = document.createElement('article');
    card.className = 'provider-status-card';
    const heading = document.createElement('h3');
    heading.textContent = provider.name;
    const connection = document.createElement('p');
    connection.className = 'status-note';
    connection.textContent = (provider.configured ? 'Configured' : 'Configuration missing') +
      ' · ' + (provider.connected ? 'Connected to your account' : 'No saved connection');
    const sync = provider.sync;
    const lastSuccess = document.createElement('p');
    const timestamp = document.createElement('strong');
    timestamp.textContent = dateLabel(sync?.lastSuccess);
    lastSuccess.append('Last successful sync ', timestamp);
    card.append(heading, connection, lastSuccess);

    const latest = document.createElement('p');
    latest.textContent = sync?.lastError
      ? 'Latest error · ' + (syncErrorLabels[sync.lastError.reason] || 'Sync request failed') + ' · ' + dateLabel(sync.lastError.at)
      : 'No sync errors recorded in the last 7 days';
    if (sync?.lastError) latest.className = 'provider-sync-error';
    card.append(latest);

    if (sync?.attempts?.length) {
      const details = document.createElement('details');
      details.dataset.provider = provider.name;
      details.open = openCards.has(provider.name);
      const summary = document.createElement('summary');
      summary.textContent = 'Recent attempts · ' + sync.weeklyRuns + ' total, ' +
        sync.weeklyErrors + ' failed, ' + sync.weeklyPartial + ' partial';
      const attempts = document.createElement('ul');
      renderList(attempts, sync.attempts.map(attempt => ({
        name: outcomeLabels[attempt.outcome] + ' · ' + dateLabel(attempt.at),
        detail: attemptDetail(provider.name, attempt),
      })));
      details.append(summary, attempts);
      card.append(details);
    }
    return card;
  }));
}

function render(data) {
  element('total').textContent = data.users.total.toLocaleString();
  element('new').textContent = data.users.newSignups.toLocaleString();
  renderList(element('features'), data.features.map(feature => ({
    name: feature.name,
    detail: (feature.passed ? 'Passed' : 'Failed') + ' · ' + feature.scope,
  })));
  renderProviders(data.providers);
  const {message: title, commit, id} = data.deployment;
  element('deployment').textContent = [title, commit?.slice(0, 8), id].filter(Boolean).join(' · ')
    || 'Deployment metadata unavailable';
  const link = element('commit');
  link.hidden = !/^[a-f0-9]{40}$/i.test(commit || '');
  if (!link.hidden) link.href = 'https://github.com/nani-fit/RideVector/commit/' + commit;
  message.textContent = 'Last checked ' + new Date(data.checkedAt).toLocaleString();
  report.hidden = false;
}

if (location.hostname !== 'status.nanisummit.app') {
  message.textContent = 'Open status.nanisummit.app to sign in.';
} else if (!window.supabase) {
  message.textContent = 'Sign-in could not load. Refresh and try again.';
} else {
  const client = createRideVectorAuthClient({auth: {detectSessionInUrl: false}});
  const syncErrors = createSyncErrorsView(async (filters, signal) => {
    const {data: {session}, error} = await client.auth.getSession();
    if (error || !session) throw new Error('Sign in to see sync errors.');
    const response = await fetch('/api/owner-status?' + filters, {
      headers: {Authorization: 'Bearer ' + session.access_token},
      cache: 'no-store',
      signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Sync errors are temporarily unavailable.');
    return data;
  });

  async function load() {
    syncErrors.clear();
    refresh.disabled = true;
    signout.disabled = true;
    report.hidden = true;
    message.textContent = 'Checking status…';
    try {
      const {data: {session}, error} = await client.auth.getSession();
      if (error) throw error;
      form.hidden = Boolean(session);
      element('tools').hidden = !session;
      refresh.hidden = !session;
      if (!session) {
        message.textContent = 'Sign in with your existing TrainingVector account.';
        return;
      }
      const response = await fetch('/api/owner-status', {
        headers: {Authorization: 'Bearer ' + session.access_token},
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 403) {
        refresh.hidden = true;
        message.textContent = 'This account does not have access.';
      } else if (response.status === 401) {
        await client.auth.signOut({scope: 'local'});
        form.hidden = false;
        element('tools').hidden = true;
        message.textContent = 'Your session expired. Sign in again.';
      } else if (response.ok) {
        render(await response.json());
        void syncErrors.load();
      } else {
        throw new Error('Could not load status');
      }
    } catch {
      message.textContent = 'Status is temporarily unavailable. Refresh and try again.';
    } finally {
      refresh.disabled = false;
      signout.disabled = false;
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    message.textContent = 'Signing in…';
    try {
      const {error} = await client.auth.signInWithPassword({
        email: element('email').value.trim(),
        password: element('password').value,
      });
      element('password').value = '';
      if (error) throw error;
      await load();
    } catch {
      message.textContent = 'Sign-in failed. Check your email and password and try again.';
    } finally {
      button.disabled = false;
    }
  });
  refresh.addEventListener('click', load);
  signout.addEventListener('click', async () => {
    report.hidden = true;
    syncErrors.clear();
    signout.disabled = true;
    const {error} = await client.auth.signOut({scope: 'local'});
    if (error) {
      signout.disabled = false;
      message.textContent = 'Could not sign out. Try again.';
      return;
    }
    await load();
  });
  await load();
}
