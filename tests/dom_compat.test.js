'use strict';
// Compatibilidade com o DOM REAL: no navegador `children`/`querySelectorAll` NÃO são arrays (HTMLCollection não tem forEach/map/filter...).
// O DOM simulado dos testes usa arrays e escondia esse tipo de erro (ex.: destaque do avatar que não mudava na edição de perfil).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load } = require('./harness');

function walk(dir, out = []) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f, out); else if (/\.js$/.test(f)) out.push(f); } return out; }
const ASSETS = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');

test('varredura: nenhum método de array é chamado direto em children/childNodes/querySelectorAll/getElementsBy*', () => {
  const bad = /(\.children|\.childNodes)\.(forEach|map|filter|find|some|every|reduce|indexOf|includes|slice|flatMap|findIndex)\b|querySelectorAll\([^)]*\)\.(map|filter|find|some|every|reduce|slice|flatMap)\b|getElementsBy\w+\([^)]*\)\.(forEach|map|filter|find|some)\b/;
  const hits = [];
  for (const f of walk(path.join(ASSETS, 'js'))) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (bad.test(l)) hits.push(`${path.relative(ASSETS, f)}:${i + 1}: ${l.trim().slice(0, 100)}`); });
  assert.deepEqual(hits, [], 'use Array.from(x.children) ou um array próprio:\n' + hits.join('\n'));
});

/** Troca `children` de um elemento por algo parecido com HTMLCollection (indexável, com length, SEM métodos de array). */
function asHtmlCollection(el) { const arr = Array.from(el.children); const coll = { length: arr.length, item: (i) => arr[i] }; arr.forEach((c, i) => { coll[i] = c; }); coll[Symbol.iterator] = function* () { yield* arr; }; el.children = coll; return arr; }
const sel = (cells) => cells.map((c, i) => [c.className, i]).filter(([c]) => /\bsel\b/.test(c)).map(([, i]) => i);

test('edição de perfil: ao clicar em outro avatar o destaque MUDA (com children estilo HTMLCollection)', () => {
  const h = load(1); h.get('Profile').create('Ana'); h.sb.openProfileName('p1');
  const grid = h.els.sheetBody.children.find((c) => c.className === 'avgrid'); const cells = asHtmlCollection(grid);
  assert.equal(cells.length, h.get('AVATARS').length);
  const start = sel(cells); assert.equal(start.length, 1, 'avatar atual destacado ao abrir');
  const alvo = (start[0] + 3) % cells.length; cells[alvo].onclick(); assert.deepEqual(sel(cells), [alvo], 'destaque foi para o novo avatar');
  const outro = (alvo + 5) % cells.length; cells[outro].onclick(); assert.deepEqual(sel(cells), [outro], 'e de novo');
  for (let i = 0; i < 40; i++) { const k = (i * 7) % cells.length; cells[k].onclick(); assert.deepEqual(sel(cells), [k]); }
});
test('edição de perfil: o avatar destacado é o que fica salvo', () => {
  const h = load(1); h.sb.openProfileName('p1'); const grid = h.els.sheetBody.children.find((c) => c.className === 'avgrid'); const cells = asHtmlCollection(grid);
  h.els.sheetBody.children.find((c) => c.className === 'txt').value = 'Ana'; cells[6].onclick(); cells[9].onclick();
  h.els.sheetBody.children.find((c) => c.textContent === 'Salvar').onclick();
  assert.equal(h.get('Profile').avatar(h.get('Profile').cur()), h.get('AVATARS')[9]); assert.equal(h.get('Profile').cur().name, 'Ana');
});
test('novo perfil: avatar sugerido destacado e a escolha acompanha o clique', () => {
  const h = load(1); h.sb.openProfileName(null); const grid = h.els.sheetBody.children.find((c) => c.className === 'avgrid'); const cells = asHtmlCollection(grid);
  assert.equal(sel(cells).length, 1); cells[7].onclick(); assert.deepEqual(sel(cells), [7]); cells[2].onclick(); assert.deepEqual(sel(cells), [2]);
});
test('tela de nome obrigatória: o destaque do avatar muda ao clicar (children estilo HTMLCollection)', () => {
  const h = load(1, {}, { onboard: true }); const grid = h.els.obBody.children.find((c) => c.className === 'avgrid'); const cells = asHtmlCollection(grid);
  assert.deepEqual(sel(cells), []); cells[4].onclick(); assert.deepEqual(sel(cells), [4]); cells[1].onclick(); assert.deepEqual(sel(cells), [1]);
});
test('CSS: o avatar selecionado tem destaque forte (borda, fundo e brilho) em qualquer grade de avatares', () => {
  const html = fs.readFileSync(path.join(ASSETS, 'index.html'), 'utf8'); const i = html.indexOf('.avgrid .btn.sel{'); assert.ok(i >= 0); const rule = html.slice(i, html.indexOf('}', i));
  assert.match(rule, /border-color/); assert.match(rule, /background/); assert.match(rule, /box-shadow/); assert.match(rule, /transform:scale/);
});
