'use strict';
// Receives test photos from the "Fit Rater send test" userscript, checks them, and stores them here.

const SENDER = 'https://www.youtube.com';
const DB_NAME = 'fit-rater-send-test';

const CHECKS = [
  ['opened', 'The YouTube tab can reach this window'],
  ['intact', 'All photos arrive undamaged'],
  ['stored', 'Photos save here and open again'],
  ['auto', 'A later send works without a click'],
  ['secondTab', 'A second YouTube tab reaches this same window'],
  ['keep', 'The browser agrees to protect saved photos'],
  ['folder', 'Saving to a folder you choose'],
];
const results = {};
const senders = new Set(JSON.parse(sessionStorage.getItem('senders') || '[]')); // Kept if this window reloads
const channel = new BroadcastChannel(DB_NAME);
const windowId = crypto.randomUUID();
const photoUrls = [];

const $ = (id) => document.getElementById(id);

function show() {
  $('checks').replaceChildren(...CHECKS.map(([key, label]) => {
    const r = results[key];
    const li = document.createElement('li');
    li.className = r ? (r.ok ? 'ok' : 'bad') : '';
    const mark = document.createElement('b');
    mark.textContent = r ? (r.ok ? 'Works' : 'No') : 'Waiting';
    const text = document.createElement('span');
    text.textContent = label;
    if (r && r.detail) {
      const small = document.createElement('small');
      small.textContent = r.detail;
      text.append(small);
    }
    li.append(mark, text);
    return li;
  }));
}

function report(key, ok, detail) {
  results[key] = { ok, detail };
  show();
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('photos', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function hash(buffer) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Reads the photos back after saving them. `replace` clears the last test's photos first.
async function storeAndRead(photos, replace) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('photos', 'readwrite');
      const store = tx.objectStore('photos');
      if (replace) store.clear();
      for (const p of photos) store.put({ id: p.id, sha256: p.sha256, blob: new Blob([p.buffer], { type: p.type }) });
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    const all = await new Promise((resolve, reject) => {
      const req = db.transaction('photos').objectStore('photos').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return all.filter((row) => photos.some((p) => p.id === row.id));
  } finally {
    db.close();
  }
}

async function countIntact(photos, bufferOf) {
  let n = 0;
  for (const p of photos) if ((await hash(await bufferOf(p))) === p.sha256) n++;
  return n;
}

async function receive({ photos, sentAt, auto, tabId }) {
  const ms = Date.now() - sentAt;
  const mb = (photos.reduce((sum, p) => sum + p.buffer.byteLength, 0) / 1e6).toFixed(1);
  const intact = await countIntact(photos, (p) => p.buffer);
  const allIntact = photos.length > 0 && intact === photos.length;
  const size = photos[0] ? `${photos[0].width}×${photos[0].height}` : 'no photos';
  if (!auto) report('intact', allIntact, `${intact} of ${photos.length}, ${size}, ${mb} MB in ${ms} ms`);

  let stored = 0;
  try {
    const saved = await storeAndRead(photos, !auto);
    stored = await countIntact(saved, (p) => p.blob.arrayBuffer());
    if (!auto) report('stored', stored === photos.length, `${stored} of ${photos.length} read back`);
    if (!auto) photoUrls.splice(0).forEach((url) => URL.revokeObjectURL(url));
    photoUrls.push(...saved.map((p) => URL.createObjectURL(p.blob)));
    $('photos').replaceChildren(...photoUrls.map((src) => Object.assign(new Image(), { src, alt: '' })));
  } catch (err) {
    report('stored', false, String(err));
  }

  const ok = allIntact && stored === photos.length;
  if (auto) report('auto', ok, `${photos.length} photo${photos.length === 1 ? '' : 's'}`);
  senders.add(tabId);
  sessionStorage.setItem('senders', JSON.stringify([...senders]));
  if (senders.size > 1) report('secondTab', ok, `${senders.size} tabs so far`);
  $('status').textContent = ok ? 'Photos received.' : 'Something went wrong with these photos.';
  return { ok, received: photos.length };
}

// Set when another app window was open first. This one then passes photos on and closes.
let olderWindow = false;
const waiting = new Map();

channel.onmessage = async ({ data }) => {
  if (data.type === 'anyone-open' && !olderWindow) channel.postMessage({ type: 'already-open', to: data.from });
  if (data.type === 'already-open' && data.to === windowId) olderWindow = true;
  if (data.type === 'photos' && !olderWindow) {
    const receipt = await receive(data.message);
    channel.postMessage({ type: 'receipt', id: data.id, receipt });
  }
  if (data.type === 'receipt' && waiting.has(data.id)) {
    waiting.get(data.id)(data.receipt);
    waiting.delete(data.id);
  }
};

function passOn(message) {
  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    waiting.set(id, resolve);
    channel.postMessage({ type: 'photos', id, message });
  });
}

const settled = new Promise((resolve) => {
  channel.postMessage({ type: 'anyone-open', from: windowId });
  setTimeout(resolve, 300);
});

window.addEventListener('message', async (event) => {
  if (event.origin !== SENDER || !event.source || !event.data) return;
  const reply = (message) => event.source.postMessage(message, SENDER);
  await settled;
  if (event.data.type === 'kfr-test-hello') {
    if (!olderWindow) report('opened', true, '');
    reply({ type: 'kfr-test-ready' });
  }
  if (event.data.type === 'kfr-test-photos') {
    const receipt = olderWindow ? await passOn(event.data) : await receive(event.data);
    reply({ type: 'kfr-test-receipt', id: event.data.id, ...receipt });
    if (olderWindow) setTimeout(() => window.close(), 200);
  }
});

async function checkBrowser() {
  const isBrave = Boolean(navigator.brave && (await navigator.brave.isBrave()));
  const picker = typeof window.showDirectoryPicker === 'function';
  report('folder', picker, picker ? '' : isBrave
    ? 'Off by default in Brave. Not needed for this test.'
    : 'This browser doesn’t offer it. Not needed for this test.');
  const kept = await navigator.storage.persist();
  report('keep', kept, kept ? '' : 'Browsers often agree only once the app is installed.');
  results.browser = { ok: true, detail: `${isBrave ? 'Brave, ' : ''}${navigator.userAgent}` };
}

$('copy').addEventListener('click', async () => {
  const lines = CHECKS.map(([key, label]) => {
    const r = results[key];
    return `${r ? (r.ok ? 'WORKS' : 'NO') : 'NOT TRIED'}  ${label}${r && r.detail ? ` (${r.detail})` : ''}`;
  });
  if (results.browser) lines.push(results.browser.detail);
  await navigator.clipboard.writeText(lines.join('\n'));
  $('copy').textContent = 'Copied';
  setTimeout(() => { $('copy').textContent = 'Copy results'; }, 1500);
});

show();
checkBrowser();
