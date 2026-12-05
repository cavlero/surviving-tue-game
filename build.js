#!/usr/bin/env node
/* Inline everything into one self-contained HTML file: dist/survive-tue.html.
 * Works from file://, any static host, or as a single upload. */
'use strict';
const fs = require('fs');
const path = require('path');
const r = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const data = JSON.parse(r('data.json'));
let html = r('index.html');
const esc = (s) => s.replace(/<\/script/gi, '<\\/script');
// Inline fonts/*.woff2 as data URIs; drop url() sources whose file is absent (e.g. unlicensed Gilroy).
const inlineFonts = (css) => css.replace(/,?\s*url\("(fonts\/[^"]+\.woff2)"\) format\("woff2"\)/g, (m, f) => {
  const file = path.join(__dirname, f);
  if (!fs.existsSync(file)) return '';
  const lead = m.startsWith(',') ? ', ' : '';
  return `${lead}url("data:font/woff2;base64,${fs.readFileSync(file).toString('base64')}") format("woff2")`;
});
html = html
  .replace(/\s*<link rel="manifest"[^>]*>/, '')
  .replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(r('icon.svg').trim())}">`)
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${inlineFonts(r('styles.css'))}</style>`)
  .replace('<script src="engine.js"></script>', () => `<script>window.__GAME_DATA__ = ${esc(JSON.stringify(data))};</script>\n  <script>\n${esc(r('engine.js'))}</script>`)
  .replace('<script src="app.js"></script>', () => `<script>\n${esc(r('app.js'))}</script>`);
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'survive-tue.html'), html);
console.log('Wrote dist/survive-tue.html (' + Math.round(html.length / 1024) + ' KB)');
