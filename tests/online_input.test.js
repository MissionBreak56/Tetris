'use strict';
// Online: controles nunca ficam "mortos" nem a queda suave presa (peças caindo sem controle depois de algumas partidas).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./harness');
const { pair, startMatch, NetOf, V, finger, gentle, runOver, me, lcg } = require('./onlinelib');

const ready = (opt) => { const P = startMatch(pair(opt)); P.tick(25); return P; };
const soft = (P) => [V(P.A).net.soft[0], V(P.A).B[0].soft, V(P.B).B[0].soft];

test('toque que "sumiu" (sem pointerup/pointercancel: gesto do sistema, 3 dedos…) não bloqueia os próximos: o novo toque manda', () => {
  const P = ready(), a = P.A, f = finger(a);
  a.now = 1000; f.down(1); P.tick(20);                                   // o 1º dedo nunca "sobe" para o app
  a.now = 5000; f.down(2); const x0 = me(a).active.x; f.slide(2, 3); P.tick(4);
  assert.ok(me(a).active.x > x0, 'a peça acompanhou o novo toque (x ' + x0 + ' → ' + me(a).active.x + ')');
  f.up(2); f.down(3); const x1 = me(a).active.x; f.slide(3, -2); P.tick(4); assert.ok(me(a).active.x < x1, 'e o seguinte também');
  assert.equal(V(P.A).boards, undefined); assert.equal(V(P.B).B[0].active.x, me(a).active.x, 'o oponente vê o mesmo');
});
test('toque perdido com a queda suave ligada: ao tocar de novo ela é solta na hora (antes: ficava presa e a peça caía sem parar)', () => {
  const P = ready(), a = P.A, f = finger(a);
  a.now = 1000; f.down(1); f.pull(1); P.tick(3); assert.deepEqual(soft(P), [true, true, true]);
  a.now = 1100; f.down(2); P.tick(3); assert.deepEqual(soft(P), [false, false, false], 'novo toque soltou a queda suave do toque perdido');
});
test('soltar o dedo durante a pausa/contagem (estado ≠ VERSUS) agora envia SOFT_OFF (antes era descartado e a queda suave ficava presa)', () => {
  const P = ready(), a = P.A, f = finger(a);
  f.down(1); f.pull(1); P.tick(3); assert.equal(V(a).net.soft[0], true);
  for (const st of ['PAUSED', 'COUNT']) {
    P.A.setState(st); P.tick(1); const before = V(a).net.out.length;
    assert.equal(V(a).input(0, 4), false, 'outras ações continuam bloqueadas em ' + st); assert.equal(V(a).input(0, 7), true, 'SOFT_OFF passa em ' + st);
    assert.equal(V(a).net.soft[0], false); assert.ok(V(a).net.out.length > before || V(a).net.out.length === 0);
    V(a).net.soft[0] = true;                                                 // volta ao cenário para o próximo estado
  }
  P.A.setState('PAUSED'); f.up(1); assert.equal(V(a).net.soft[0], false, 'dedo soltou na pausa'); P.A.setState('VERSUS'); P.tick(10); assert.deepEqual(soft(P), [false, false, false]);
});
test('pausa online combinada com o dedo na tela: queda suave e toques pendentes são soltos ao entrar e ao sair da pausa', () => {
  const P = ready(), a = P.A, b = P.B, f = finger(a);
  f.down(1); f.pull(1); P.tick(3); assert.equal(V(a).net.soft[0], true);
  assert.equal(NetOf(a).pzRequest(), true); for (let i = 0; i < 10; i++) P.tick(1); NetOf(b).pzAnswer(true); for (let i = 0; i < 20; i++) P.tick(1);
  assert.equal(NetOf(a).pz.st, 'paused'); assert.equal(NetOf(b).pz.st, 'paused'); assert.equal(V(a).net.soft[0], false, 'soltou ao pausar'); assert.equal(V(a).touch[0], null, 'sem toque pendente');
  f.move(1, 0, 5); f.up(1);                                                 // o dedo ainda estava na tela e sobe durante a pausa
  NetOf(a).pzReady(); NetOf(b).pzReady(); for (let i = 0; i < 30; i++) P.tick(1);
  assert.equal(P.A.state(), 'VERSUS'); assert.equal(P.B.state(), 'VERSUS'); P.tick(60); assert.deepEqual(soft(P), [false, false, false], 'depois de voltar, nada preso');
  const f2 = finger(a); const x0 = me(a).active.x; f2.down(5); f2.slide(5, 2); P.tick(4); assert.ok(me(a).active.x > x0, 'controles respondem depois da pausa');
});
test('rede de segurança: queda suave ligada sem dedo nem tecla é solta sozinha; dedo parado há mais de 2,5 s também (toque perdido)', () => {
  const P = ready(), a = P.A, f = finger(a);
  V(a).input(0, 6); assert.equal(V(a).net.soft[0], true, 'ligada sem toque (ex.: estado perdido)');
  P.tick(3); assert.deepEqual(soft(P), [false, false, false], 'sem dedo nem tecla: solta logo no quadro seguinte');
  a.now = 10000; f.down(1); f.pull(1); P.tick(3); assert.equal(V(a).net.soft[0], true, 'com o dedo na tela vale');
  a.now = 11000; P.tick(5); assert.equal(V(a).net.soft[0], true, 'dedo parado por 1 s ainda vale');
  a.now = 13000; f.move(1, 0, 1); P.tick(5); assert.equal(V(a).net.soft[0], true, 'micro-movimento mantém o toque vivo');
  a.now = 16000; P.tick(3); assert.deepEqual(soft(P), [false, false, false], 'sem nenhum evento por 3 s: toque perdido, solta');
  assert.equal(V(a).touch[0], null);
});
test('teclado: ArrowDown mantém a queda suave (não é solta pela segurança) e keyup solta', () => {
  const P = ready(), a = P.A; a.key('ArrowDown'); P.tick(5); assert.equal(V(a).net.soft[0], true); a.now = 99999; P.tick(10); assert.equal(V(a).net.soft[0], true, 'tecla segurada vale mesmo sem eventos de toque');
  a.keyUp('ArrowDown'); P.tick(3); assert.deepEqual(soft(P), [false, false, false]);
});
test('perder o foco/ir para segundo plano solta a queda suave e esquece o toque (online)', () => {
  for (const ev of ['blur']) {
    const P = ready(), a = P.A, f = finger(a); f.down(1); f.pull(1); P.tick(3); assert.equal(V(a).net.soft[0], true);
    a.fire(ev, {}); P.tick(3); assert.deepEqual(soft(P), [false, false, false], ev); assert.equal(V(a).touch[0], null);
  }
});
test('o código também escuta visibilitychange (segundo plano) no online e no solo', () => {
  const fs = require('node:fs'), path = require('node:path'), J = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'js');
  assert.match(fs.readFileSync(path.join(J, 'versus.js'), 'utf8'), /visibilitychange', \(\) => \{ if \(Versus.active\) Versus.releaseTouches/);
  assert.match(fs.readFileSync(path.join(J, 'core', 'input.js'), 'utf8'), /visibilitychange',\(\)=>\{ if\(document.hidden\)/);
});
test('gestos normais continuam iguais: mover, girar (toque), hard drop e hold funcionam e a queda suave liga/desliga com o dedo', () => {
  const P = ready(), a = P.A, f = finger(a), g = () => me(a);
  a.now = 0; f.down(1); const x0 = g().active.x; f.slide(1, 2); P.tick(3); assert.equal(g().active.x, x0 + 2); f.pull(1); P.tick(2); assert.equal(g().soft, true); f.move(1, 0, -f.C * 1.2); P.tick(2); assert.equal(g().soft, false, 'subiu o dedo: solta'); a.now = 900; f.up(1);
  const rot0 = g().active.rot; a.now = 2000; f.down(2, 100, 300); a.now = 2050; f.up(2); P.tick(3); assert.notEqual(g().active.rot, rot0, 'toque rápido gira');
  const p0 = g().pieces; a.now = 3000; f.down(3); a.now = 3040; f.move(3, 0, f.C * 3); a.now = 3060; f.up(3); P.tick(4); assert.ok(g().pieces > p0, 'deslizar rápido para baixo = hard drop'); assert.deepEqual(soft(P), [false, false, false]);
  a.now = 4000; f.down(4); a.now = 4040; f.move(4, 0, -f.C * 3); a.now = 4060; f.up(4); P.tick(3); assert.equal(typeof g().held, 'string', 'deslizar para cima = hold');
});
test('fuzz de gestos online: sequências aleatórias (inclusive toques perdidos, 2 dedos, pausa, foco) nunca deixam a queda suave presa nem os controles mortos, e os aparelhos seguem iguais', () => {
  for (let k = 0; k < 12; k++) {
    const r = lcg(500 + k), P = startMatch(pair({ lat: k % 5, jitter: k % 3, seed: 70 + k })), a = P.A, f = finger(a); let t = 0, now = 0, nid = 1;
    const ev = ['down', 'move', 'slide', 'pull', 'up', 'cancel', 'lose', 'tick', 'tick', 'tick', 'blur', 'pause'];
    for (let i = 0; i < 260 && !V(a).over; i++) {
      const e = ev[r() % ev.length]; now += 20 + (r() % 400); a.now = now;
      if (e === 'down') { f.down(nid = (nid % 6) + 1, 100 + (r() % 200), 200 + (r() % 200)); } else if (e === 'move') { f.move(nid, (r() % 5 - 2) * 12, (r() % 5 - 2) * 12); } else if (e === 'slide') { f.slide(nid, (r() % 3) - 1); } else if (e === 'pull') { f.pull(nid); }
      else if (e === 'up') { f.up(nid); } else if (e === 'cancel') { f.cancel(nid); } else if (e === 'lose') { /* o toque some sem evento algum */ } else if (e === 'blur') { a.fire('blur', {}); }
      else if (e === 'pause') { if (NetOf(a).pz.st === 'none' && r() % 3 === 0) NetOf(a).pzRequest(); }
      else P.tick(1 + (r() % 4)); P.tick(1); t++;
    }
    P.A.setState(P.A.state() === 'PAUSED' ? 'VERSUS' : P.A.state());
    a.now += 5000; if (!V(a).over) { P.tick(8); assert.equal(V(a).net.soft[0], false, 'sem soft preso (k=' + k + ')'); const f2 = finger(a); a.now += 100; f2.down(9); const x0 = me(a).active.x; f2.slide(9, 1); P.tick(3); if (!me(a).overDone && NetOf(a).pz.st === 'none') assert.ok(me(a).active.x !== x0 || me(a).active.x === 9, 'controles vivos (k=' + k + ')'); }
  }
});
test('solo: toque perdido não bloqueia os próximos e a queda suave presa é solta (dedo parado, sem toque, sair do app)', () => {
  const h = load(1); h.sb.newGame(1); h.setState('PLAY'); const f = finger(h), G = () => h.G();
  h.now = 1000; f.down(1); f.pull(1); assert.equal(G().soft, true); h.now = 1100; f.down(2); assert.equal(G().soft, false, 'novo toque soltou a queda suave do perdido');
  const x0 = G().active.x; f.slide(2, 2); assert.ok(G().active.x > x0, 'o novo toque controla'); f.up(2);
  f.down(3); f.pull(3); assert.equal(G().soft, true); h.now = 1200; h.run('soloSoftGuard()'); assert.equal(G().soft, true, 'dedo recente vale'); h.now = 5000; h.run('soloSoftGuard()'); assert.equal(G().soft, false, 'dedo parado >2,5 s');
  h.run('act(A.SOFT_ON)'); h.run('soloSoftGuard()'); assert.equal(G().soft, false, 'sem dedo nem tecla');
  h.key('ArrowDown'); assert.equal(G().soft, true); h.run('soloSoftGuard()'); assert.equal(G().soft, true, 'tecla segurada'); h.keyUp('ArrowDown'); assert.equal(G().soft, false);
  f.down(4); f.pull(4); assert.equal(G().soft, true); h.fire('blur', {}); assert.equal(G().soft, false, 'perder o foco solta');
});
