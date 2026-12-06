'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./harness');

test('editor de saves: altera campo simples sem perder os demais dados', () => {
  const h = load(1);
  h.store.tetris_bestScore = '1200';
  h.store.tetris_stats = JSON.stringify({ all: { games: 4, bestScore: 1200 } });
  const r = h.get('SaveEditor').apply('bestScore', '98765');
  assert.equal(r.ok, true, (r.errors || []).join('; '));
  assert.equal(h.store.tetris_bestScore, '98765');
  assert.equal(JSON.parse(h.store.tetris_stats).all.games, 4);
  assert.ok(h.store['tetris__prevbackup'], 'o estado anterior fica disponível para recuperação');
});

test('editor de saves: valida JSON, recusa conteúdo inválido e permite remover um campo', () => {
  const h = load(1);
  const E = h.get('SaveEditor');
  assert.equal(E.validateValue('stats', '{"all":{"games":10}}'), null);
  assert.match(E.validateValue('stats', '{quebrado'), /JSON válido/);
  assert.equal(E.apply('stats', '{quebrado').ok, false);
  h.store.tetris_bestScore = '500';
  assert.equal(E.apply('bestScore', '').ok, true);
  assert.equal(h.store.tetris_bestScore, undefined);
});

test('editor de saves: não permite alterar chaves fora da lista do perfil', () => {
  const h = load(1);
  const E = h.get('SaveEditor');
  assert.equal(E.apply('profiles', '{"list":[]}').ok, false);
  assert.match(E.validateValue('bestScore', 'valor;injetado'), /somente letras/);
});
