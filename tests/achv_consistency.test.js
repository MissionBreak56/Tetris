'use strict';
// Conquistas: o contador "Desbloqueadas x/30" nunca pode mostrar mais do que o jogador realmente atingiu.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./harness');

const STATS = { all: { games: 120, lines: 6000, tetrises: 40, tspins: 30, bestLevel: 22, bestCombo: 6, perfect: 0, bestScore: 120000, playMs: 4000000 }, modes: { 5: { wins: 3 } } };
const text = (c) => (c.textContent || '') + (c.children || []).map(text).join('|');
function scenario(extra = {}) {
  const store = Object.assign({ tetris_stats: JSON.stringify(STATS), tetris_daily: JSON.stringify({ '2026-12-01': { done: true }, '2026-12-02': { done: true }, '2026-12-03': { done: true } }) }, extra);
  return load(1, store);
}
const allUnlocked = (at = 1764991080000) => JSON.stringify(Object.fromEntries(['first_game', 'games_10', 'games_50', 'time_1h', 'first_tetris', 'tetris_5', 'tetris_25', 'first_tspin', 'tspin_5', 'tspin_25', 'lines_100', 'lines_500', 'lines_1000', 'lines_2000', 'lines_5000', 'level_5', 'level_10', 'level_20', 'combo_4', 'combo_5', 'combo_8', 'perfect', 'score_10k', 'score_100k', 'sprint', 'daily_1', 'daily_7', 'versus_win', 'tourney_win', 'online_win'].map((id, i) => [id, at + i])));

