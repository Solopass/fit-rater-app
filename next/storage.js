'use strict';
// The rater keeps its settings and groups through these two userscript functions. Here they use localStorage.

function GM_getValue(key, fallback) {
  const text = localStorage.getItem(key);
  return text === null ? fallback : JSON.parse(text);
}

function GM_setValue(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
