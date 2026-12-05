'use strict';
// Ajudantes para os testes do modo online: entradas, gestos de toque, quedas de rede e partidas completas.
const L = require('./netlib');
const { V, NetOf, lcg } = L;

/** Entradas leves (a partida dura ~1600 passos). */
function gentle(seed) { const r = lcg(seed); return (P) => { for (const h of [P.A, P.B]) { if (h.state() !== 'VERSUS') continue; if (r() % 40 === 0) V(h).input(V(h).me(), (r() >>> 20) % 5); } }; }

/** Motor de reconexão falso: o cliente (B) faz join; o anfitrião (A) só aceita se estiver ouvindo (listen). Chame uma vez por passo antes de P.tick. */
function linker(P) {
  let joins = 0, listens = 0, pj = false, pl = false;
  return () => {
    if ((P.T.a.listened || 0) > listens) { listens = P.T.a.listened; pl = true; }
    if ((P.T.b.joins || 0) > joins) { joins = P.T.b.joins; pj = true; }
    if (pj && !P.T.b.down && NetOf(P.B).st === 'reconnecting') {
      pj = false;
      if (pl && NetOf(P.A).st === 'reconnecting') { pl = false; P.T.a.closed = P.T.b.closed = false; NetOf(P.A)._ev({ e: 'connected', peer: 'b' }); NetOf(P.B)._ev({ e: 'connected', peer: 'a' }); }
      else NetOf(P.B)._ev({ e: 'error', msg: 'recusada' });
    }
  };
}
/** Rede fora do ar (mensagens em trânsito se perdem). notify: 1 = só A recebe "closed", 2 = só B, 3 = os dois, 0 = ninguém percebe. */
function outage(P, notify) {
  P.q.ab.length = 0; P.q.ba.length = 0; P.T.a.down = P.T.b.down = true; P.T.a.closed = P.T.b.closed = true;
  if (notify & 1) NetOf(P.A)._ev({ e: 'closed', why: 'Conexão encerrada' }); if (notify & 2) NetOf(P.B)._ev({ e: 'closed', why: 'Conexão encerrada' });
}

/** Dedo virtual de um aparelho: gera os mesmos eventos de ponteiro do app (o relógio performance.now é o `now` do aparelho). */
function finger(h) {
  const C = h.get('CELL'), ui = { closest: () => null };
  const f = {
    C, x: 200, y: 300,
    down(id = 1, x = 200, y = 300) { f.x = x; f.y = y; h.fire('pointerdown', { pointerId: id, clientX: x, clientY: y, target: ui }); },
    move(id = 1, dx = 0, dy = 0) { f.x += dx; f.y += dy; h.fire('pointermove', { pointerId: id, clientX: f.x, clientY: f.y }); },
    up(id = 1) { h.fire('pointerup', { pointerId: id, clientX: f.x, clientY: f.y }); },
    cancel(id = 1) { h.fire('pointercancel', { pointerId: id, clientX: f.x, clientY: f.y }); },
    /** Arrasta para baixo até ligar a queda suave. */
    pull(id = 1) { f.move(id, 0, C * 1.4); },
    /** Arrasta para o lado n células. */
    slide(id = 1, n = 1) { f.move(id, n * C * 0.95 * 1.05, 0); },
  };
  return f;
}
/** Roda até os dois lados terminarem (ou estourar o limite de passos). */
function runOver(P, inp, max = 12000) { for (let i = 0; i < max && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp); return P; }
/** Estado resumido do tabuleiro local (para comparar movimentos). */
const me = (h) => V(h).B[V(h).me()];


/** Duração em minutos (anfitrião escolhe) + partida iniciada nos dois aparelhos. */
function begin(opt = {}) { const P = L.pair(opt); NetOf(P.A).mins = opt.mins || 10; return L.startMatch(P); }
/** Avança n quadros mantendo o relógio de toque (performance.now) igual ao relógio da simulação. */
function tick(P, n = 1, inp) { for (let i = 0; i < n; i++) { P.A.now = P.B.now = P.step() * 1000 / 60; P.tick(1, inp); } }
/** Aplica o mesmo cenário nos dois aparelhos e refaz o ponto de volta da correção no tick atual. */
function both(P, fn) { for (const h of [P.A, P.B]) { fn(V(h), h); V(h).net.snaps[V(h).ticks] = V(h).snap(); } }
/** Jogador "humano" que mexe só com gestos de toque (mover, girar, hard drop, hold, queda suave, toque perdido, 2 dedos, cancelamento). */
function bot(seed, opts = {}) {
  const r = lcg(seed), st = [0, 1].map(() => ({ id: 0, down: false, until: 0 })), fs = {};
  return (P) => {
    [P.A, P.B].forEach((h, k) => {
      if (h.state() !== 'VERSUS' || V(h).over || V(h).net.link === false) return;
      const s = st[k], f = fs[k] || (fs[k] = finger(h)), t = P.step();
      if (s.down && t >= s.until) { f.up(s.id); s.down = false; return; }
      if (s.down || r() % (opts.rate || 9) !== 0) return;
      const g = (r() >>> 20) % 9, x = 120 + (r() % 160), y = 250 + (r() % 120); s.id = (s.id % 7) + 1;
      if (g === 0 || g === 1) { f.down(s.id, x, y); f.slide(s.id, g ? 1 + (r() % 3) : -(1 + (r() % 3))); f.up(s.id); }
      else if (g === 2) { f.down(s.id, x, y); f.up(s.id); }                                               // toque: girar
      else if (g === 3) { f.down(s.id, x, y); f.move(s.id, 0, f.C * 3); f.up(s.id); }                    // deslizar rápido para baixo: hard drop
      else if (g === 4) { f.down(s.id, x, y); f.move(s.id, 0, -f.C * 3); f.up(s.id); }                   // para cima: hold
      else if (g === 5) { f.down(s.id, x, y); f.pull(s.id); s.down = true; s.until = t + 4 + (r() % 25); }       // queda suave segurando
      else if (g === 6 && opts.lost !== false) { f.down(s.id, x, y); f.pull(s.id); }                       // toque perdido (nunca sobe): o próximo toque assume
      else if (g === 7) { f.down(s.id, x, y); f.down(s.id % 7 + 1, x + 20, y); f.slide(s.id % 7 + 1, 1); f.up(s.id % 7 + 1); s.id = s.id % 7 + 1; }
      else { f.down(s.id, x, y); f.pull(s.id); f.cancel(s.id); }
    });
  };
}
module.exports = Object.assign({}, L, { gentle, linker, outage, finger, runOver, me, begin, tick, both, bot });
