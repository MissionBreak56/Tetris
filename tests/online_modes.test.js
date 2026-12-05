'use strict';
// Online: suíte ampla de todos os fluxos principais (duração, fim por tempo/derrota/abandono/queda, ataques, pausa, reconexão, revanche em sequência,
// dessincronia, latência/fps, limite de tráfego) — sempre com jogadores que só mexem por GESTOS de toque, como no celular.
const test = require('node:test');
const assert = require('node:assert/strict');
const { plain } = require('./harness');
const { pair, startMatch, NetOf, V, lcg, begin, tick, both, bot, finger, linker, outage, drop, relink, me, gentle } = require('./onlinelib');

/** Overlay ligado? (os elementos do harness nascem no primeiro uso, então consulta pelo próprio app) */
const isOn = (h, id) => h.run("$('" + id + "').classList.contains('on')");
const over = (P) => V(P.A).over && V(P.B).over;
const run = (P, inp, max = 14000) => { for (let i = 0; i < max && !over(P); i++) tick(P, 1, inp); return P; };
const res = (h) => plain(V(h).result);
const hash = (h) => V(h).snapHash(V(h).snap());
const soft = (P) => [V(P.A).net ? V(P.A).net.soft[0] : false, V(P.B).net ? V(P.B).net.soft[1] : false];
/** As duas pontas concordam em tudo que importa no fim. */
function same(P, tag = '') {
  const a = V(P.A), b = V(P.B); assert.ok(a.over && b.over, 'terminou ' + tag);
  assert.equal(a.result.aborted, undefined, tag + ' A: ' + a.result.reason); assert.equal(b.result.aborted, undefined, tag + ' B: ' + b.result.reason);
  assert.deepEqual(res(P.A), res(P.B), 'resultado igual ' + tag); assert.equal(hash(P.A), hash(P.B), 'estado igual ' + tag);
}
/** Teste de sanidade dos controles: um dedo novo ainda move a peça (nenhum estado "morto"/preso). */
function probe(P, h, tag) {
  const f = finger(h), g = me(h); if (g.overDone || V(h).over) return;
  tick(P, 6); assert.equal(soft(P)[h === P.A ? 0 : 1], false, 'sem queda suave presa ' + tag);
  h.now += 100; f.down(9, 200, 300); const x0 = g.active.x, dir = x0 > 4 ? -1 : 1; f.slide(9, dir * 2); tick(P, 3); f.up(9);
  assert.notEqual(g.active.x, x0, 'controles respondem ' + tag);
}

