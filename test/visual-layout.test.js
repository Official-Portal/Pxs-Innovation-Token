// Regression tests for the layout and video fixes seen in the phone and desktop recordings.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

test('the wallet card contains the video slot that show() attaches the loop to', () => {
  const home = html.slice(html.indexOf('home: () => `'), html.indexOf('home: () => `') + 400);
  assert.match(home, /<section class="card w-hero">\s*<div class="vslot" id="vslot"/);
  assert.match(html, /assets\/hero-loop\.mp4/);
  assert.match(html, /function getHeroVideo\(\)/);
});

test('the hero video is layered behind the balance, with an overlay for legibility', () => {
  assert.match(html, /\.w-hero\{position:relative;overflow:hidden;isolation:isolate\}/);
  assert.match(html, /\.w-hero>\.w-hero-main,\.w-hero>\.w-hero-side,\.w-hero>\.w-disclaimer\{position:relative;z-index:1\}/);
  assert.match(html, /\.w-hero \.vslot::after\{/);
});

test('reduced-motion users do not get the autoplaying video', () => {
  assert.match(html, /@media \(prefers-reduced-motion:reduce\)\{\.w-hero \.vslot video\{display:none\}\}/);
  assert.match(html, /if \(!matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\) video\.play\(\)/);
});

test('the disclaimer stays above the hero video', () => {
  assert.match(html, /\.w-hero>\.w-hero-main,\.w-hero>\.w-hero-side,\.w-hero>\.w-disclaimer\{position:relative;z-index:1\}/);
});

test('phones wrap long table text instead of scrolling the spec table sideways', () => {
  assert.match(html, /@media \(max-width:640px\)\{\.wp-table\{min-width:0\}/);
  assert.match(html, /word-break:break-word/);
});

test('the hero video file is shipped with the app', () => {
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'assets', 'hero-loop.mp4')));
});

test('the design layer keeps keyboard focus visible and turns off motion for reduced-motion users', () => {
  assert.match(html, /#page button:focus-visible,#page a:focus-visible,#page input:focus-visible\{/);
  assert.match(html, /@media \(prefers-reduced-motion:reduce\)\{\s*#page \.card,#page \.btn-green,#page \.btn-blue,#page button\{transition:none!important\}/);
});
