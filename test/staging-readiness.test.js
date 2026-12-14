'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('the obsolete single-file preview is removed and not linked from project docs', () => {
  const previewPath = path.join(root, 'preview', 'pxs-preview.html');
  assert.equal(fs.existsSync(previewPath), false);

  const docs = [
    path.join(root, 'README.md'),
    ...fs.readdirSync(path.join(root, 'docs'))
      .filter(name => name.endsWith('.md'))
      .map(name => path.join(root, 'docs', name))
  ];
  for (const file of docs) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /\]\([^)]*preview\/pxs-preview\.html/);
  }
});
