'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./harness');

function tutorial() {
  const h = load(17);
  h.sb.newGame(9);
  h.setState('PLAY');
  h.get('Tut').start(0);
  return h;
}

test('tutorial só avança com as ações corretas e na quantidade exigida', () => {
  const h = tutorial(), T = h.get('Tut');
  T.event('rotate'); T.tick(); assert.equal(T.step, 0);
  for (let i = 0; i < 3; i++) T.event('move');
  T.tick(); assert.equal(T.step, 1);
  T.event('move'); T.tick(); assert.equal(T.step, 1);
  T.event('rotate'); T.event('rotate'); T.tick(); assert.equal(T.step, 2);
  assert.equal(T.steps[T.step].manual, true);
  T.event('ok'); T.tick(); assert.equal(T.step, 3);
  T.event('soft'); T.event('soft'); T.event('soft'); T.tick(); assert.equal(T.step, 4);
  T.event('hard'); T.tick(); assert.equal(T.step, 5);
  T.event('hold'); T.tick(); assert.equal(T.step, 6);
});

test('etapa de completar linha prepara uma peça I e preserva o objetivo real do motor', () => {
  const h = tutorial(), T = h.get('Tut'), G = h.G();
  T.start(6); T.tick();
  assert.equal(G.active.t, 'I');
  assert.equal(G.grid[19].filter(Boolean).length, 6);
  assert.equal(G.grid[19].slice(3, 7).every(v => v === null), true);
  assert.equal(T.pending, null);
});

test('demonstração desenha sem alterar a peça, a grade ou o passo', () => {
  const h = tutorial(), G = h.G(), T = h.get('Tut');
  const before = JSON.stringify({ active: G.active, grid: G.grid });
  assert.doesNotThrow(() => T.draw(h.get('ctx')));
  assert.equal(JSON.stringify({ active: G.active, grid: G.grid }), before);
  assert.equal(T.step, 0);
});

test('pular tutorial marca conclusão e retorna ao menu', () => {
  const h = tutorial();
  h.get('Tut').skip();
  assert.equal(h.get('Tut').saved().done, true);
  assert.equal(h.state(), 'MENU');
});