test('marcadas como desbloqueadas sem a meta atingida (dado importado/alterado) voltam para "em andamento"; as legítimas ficam', () => {
  const h = scenario({ tetris_achv: allUnlocked() }); const A = h.get('Achv');
  assert.equal(Object.keys(A.load()).length, 30, 'tudo marcado antes');
  A.check(h.get('StatsMgr').load());
  const un = A.load(), left = ['combo_8', 'perfect', 'daily_7', 'versus_win', 'tourney_win', 'online_win'];
  for (const id of left) assert.equal(un[id], undefined, id + ' não foi atingida: volta para em andamento');
  assert.equal(Object.keys(un).length, 24, '24 realmente atingidas continuam'); for (const id of ['lines_5000', 'level_20', 'score_100k', 'combo_5', 'daily_1', 'sprint']) assert.ok(un[id], id + ' legítima continua');
  assert.deepEqual(Array.from(A.lastRevoked).sort(), left.slice().sort());
  const lost = plain(h.get('Store').getJSON('achvLost', {})); assert.deepEqual(Object.keys(lost).sort(), left.slice().sort(), 'datas originais guardadas');
});
test('tela Conquistas: contador, listas e aviso batem com a realidade (as restantes aparecem em "EM ANDAMENTO" com a barra)', () => {
  const h = scenario({ tetris_achv: allUnlocked() }); h.sb.openAchievements();
  const kids = h.els.sheetBody.children, all = kids.map(text).join('\n');
  assert.match(all, /Desbloqueadas\|24 \/ 30/); assert.match(all, /Ajuste: 6 conquista\(s\) estavam marcadas sem a meta atingida/);
  const heads = kids.filter((c) => c.className === 'sec').map((c) => c.textContent); assert.deepEqual(heads, ['EM ANDAMENTO', 'CONCLUÍDAS']);
  const rows = kids.filter((c) => /achv/.test(c.className)), todo = rows.filter((c) => !/done/.test(c.className)); assert.equal(todo.length, 6); for (const n of ['Combo 8', 'Perfect Clear', 'Semana de desafios', 'Vencedor do Versus', 'Campeão de torneio', 'Vencedor online']) assert.ok(todo.some((c) => text(c).includes(n)), n + ' em andamento');
  assert.ok(todo.some((c) => /6 \/ 8/.test(text(c))), 'Combo 8 mostra 6 / 8'); assert.ok(todo.some((c) => /3 \/ 7/.test(text(c))), 'Semana de desafios mostra 3 / 7');
  h.sb.openAchievements(); assert.match(h.els.sheetBody.children.map(text).join('\n'), /Desbloqueadas\|24 \/ 30/, 'reabrir mantém o resultado');
});
test('estatísticas ausentes/em branco nunca apagam conquistas (leitura falha ≠ jogador sem progresso)', () => {
  const h = load(1, { tetris_achv: allUnlocked() }); const A = h.get('Achv');
  A.check({ all: { games: 0 }, modes: {} }); A.check(null); A.check({}); A.check({ all: null, modes: {} });
  assert.equal(Object.keys(A.load()).length, 30); assert.deepEqual(Array.from(A.lastRevoked), []);
  const h2 = load(1, { tetris_achv: allUnlocked(), tetris_stats: '{lixo' }); h2.get('Achv').check(h2.get('StatsMgr').load()); assert.equal(Object.keys(h2.get('Achv').load()).length, 30, 'stats corrompidas = padrão em branco = não mexe');
});
test('se a meta voltar a ser atingida, a data ORIGINAL é restaurada e as estrelas não são concedidas de novo', () => {
  const h = scenario({ tetris_achv: allUnlocked(), tetris_rewards: JSON.stringify({ m_perfect_1: { n: 3, t: 1 } }) }); const A = h.get('Achv'), R = h.get('Rewards'); A.check(h.get('StatsMgr').load());
  const original = plain(h.get('Store').getJSON('achvLost', {})).perfect; assert.ok(original); const stars = R.stars();
  const better = JSON.parse(JSON.stringify(STATS)); better.all.perfect = 2; better.all.bestCombo = 9; const fresh = plain(A.check(better));
  assert.ok(fresh.some((f) => f.id === 'perfect') && fresh.some((f) => f.id === 'combo_8')); assert.equal(A.load().perfect, original, 'data original restaurada'); assert.equal(R.stars(), stars, 'sem estrelas duplicadas'); assert.equal(fresh.find((f) => f.id === 'perfect').reward, 0, 'já resgatadas');
  assert.equal(plain(h.get('Store').getJSON('achvLost', {})).perfect, undefined, 'saiu da lista de perdidas');
});
test('o fluxo normal continua igual: desbloquear ao atingir a meta, recompensa uma vez, nada revogado', () => {
  const h = load(1, { tetris_stats: JSON.stringify(STATS) }); const A = h.get('Achv'); const f1 = plain(A.check(h.get('StatsMgr').load())); assert.ok(f1.length >= 20); assert.deepEqual(Array.from(A.lastRevoked), []);
  const un1 = plain(A.load()); assert.deepEqual(plain(A.check(h.get('StatsMgr').load())), [], 'nada novo'); assert.deepEqual(plain(A.load()), un1, 'datas intactas'); assert.equal(plain(h.get('Store').getJSON('achvLost', {})).combo_8, undefined);
  assert.equal(h.sb.openAchievements === undefined, false); h.sb.openAchievements(); assert.doesNotMatch(h.els.sheetBody.children.map(text).join('\n'), /Ajuste:/, 'sem aviso quando nada foi corrigido');
});
test('backup/restauração leva achvLost junto; o desafio diário guarda ~13 meses (a conquista de 7 desafios não encolhe por poda)', () => {
  const h = scenario({ tetris_achv: allUnlocked() }); h.get('Achv').check(h.get('StatsMgr').load()); const B = h.get('Backup'), t = B.text(); assert.equal(B.parse(t).ok, true);
  const h2 = load(1); assert.equal(h2.get('Backup').restore(t).ok, true); assert.equal(Object.keys(plain(h2.get('Store').getJSON('achvLost', {}))).length, 6);
  const d = load(1); for (let i = 0; i < 380; i++) { const day = new Date(2026, 0, 1 + i); d.get('Daily').record({ daily: d.get('Daily').dateKey(day), win: true, score: 1, ms: 1 }); }
  assert.equal(d.get('Daily').count(), 380, 'nenhum dia antigo foi podado em 380 dias');
});
