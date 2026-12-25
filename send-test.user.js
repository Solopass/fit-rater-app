// ==UserScript==
// @name         Fit Rater send test
// @namespace    kpop-fit-rater-send-test
// @version      0.1.0
// @description  Temporary test: sends 10 frames of the open video to the Fit Rater app page. Remove it after the test.
// @match        https://www.youtube.com/*
// @noframes
// @run-at       document-idle
// @grant        GM_getValue
// @grant        unsafeWindow
// ==/UserScript==

(function () {
  'use strict';

  const APP_URL = 'https://solopass.github.io/fit-rater-app/';
  const APP_ORIGIN = new URL(APP_URL).origin;
  const APP_WINDOW = 'fit-rater-app';
  const PHOTOS = 10;
  const ANSWER_MS = 20000;
  const tabId = crypto.randomUUID();
  let app = null;

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Send test photos';
  button.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:9999;padding:10px 16px;border:0;border-radius:8px;' +
    'background:#17171c;color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer';
  document.body.append(button);

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Resolves with the app's next message of this type
  function answer(type, id) {
    return new Promise((resolve, reject) => {
      const done = (fn, value) => {
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        fn(value);
      };
      const onMessage = (event) => {
        if (event.origin !== APP_ORIGIN || !event.data || event.data.type !== type) return;
        if (id && event.data.id !== id) return;
        done(resolve, event.data);
      };
      const timer = setTimeout(() => done(reject, new Error('the app did not answer')), ANSWER_MS);
      window.addEventListener('message', onMessage);
    });
  }

  // Must run straight from a click, or the browser blocks the window
  function openApp() {
    if (app && !app.closed) return;
    app = window.open(APP_URL, APP_WINDOW, 'popup,width=900,height=900');
    if (!app) throw new Error('the browser blocked the app window');
  }

  async function connect() {
    const ready = answer('kfr-test-ready');
    const hello = setInterval(() => app.postMessage({ type: 'kfr-test-hello' }, APP_ORIGIN), 250);
    try {
      await ready;
    } finally {
      clearInterval(hello);
    }
  }

  async function grabFrame(video) {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    const buffer = await blob.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
    return {
      id: crypto.randomUUID(),
      type: blob.type,
      width: canvas.width,
      height: canvas.height,
      sha256: Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join(''),
      buffer,
    };
  }

  async function send(count, auto) {
    const video = document.querySelector('#movie_player video');
    if (!video || !video.videoWidth) throw new Error('open a video first');
    const photos = [];
    for (let i = 0; i < count; i++) {
      photos.push(await grabFrame(video));
      await wait(100);
    }
    const id = crypto.randomUUID();
    const receipt = answer('kfr-test-receipt', id);
    app.postMessage({ type: 'kfr-test-photos', id, tabId, auto, sentAt: Date.now(), photos }, APP_ORIGIN, photos.map((p) => p.buffer));
    const { ok, received } = await receipt;
    if (!ok || received !== count) throw new Error('some photos did not arrive intact');
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      openApp();
      button.textContent = 'Sending…';
      await connect();
      await send(PHOTOS, false);
      // The second send waits past the few seconds a click counts for, as automatic sending would
      button.textContent = 'Sending again without a click…';
      await wait(6000);
      if (!app.closed) await send(1, true);
      button.textContent = 'Sent. Results are in the app window';
    } catch (err) {
      button.textContent = `Test failed: ${err.message}`;
    } finally {
      button.disabled = false;
    }
  });
})();
