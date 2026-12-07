import { ack, fetchIncidents } from './api.js';

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const status = document.querySelector('#status');
const template = document.querySelector('#incident-template');
const rows = new Map();
const acknowledgements = new Set();
const pending = new Set();
const locale = navigator.language;
const region = new Intl.Locale(locale).maximize().region;
const europeanRegions = new Set('AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(' '));
const dateOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
const localDate = new Intl.DateTimeFormat(europeanRegions.has(region) ? 'en-GB' : locale, dateOptions);
const localTime = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });

function showAcknowledgement(row, id) {
  const button = row.querySelector('button');
  if (!button) return;
  if (acknowledgements.has(id)) {
    const mark = document.createElement('span');
    mark.dataset.testid = 'acked';
    mark.className = 'acked';
    mark.textContent = 'Acked';
    button.replaceWith(mark);
    return;
  }
  const sending = pending.has(id);
  button.disabled = sending;
  button.textContent = sending ? 'Sending…' : 'Ack';
}

function updateRow(row, incident) {
  const { id, severity, service, region, summary, openedAt } = incident;
  row.className = `row ${severity}`;
  row.dataset.id = id;
  row.querySelector('.id').textContent = id;
  row.querySelector('.sev').textContent = severity;
  row.querySelector('.what').textContent = `${service} · ${region} · ${summary}`;
  const time = row.querySelector('time');
  const opened = new Date(openedAt);
  time.dateTime = openedAt;
  time.textContent = `${localDate.format(opened)} ${localTime.format(opened)}`;
  showAcknowledgement(row, id);
}

function render(incidents) {
  const sorted = [...incidents].sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
  const currentIds = new Set(sorted.map(({ id }) => id));
  for (const [id, row] of rows) {
    if (currentIds.has(id)) continue;
    row.remove();
    rows.delete(id);
  }

  let next = list.firstElementChild;
  for (const incident of sorted) {
    let row = rows.get(incident.id);
    if (!row) {
      row = template.content.firstElementChild.cloneNode(true);
      rows.set(incident.id, row);
    }
    updateRow(row, incident);
    if (row !== next) list.insertBefore(row, next);
    next = row.nextElementSibling;
  }
  loader?.remove();
  empty.hidden = sorted.length > 0;
  list.hidden = sorted.length === 0;
}

list.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-testid="ack"]');
  if (!button) return;
  const row = button.closest('[data-testid="incident-row"]');
  const { id } = row.dataset;
  if (pending.has(id) || acknowledgements.has(id)) return;
  pending.add(id);
  showAcknowledgement(row, id);
  row.querySelector('.ack-error').textContent = '';
  try {
    await ack(id);
    acknowledgements.add(id);
  } catch {
    const currentRow = rows.get(id);
    if (currentRow) currentRow.querySelector('.ack-error').textContent = 'Ack failed. Try again.';
  } finally {
    pending.delete(id);
    const currentRow = rows.get(id);
    if (currentRow) showAcknowledgement(currentRow, id);
  }
});

let refreshing = false;
async function poll() {
  if (refreshing) return;
  refreshing = true;
  try {
    const page = await fetchIncidents();
    render(page.incidents);
    status.textContent = '';
  } catch {
    status.textContent = 'Could not load incidents. Retrying…';
  } finally {
    refreshing = false;
  }
}

void poll();
setInterval(poll, 2000);
