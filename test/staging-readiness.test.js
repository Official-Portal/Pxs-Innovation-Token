'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');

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

test('documentation avoids stale launch, schema, environment, and wallet claims', () => {
  const docsDirectory = path.join(root, 'docs');
  const docs = [
    path.join(root, 'README.md'),
    ...fs.readdirSync(docsDirectory)
      .filter(name => name.endsWith('.md'))
      .map(name => path.join(docsDirectory, name))
  ];
  const text = docs.map(file => fs.readFileSync(file, 'utf8')).join('\n');

  assert.doesNotMatch(text, /\b13[- ]pages?\b/i);
  assert.doesNotMatch(text, /\b(?:March\s+17|17\s+March)\b/i);
  assert.doesNotMatch(text, /pxs_coin/i);
  assert.doesNotMatch(text, /SUPABASE_URL/);
  assert.doesNotMatch(text, /fully working (?:wallet|token|blockchain)/i);
  assert.match(text, /not a cryptocurrency wallet/i);
});

test('config launch date matches the rewards schema default', () => {
  const schema = fs.readFileSync(path.join(root, 'sql', 'rewards', '01_rewards_schema.sql'), 'utf8');
  const match = schema.match(/launch_date\s+date\s+not null default '(\d{4}-\d{2}-\d{2})'/i);
  assert.ok(match, 'reward_config launch_date default exists');
  assert.equal(config.launchDate, match[1]);
});