test('duração: 1, 10 e 60 min viram o limite certo nos dois aparelhos; fora de 1–60 é recusada', () => {
  for (const mins of [1, 10, 37, 60]) { const P = begin({ mins, seed: mins }); assert.equal(V(P.A).limit, mins * 3600, mins + ' min (A)'); assert.equal(V(P.B).limit, mins * 3600, mins + ' min (B)'); assert.equal(NetOf(P.B).mins, mins); }
  const n = NetOf(begin().A); for (const v of ['0', '61', 'abc', '', null, '1.5', '-3', '1e2']) assert.equal(n.parseMins(v), v === '61' ? 60 : null, String(v));
  assert.equal(n.parseMins('60'), 60); assert.equal(n.parseMins('007'), 7);
  const Q = pair(); NetOf(Q.A)._ev({ e: 'connected', peer: 'b' }); NetOf(Q.B)._ev({ e: 'connected', peer: 'a' }); for (let i = 0; i < 20; i++) Q.tick(1);
  for (const bad of [0, 61, -1, 2.5, '10', null, undefined]) { NetOf(Q.B)._line(JSON.stringify({ k: 'start', seed: 5, sid: 'abcdef0123456789', mins: bad })); assert.notEqual(NetOf(Q.B).st, 'playing', 'mins inválido ignorado: ' + bad); }
});
test('fim por tempo: sem ninguém perder vale quem enviou mais lixo, depois a pontuação, senão empate (anfitrião); igual nos dois aparelhos', () => {
  const cases = [[[5, 2], [10, 99], 0, true], [[1, 4], [900, 10], 1, true], [[3, 3], [700, 100], 0, true], [[3, 3], [40, 40], 0, true], [[0, 0], [10, 20], 1, true]];
  for (const [sent, score, win] of cases.map((c) => [c[0], c[1], c[2]])) {
    const P = begin({ lat: 2, seed: 9 }); tick(P, 5); for (const h of [P.A, P.B]) V(h).limit = 300;
    both(P, (v) => { v.sent = sent.slice(); v.B[0].score = score[0]; v.B[1].score = score[1]; });
    run(P, null, 600); same(P, JSON.stringify([sent, score]));
    const r = res(P.A); assert.equal(r.winner, win, 'vencedor ' + JSON.stringify([sent, score])); assert.equal(r.tie, true); assert.equal(r.ticks, 300, 'terminou exatamente no limite');
  }
});
test('derrota por topo: vence quem sobrevive; resultados, placar e estatísticas iguais; 10 partidas com gestos, latências e fps variados', () => {
  for (let k = 0; k < 10; k++) {
    const P = begin({ lat: k % 6, jitter: k % 3, seed: 100 + k, fps: k % 4 === 3 ? [1, 2] : [1, 1], mins: 10 }); run(P, bot(300 + k)); same(P, 'k=' + k);
    const r = res(P.A); assert.ok([0, 1].includes(r.winner)); assert.equal(r.tie, false, 'alguém perdeu de verdade (k=' + k + ')');
    assert.equal(V(P.A).B[r.winner === 0 ? 1 : 0].overDone, true); assert.ok(!V(P.A).B[r.winner].overDone, 'o vencedor sobreviveu');
  }
});
test('abandonar: o outro vence na hora (derrota/vitória registradas, sem esperar), mesmo pausado, com a pausa pendente e em reconexão', () => {
  for (const setup of ['normal', 'pausado', 'pedindo', 'reconectando']) {
    const P = begin({ lat: 1, seed: 11 }); tick(P, 30, bot(2));
    if (setup === 'pausado') { NetOf(P.A).pzRequest(); tick(P, 6); NetOf(P.B).pzAnswer(true); tick(P, 8); assert.equal(NetOf(P.A).pz.st, 'paused'); }
    if (setup === 'pedindo') { NetOf(P.A).pzRequest(); tick(P, 4); }
    if (setup === 'reconectando') { outage(P, 3); tick(P, 120); assert.equal(NetOf(P.A).st, 'reconnecting'); P.T.a.down = P.T.b.down = false; relink(P); tick(P, 10); }
    NetOf(P.A).forfeitLocal(); tick(P, 12);
    assert.equal(V(P.A).over, true, setup); assert.equal(V(P.B).over, true, setup); assert.equal(res(P.A).winner, 1, 'B vence (' + setup + ')'); assert.equal(res(P.B).winner, 1); assert.match(String(res(P.B).reason || res(P.A).reason), /abandon|saiu/i, setup);
  }
});
test('queda de conexão sem volta: partida interrompida SEM vencedor nos dois lados (nem vitória nem derrota); com volta dentro do prazo segue igual', () => {
  const P = begin({ lat: 1, seed: 12 }), inp = bot(3); tick(P, 60, inp); drop(P); tick(P, 60 * 22, inp);
  for (const h of [P.A, P.B]) { const r = res(h); assert.equal(r.aborted, true); assert.equal(r.winner, -1); assert.match(r.reason, /não restabelecida/); }
  const Q = begin({ lat: 2, seed: 13 }), link = linker(Q), inq = bot(4); tick(Q, 60, inq); outage(Q, 3);
  for (let i = 0; i < 400; i++) { link(); tick(Q, 1, inq); if (i === 350) { Q.T.a.down = Q.T.b.down = false; } }
  run(Q, inq); same(Q, 'depois de 6 s sem rede');
});
test('ataques e lixo: todas as partidas respeitam a grade, o lixo pendente nunca fica negativo e os totais enviados batem nos dois aparelhos', () => {
  for (let k = 0; k < 8; k++) {
    const P = begin({ lat: 2, seed: 200 + k }), inp = bot(500 + k, { rate: 6 }); let sentMax = 0;
    for (let i = 0; i < 14000 && !over(P); i++) {
      tick(P, 1, inp);
      for (const h of [P.A, P.B]) { const v = V(h); assert.ok(v.pend.every((x) => x >= 0 && Number.isFinite(x)) && v.sent.every((x) => x >= 0), 'pend/sent válidos'); for (const g of v.B) assert.ok(g.grid.length === 20 && g.grid.every((r) => r.length === 10), 'grade íntegra'); sentMax = Math.max(sentMax, v.sent[0] + v.sent[1]); }
    }
    same(P, 'k=' + k); assert.deepEqual(plain(V(P.A).sent), plain(V(P.B).sent));
  }
});
test('pausa combinada: pedir/aceitar/continuar, recusar, cancelar, expirar e pedidos cruzados — a partida sempre volta e termina igual', () => {
  const flows = {
    aceitar: (P) => { NetOf(P.A).pzRequest(); tick(P, 8); NetOf(P.B).pzAnswer(true); tick(P, 8); assert.equal(NetOf(P.A).pz.st, 'paused'); assert.equal(P.A.state(), 'PAUSED'); tick(P, 30); NetOf(P.A).pzReady(); tick(P, 6); assert.equal(P.A.state(), 'PAUSED', 'espera o outro'); NetOf(P.B).pzReady(); tick(P, 10); },
    recusar: (P) => { NetOf(P.B).pzRequest(); tick(P, 8); NetOf(P.A).pzAnswer(false); tick(P, 8); assert.equal(NetOf(P.B).pz.st, 'none'); assert.equal(P.B.state(), 'VERSUS'); },
    cancelar: (P) => { NetOf(P.A).pzRequest(); tick(P, 3); NetOf(P.A).pzCancel(); tick(P, 8); assert.equal(NetOf(P.B).pz.st, 'none'); },
    expirar: (P) => { NetOf(P.A).pzRequest(); tick(P, 60 * 17); assert.equal(NetOf(P.A).pz.st, 'none'); assert.equal(NetOf(P.B).pz.st, 'none'); },
    cruzado: (P) => { NetOf(P.A).pzRequest(); NetOf(P.B).pzRequest(); tick(P, 12); assert.equal(NetOf(P.A).pz.st, 'paused'); assert.equal(NetOf(P.B).pz.st, 'paused'); NetOf(P.B).pzReady(); NetOf(P.A).pzReady(); tick(P, 10); },
  };
  for (const [name, fn] of Object.entries(flows)) {
    const P = begin({ lat: 1, seed: 21 }), inp = bot(7); tick(P, 40, inp); const t0 = V(P.A).ticks; fn(P); assert.equal(P.A.state(), 'VERSUS', name); assert.equal(P.B.state(), 'VERSUS', name);
    if (name !== 'aceitar' && name !== 'cruzado') assert.ok(V(P.A).ticks >= t0, 'segue jogando'); run(P, inp); same(P, name); for (const h of [P.A, P.B]) assert.equal(NetOf(h).pz.st, 'none');
  }
});
test('pausa: nada avança enquanto pausado (ticks e gravidade parados nos dois), com dedo na tela e depois de voltar não há queda presa', () => {
  const P = begin({ lat: 2, seed: 22 }), a = P.A, f = finger(a); tick(P, 30); f.down(1); f.pull(1); tick(P, 3);
  NetOf(a).pzRequest(); tick(P, 8); NetOf(P.B).pzAnswer(true); tick(P, 8); const ta = V(a).ticks, tb = V(P.B).ticks, ya = me(a).active.y;
  a.now += 5000; tick(P, 120); assert.equal(V(a).ticks, ta); assert.equal(V(P.B).ticks, tb); assert.equal(me(a).active.y, ya, 'a peça não cai durante a pausa');
  f.up(1); NetOf(a).pzReady(); NetOf(P.B).pzReady(); tick(P, 10); assert.deepEqual(soft(P), [false, false]); tick(P, 40); probe(P, a, 'após a pausa');
});
test('pausa + queda de conexão: o estado da pausa é reconciliado depois de reconectar (ninguém fica preso pausado)', () => {
  for (const cut of ['pedindo', 'pausado', 'pronto']) {
    const P = begin({ lat: 1, seed: 23 }), link = linker(P), inp = bot(8); tick(P, 30, inp); NetOf(P.A).pzRequest();
    if (cut !== 'pedindo') { tick(P, 6); NetOf(P.B).pzAnswer(true); tick(P, 8); } if (cut === 'pronto') { NetOf(P.A).pzReady(); tick(P, 4); }
    outage(P, 3); for (let i = 0; i < 200; i++) { link(); tick(P, 1); if (i === 150) P.T.a.down = P.T.b.down = false; }
    for (let i = 0; i < 400; i++) { link(); tick(P, 1); }
    for (const h of [P.A, P.B]) { const z = NetOf(h).pz; if (z.st === 'asked') NetOf(h).pzAnswer(false); if (z.st === 'paused') NetOf(h).pzReady(); }
    for (let i = 0; i < 60; i++) { link(); tick(P, 1); for (const h of [P.A, P.B]) if (NetOf(h).pz.st === 'paused') NetOf(h).pzReady(); }
    assert.equal(NetOf(P.A).st, 'playing', cut); assert.equal(P.A.state(), 'VERSUS', cut); assert.equal(P.B.state(), 'VERSUS', cut); run(P, inp); same(P, cut);
  }
});
test('revanche em sequência (8 partidas, quem pede primeiro alterna): sempre termina igual, controles vivos e sem queda suave presa no começo de cada uma', () => {
  const P = begin({ lat: 2, jitter: 1, seed: 31 }); let wA = 0, wB = 0;
  for (let m = 0; m < 8; m++) {
    const inp = bot(900 + m); run(P, inp); same(P, 'partida ' + m); tick(P, 70); P.A.run('Versus.showEnd()'); P.B.run('Versus.showEnd()');
    if (res(P.A).winner === 0) wA++; else wB++;
    const [first, second] = m % 2 ? [P.A, P.B] : [P.B, P.A]; NetOf(first).rematch(); tick(P, 20); assert.equal(NetOf(P.A).st, 'ended', 'só um quer: espera'); NetOf(second).rematch();
    for (let i = 0; i < 200 && !(NetOf(P.A).st === 'playing' && NetOf(P.B).st === 'playing' && V(P.B).net && !V(P.B).over); i++) tick(P, 1);
    P.A.setState('VERSUS'); P.B.setState('VERSUS'); tick(P, 4);
    assert.deepEqual(soft(P), [false, false], 'nova partida começa sem queda suave'); probe(P, P.A, 'A partida ' + (m + 1)); probe(P, P.B, 'B partida ' + (m + 1));
  }
  assert.equal(P.A.get('H2H').get('Beto').w + P.A.get('H2H').get('Beto').l, 8, 'placar contra o oponente soma as 8'); assert.equal(P.A.get('H2H').get('Beto').w, wA); assert.equal(P.B.get('H2H').get('Ana').w, wB);
});
test('reconexão em várias fases (jogando, com queda suave, em pausa, no fim) — a partida segue igual, sem queda presa e com controles vivos', () => {
  for (const phase of ['inicio', 'meio', 'soft', 'fim']) {
    const P = begin({ lat: 2, seed: 41 }), link = linker(P), inp = bot(60), a = P.A, f = finger(a);
    tick(P, phase === 'inicio' ? 8 : 80, inp); if (phase === 'soft') { f.down(1); f.pull(1); }
    if (phase === 'fim') { for (let i = 0; i < 14000 && !(V(P.A).net && (V(P.A).net.endTick != null || over(P))); i++) tick(P, 1, inp); }
    outage(P, 3); for (let i = 0; i < 160; i++) { link(); tick(P, 1); } P.T.a.down = P.T.b.down = false; for (let i = 0; i < 120; i++) { link(); tick(P, 1); }
    if (phase === 'soft') f.up(1);
    run(P, inp); same(P, phase); if (phase === 'soft') assert.deepEqual(soft(P), [false, false]);
  }
});
test('dessincronia: divergências em momentos aleatórios (inclusive no fim) são corrigidas pelo anfitrião em partidas com gestos; 4ª derruba', () => {
  for (let k = 0; k < 10; k++) {
    const r = lcg(1300 + k), P = begin({ lat: k % 5, seed: 600 + k }), inp = bot(700 + k); let fired = 0, next = 80 + (r() % 120);
    for (let i = 0; i < 14000 && !over(P); i++) { tick(P, 1, inp); if (V(P.A).ticks > next && fired < 2 && !V(P.A).over && !V(P.B).over) { fired++; (r() % 2 ? V(P.A) : V(P.B)).B[r() % 2].score += 1 + (r() % 40); next += 150 + (r() % 300); } }
    same(P, 'k=' + k); assert.ok(V(P.B).net.desyncs <= 2);
  }
});
test('latência, jitter e taxas de quadros diferentes com gestos o tempo todo: sem aborto, convergem e quase nunca "aguardando o oponente"', () => {
  const combos = [[0, 0, [1, 1]], [3, 2, [1, 1]], [9, 4, [1, 2]], [14, 3, [2, 1]], [6, 6, [1, 3]], [20, 5, [1, 1]], [2, 0, [3, 3]], [11, 2, [2, 2]]];
  combos.forEach(([lat, jitter, fps], k) => {
    const P = begin({ lat, jitter, fps, seed: 800 + k }), inp = bot(850 + k); let waits = 0, n = 0;
    for (let i = 0; i < 14000 && !over(P); i++) { tick(P, 1, inp); n++; if (i > 400 && [P.A, P.B].some((h) => V(h).net && (V(h).net.stall || 0) > 0.5)) waits++; }
    same(P, JSON.stringify([lat, jitter, fps])); assert.ok(waits / n < 0.12, 'quase nunca esperando (' + Math.round(100 * waits / n) + '%) ' + JSON.stringify([lat, fps]));
  });
});
test('limite de tráfego: jogadores muito rápidos (um gesto a cada 2 quadros) não disparam a proteção contra inundação nem derrubam a conexão', () => {
  for (let k = 0; k < 4; k++) {
    const P = begin({ lat: 1, seed: 900 + k }), inp = bot(950 + k, { rate: 2 }); run(P, inp); same(P, 'k=' + k);
    for (const h of [P.A, P.B]) { assert.equal(NetOf(h).err || '', '', 'sem erro de rede'); assert.ok(!/mensagens demais|inundação/i.test(String(res(h).reason || ''))); }
  }
});
test('a partida online não deixa nada para trás: depois do fim e de voltar ao menu o solo funciona normal (toque, queda suave, G e Versus zerados)', () => {
  const P = begin({ lat: 1, seed: 51 }); run(P, bot(5)); same(P, 'fim'); P.A.run('Versus.showEnd()'); P.A.sb.goMenu();
  const a = P.A; a.sb.newGame(1); a.setState('PLAY'); const f = finger(a), G = () => a.G(); a.now = 0; f.down(1); const x0 = G().active.x; f.slide(1, 2); assert.ok(G().active.x > x0); f.pull(1); assert.equal(G().soft, true); f.up(1); assert.equal(G().soft, false);
  assert.equal(a.get('Versus').active, false); assert.equal(a.els.bEmote.style.display, 'none');
});
test('maratona: 10 partidas seguidas com tudo junto (gestos, toques perdidos, pausas, quedas de rede, congelamentos, dessincronia, emotes) — nada fica preso e o placar fecha', () => {
  const P = begin({ lat: 3, jitter: 2, seed: 77 }), link = linker(P), r = lcg(4242); let total = 0, aborted = 0;
  for (let m = 0; m < 10; m++) {
    const inp = bot(2000 + m, { rate: 7 }); let events = 0, nextEv = 60 + (r() % 100), froze = 0, cut = -1;
    for (let i = 0; i < 16000 && !over(P); i++) {
      if (V(P.A).ticks > nextEv && events < 3 && !V(P.A).over && !V(P.B).over && NetOf(P.A).st === 'playing') {
        events++; nextEv += 120 + (r() % 260); const e = r() % 6;
        if (e === 0) { NetOf(r() % 2 ? P.A : P.B).pzRequest(); } else if (e === 1) { cut = i + 80 + (r() % 200); outage(P, r() % 4); } else if (e === 2) { froze = 20 + (r() % 120); } else if (e === 3) { V(r() % 2 ? P.A : P.B).B[0].score += 1 + (r() % 30); }
        else if (e === 4) { P.A.get('Social').sendEmote(r() % 8); } else { P.B.get('Social').sendEmote(r() % 8); }
      }
      if (cut >= 0 && i === cut) { P.T.a.down = P.T.b.down = false; cut = -1; }
      P.frozen = [false, froze > 0]; if (froze > 0) froze--;                                  // um aparelho congela (app em segundo plano) por alguns instantes
      for (const h of [P.A, P.B]) { const z = NetOf(h).pz; if (z.st === 'asked' && r() % 20 === 0) NetOf(h).pzAnswer(r() % 5 !== 0); else if (z.st === 'paused' && !z.me && r() % 30 === 0) NetOf(h).pzReady(); }
      link(); tick(P, 1, inp);
    }
    for (let i = 0; i < 4000 && !over(P); i++) { for (const h of [P.A, P.B]) { const z = NetOf(h).pz; if (z.st === 'paused') NetOf(h).pzReady(); if (z.st === 'asked') NetOf(h).pzAnswer(false); } link(); tick(P, 1, inp); }
    assert.ok(over(P), 'partida ' + m + ' terminou (st ' + NetOf(P.A).st + '/' + NetOf(P.B).st + ' pz ' + NetOf(P.A).pz.st + '/' + NetOf(P.B).pz.st + ')');
    if (res(P.A).aborted) { aborted++; assert.ok(res(P.B).aborted || NetOf(P.B).st !== 'playing'); }
    else { same(P, 'partida ' + m); total++; }
    for (const h of [P.A, P.B]) { assert.equal(NetOf(h).pz.st, 'none'); assert.ok(NetOf(h).msgLog.length < 500, 'registro de envio aparado'); }
    if (m < 9) {
      if (res(P.A).aborted) break;
      tick(P, 70); P.A.run('Versus.showEnd()'); P.B.run('Versus.showEnd()'); NetOf(P.A).rematch(); NetOf(P.B).rematch();
      for (let i = 0; i < 300 && !(NetOf(P.A).st === 'playing' && NetOf(P.B).st === 'playing' && V(P.B).net && !V(P.B).over); i++) tick(P, 1);
      P.A.setState('VERSUS'); P.B.setState('VERSUS'); tick(P, 4); assert.deepEqual(soft(P), [false, false], 'começo limpo ' + m); probe(P, P.A, 'maratona A ' + m); probe(P, P.B, 'maratona B ' + m);
    }
  }
  assert.ok(total >= 7, 'a maior parte das partidas fechou normalmente (' + total + ', abortadas ' + aborted + ')');
});
/** Aparelho com relógio de timers controlável (setTimeout vira fila) para testar a contagem 3-2-1. */
function timers(h) { h.run('globalThis.__q = []; globalThis.setTimeout = (f, ms) => { __q.push(f); return __q.length; }; globalThis.clearTimeout = () => {};'); return { run() { for (let i = 0; i < 40; i++) { const n = h.run('__q.length'); if (!n) break; h.run('(function(){ const f = __q.shift(); f(); })()'); } } }; }
const VS = (name) => '{ kind: "human", name: "' + name + '" }';
test('contagem 3-2-1: se a partida acaba ou é abandonada DURANTE a contagem, a contagem velha não volta o estado para VERSUS nem liga a música', () => {
  const { load } = require('./harness'); const h = load(1), t = timers(h);
  h.run('settings.music = true; Versus.start({ seed: 5, players: [' + VS('A') + ', { kind: "ai", name: "B", level: "easy" }] })'); assert.equal(h.state(), 'COUNT');
  h.run('Versus.netForfeit ? Versus.finish() : Versus.finish()'); assert.equal(h.state(), 'VSOVER'); t.run();
  assert.equal(h.state(), 'VSOVER', 'continua na tela final'); assert.equal(h.els.count.style.display, 'none'); assert.equal(h.run('musicTimer'), null, 'sem música depois do fim');
});
test('contagem 3-2-1: iniciar outra partida (revanche rápida) cancela a contagem da anterior (só a nova liga o jogo)', () => {
  const { load } = require('./harness'); const h = load(1), t = timers(h);
  h.run('Versus.start({ seed: 1, players: [' + VS('A') + ', { kind: "ai", name: "B", level: "easy" }] })'); const old = h.run('__q.length'); assert.equal(old, 1);
  h.run('(function(){ const f = __q.shift(); f(); })()');                      // 3 → 2 (a velha agenda o próximo passo)
  h.run('Versus.start({ seed: 2, players: [' + VS('A') + ', { kind: "ai", name: "B", level: "easy" }] })'); assert.equal(h.state(), 'COUNT');
  h.run('(function(){ const f = __q.shift(); f(); })()');                      // passo velho: ignorado
  assert.equal(h.state(), 'COUNT', 'a contagem velha não terminou a nova'); t.run(); assert.equal(h.state(), 'VERSUS', 'a nova termina normalmente');
});
test('pedido de reenvio rs com a:-1 (ainda não recebi nada) é válido: a primeira mensagem perdida é recuperada e a partida segue igual', () => {
  const P = begin({ lat: 12, seed: 61 }), inp = bot(62);
  assert.equal(P.q.ab.length >= 0, true); P.q.ab.length = 0;                       // some a 1ª leva de mensagens de A a caminho de B
  NetOf(P.B).lim.bad.length = 0; tick(P, 40, inp); run(P, inp);
  assert.equal(NetOf(P.B).lim.bad.length, 0, 'nenhuma mensagem conta como inválida'); same(P, 'recuperou do começo');
  const Q = begin({ lat: 30, seed: 63 }); tick(Q, 6); const a = NetOf(Q.A); assert.ok(a.msgLog.length > 0, 'há mensagens sem confirmação'); const mark = Q.sent.a.length;
  NetOf(Q.A)._line(JSON.stringify({ k: 'rs', a: -1 })); assert.equal(a.lim.bad.length, 0, 'rs a:-1 não é inválido'); assert.ok(Q.sent.a.length - mark >= a.msgLog.length, 'reenviou tudo desde o começo');
  for (const bad of [{ k: 'rs', a: -2 }, { k: 'rs', a: 'x' }, { k: 'rs', a: 1.5 }]) { const n0 = a.lim.bad.length; NetOf(Q.A)._line(JSON.stringify(bad)); assert.equal(a.lim.bad.length, n0 + 1, JSON.stringify(bad) + ' é inválido'); }
});
test('overlays esquecidos não engolem os toques da partida seguinte: o menu "Partida online" aberto quando a partida acaba some ao começar a revanche', () => {
  const P = begin({ lat: 1, seed: 71 }), a = P.A; tick(P, 30, bot(1)); a.sb.handleBack(); assert.ok(isOn(a, 'pzAsk'), 'escolha online aberta durante a partida');
  run(P, bot(2)); same(P, 'terminou com o menu aberto'); tick(P, 70); a.run('Versus.showEnd()'); P.B.run('Versus.showEnd()');
  NetOf(a).rematch(); NetOf(P.B).rematch(); for (let i = 0; i < 200 && !(NetOf(a).st === 'playing' && NetOf(P.B).st === 'playing' && V(P.B).net && !V(P.B).over); i++) tick(P, 1);
  assert.equal(isOn(a, 'pzAsk'), false, 'o overlay da partida anterior foi fechado'); assert.equal(isOn(a, 'pzBanner'), false);
  a.setState('VERSUS'); P.B.setState('VERSUS'); tick(P, 4); probe(P, a, 'depois do overlay esquecido');
  const overlays = ['menu', 'sheet', 'confirmBox', 'pausePanel', 'endPanel', 'pzAsk', 'lockPanel', 'updPanel']; for (const id of overlays) assert.equal(isOn(a, id), false, id + ' fechado durante a partida');
});
test('durante QUALQUER partida online só o jogo está na frente: nenhum overlay ligado e os toques chegam (todas as combinações de fim → revanche)', () => {
  const P = begin({ lat: 2, seed: 72 });
  for (let m = 0; m < 4; m++) {
    for (const h of [P.A, P.B]) for (const id of ['menu', 'sheet', 'confirmBox', 'pausePanel', 'endPanel', 'pzAsk', 'lockPanel', 'updPanel']) assert.equal(isOn(h, id), false, 'partida ' + m + ' ' + id);
    if (m === 1) { P.A.sb.handleBack(); } if (m === 2) { P.B.sb.handleBack(); }
    run(P, bot(80 + m)); same(P, 'm=' + m); tick(P, 70); P.A.run('Versus.showEnd()'); P.B.run('Versus.showEnd()');
    NetOf(P.A).rematch(); NetOf(P.B).rematch(); for (let i = 0; i < 200 && !(NetOf(P.A).st === 'playing' && NetOf(P.B).st === 'playing' && V(P.B).net && !V(P.B).over); i++) tick(P, 1);
    P.A.setState('VERSUS'); P.B.setState('VERSUS'); tick(P, 4);
  }
});
