import { ack, fetchIncidents } from './api.js';

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const status = document.querySelector('#status');
const template = document.querySelector('#incident-template');
const panel = document.querySelector('[data-testid="incident-panel"]');
const panelTitle = panel.querySelector('#incident-title');
const panelDetails = panel.querySelector('#incident-details');
const panelAck = panel.querySelector('[data-testid="panel-ack"]');
const panelStatus = panel.querySelector('#panel-status');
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
  if (!acknowledgements.has(id) || row.querySelector('[data-testid="acked"]')) return;
  const mark = document.createElement('span');
  mark.dataset.testid = 'acked';
  mark.className = 'acked';
  mark.textContent = 'Acked';
  row.querySelector('.actions').append(mark);
}

function updateRow(row, incident) {
  const { id, severity, service, region, summary, openedAt } = incident;
  row.className = `row ${severity}`;
  row.dataset.id = id;
  const openButton = row.querySelector('.id');
  openButton.textContent = id;
  openButton.setAttribute('aria-label', `Open incident ${id}`);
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

function updatePanel(id, error = '') {
  if (panel.dataset.id !== id) return;
  const acked = acknowledgements.has(id);
  const sending = pending.has(id);
  panelAck.hidden = acked;
  panelAck.disabled = sending;
  panelAck.textContent = sending ? 'Sending…' : 'Ack';
  panelStatus.textContent = acked ? 'Acked' : error;
}

list.addEventListener('click', (event) => {
  const row = event.target.closest('[data-testid="incident-row"]');
  if (!row) return;
  const { id } = row.dataset;
  panel.dataset.id = id;
  panelTitle.textContent = id;
  panelDetails.textContent = row.querySelector('.what').textContent;
  panel.hidden = false;
  updatePanel(id);
  panelTitle.focus();
});

function closePanel() {
  const { id } = panel.dataset;
  panel.hidden = true;
  delete panel.dataset.id;
  rows.get(id)?.querySelector('.id').focus();
}

panel.querySelector('#close-panel').addEventListener('click', closePanel);
panel.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closePanel();
});

panelAck.addEventListener('click', async () => {
  const { id } = panel.dataset;
  if (!id) return;
  if (pending.has(id) || acknowledgements.has(id)) return;
  pending.add(id);
  updatePanel(id);
  let error = '';
  try {
    await ack(id);
    acknowledgements.add(id);
    const row = rows.get(id);
    if (row) showAcknowledgement(row, id);
  } catch {
    error = 'Ack failed. Try again.';
  } finally {
    pending.delete(id);
    updatePanel(id, error);
    if (panel.dataset.id === id && acknowledgements.has(id)) panelTitle.focus();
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
