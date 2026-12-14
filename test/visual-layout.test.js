// Regression checks for the wallet hero video and narrow-screen whitepaper table.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');

test('the home wallet hero includes the slot used by show() for the loop video', () => {
  const start = html.indexOf('home: () => `');
  assert.notStrictEqual(start, -1, 'home view found');
  const home = html.slice(start, start + 500);
  assert.match(home, /<section class="card w-hero">\s*<div class="vslot" id="vslot"/);
  assert.match(html, /assets\/hero-loop\.mp4/);
  assert.match(html, /function getHeroVideo\(\)/);
});

test('hero video is layered behind readable wallet content', () => {
  assert.match(html, /\.w-hero\{position:relative;overflow:hidden;isolation:isolate\}/);
  assert.match(html, /\.w-hero>\.w-hero-main,.w-hero>\.w-hero-side,.w-hero>\.w-disclaimer\{position:relative;z-index:1\}/);
  assert.match(html, /\.w-hero \.vslot::after\{/);
});

test('reduced-motion users do not autoplay the hero video', () => {
  assert.match(html, /if \(!matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\) video\.play\(\)/);
  assert.match(html, /@media \(prefers-reduced-motion:reduce\)\{\.w-hero \.vslot video\{display:none\}\}/);
});

test('whitepaper tables wrap long text on narrow screens', () => {
  assert.match(html, /@media \(max-width:640px\)\{\.wp-table\{min-width:0\}/);
  assert.match(html, /word-break:break-word/);
});

test('the hero video asset is present', () => {
  assert.ok(fs.existsSync(path.join(root, 'public', 'assets', 'hero-loop.mp4')));
});
