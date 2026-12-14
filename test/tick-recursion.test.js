const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('tick records a changed daily-ready state before re-rendering', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const tickSource = html.match(/function tick\(\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(tickSource, 'tick function is present');

  const state = { user: {}, tab: 'home', lastReady: null };
  let dailyReady = true;
  let renders = 0;
  const context = {
    S: state,
    $: () => null,
    document: { getElementById: () => null },
    dailyState: () => ({ ready: dailyReady }),
    show: () => {
      renders += 1;
      context.tick();
    },
  };
  context.tick = vm.runInNewContext(`(${tickSource})`, context);

  context.tick();

  assert.equal(state.lastReady, true);
  assert.equal(renders, 1);

  context.tick();
  assert.equal(renders, 1, 'unchanged state does not re-render');

  dailyReady = false;
  context.tick();
  assert.equal(state.lastReady, false);
  assert.equal(renders, 2, 'a state change re-renders once');

  state.tab = 'wallet';
  dailyReady = true;
  context.tick();
  assert.equal(renders, 2, 'tabs without daily rewards do not re-render');
});
