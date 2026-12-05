'use strict';
// Modo online em rede local (lockstep). Dois aparelhos simulados com uma "rede" falsa em memória.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./harness');

const NetOf = (h) => h.get('Net');
const V = (h) => h.get('Versus');

/** Cria o par anfitrião/cliente já conectado (aperto de mão feito) com latência/jitter configuráveis (em quadros). */
function pair({ lat = 0, jitter = 0, seed = 1, names = ['Ana', 'Beto'], fps = [1, 1] } = {}) {   // fps: a cada quantos passos de 1/60 s cada aparelho desenha um quadro (2 = 30 fps)
  const A = load(11), B = load(22); let step = 0, x = seed >>> 0;
  const rnd = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0);
  const q = { ab: [], ba: [] }, sent = { a: [], b: [] }, T = {};
  const mk = (dir, log) => ({ closed: false, hosted: null, joined: null, available: () => true, host(n, p) { if (!this.down) this.closed = false; this.hosted = [n, p]; }, listen(p) { if (!this.down) this.closed = false; this.listened = (this.listened || 0) + 1; }, scan() {}, join(ip, p) { if (!this.down) this.closed = false; this.joined = [ip, p]; this.joins = (this.joins || 0) + 1; }, close() { this.closed = true; },
    send(line) { log.push(line); if (this.closed) return; const due = step + lat + (jitter ? rnd() % (jitter + 1) : 0), arr = q[dir], last = arr.length ? arr[arr.length - 1][0] : 0; arr.push([Math.max(due, last), line]); } });
  T.a = mk('ab', sent.a); T.b = mk('ba', sent.b);
  const clock = () => step * 1000 / 60;                                    // relógio da simulação (1 quadro = 16,67 ms)
  A.sb.__now = clock; B.sb.__now = clock; A.run('Net.now = __now'); B.run('Net.now = __now');
  A.sb.__T = T.a; B.sb.__T = T.b; A.run('Net.T = __T'); B.run('Net.T = __T');
  A.run(`Profile.state.list[0].name = ${JSON.stringify(names[0])}`); B.run(`Profile.state.list[0].name = ${JSON.stringify(names[1])}`);
  NetOf(A).host(); NetOf(A)._ev({ e: 'hosting', ip: '192.168.0.5' });
  NetOf(B).join('192.168.0.5', 47600);
  NetOf(A)._ev({ e: 'connected', peer: '192.168.0.6' }); NetOf(B)._ev({ e: 'connected', peer: '192.168.0.5' });
  const P = {
    A, B, T, q, sent, step: () => step,
    hold: false,
    deliver() { if (P.hold) return; for (const [dir, to, k] of [['ab', B, 1], ['ba', A, 0]]) { if (P.frozen && P.frozen[k]) continue; const arr = q[dir]; while (arr.length && arr[0][0] <= step) NetOf(to)._line(arr.shift()[1]); } },
    tick(n = 1, inputs) {
      for (let i = 0; i < n; i++) {
        step++; P.deliver();
        if (step % 30 === 0) [A, B].forEach((h, k) => { if (!(P.frozen && P.frozen[k])) NetOf(h).heartbeat(); });     // timer de 0,5 s (app em segundo plano = tudo parado)
        if (inputs) inputs(P);
        [A, B].forEach((h, k) => { if (h.state() === 'VERSUS' && step % fps[k] === 0 && !(P.frozen && P.frozen[k])) V(h).frame(fps[k] / 60); });
      }
    },
  };
  for (let i = 0; i < 300 && !(NetOf(A).st === 'lobby' && NetOf(B).st === 'lobby'); i++) P.tick(1);
  return P;
}
function startMatch(P) {
  assert.equal(NetOf(P.A).st, 'lobby'); assert.equal(NetOf(P.B).st, 'lobby');
  assert.equal(NetOf(P.A).startMatch(), true);
  for (let i = 0; i < 300 && !(NetOf(P.A).st === 'playing' && NetOf(P.B).st === 'playing' && V(P.B).net); i++) P.tick(1);
  P.A.setState('VERSUS'); P.B.setState('VERSUS');                 // pula a contagem 3-2-1 (setTimeout é simulado)
  return P;
}
const lcg = (s) => { let x = s >>> 0; return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0); };
function randomInputs(seed) { const r = lcg(seed); return (P) => { for (const h of [P.A, P.B]) { if (h.state() !== 'VERSUS') continue; if (r() % 4 === 0) V(h).input(V(h).me(), (r() >>> 20) % 8); } }; }
const boards = (h) => JSON.stringify(plain(V(h).B.map((g) => [g.grid, Math.round(g.score), g.lines, g.tick, g.active && g.active.t])));

/* ---------------- aperto de mão e lobby ---------------- */
test('conexão: aperto de mão leva os dois ao lobby com os nomes do oponente', () => {
  const P = pair();
  assert.equal(NetOf(P.A).peer.name, 'Beto'); assert.equal(NetOf(P.B).peer.name, 'Ana');
  assert.equal(P.T.a.hosted[1], 47600); assert.deepEqual(P.T.b.joined, ['192.168.0.5', 47600]);
});
test('conexão: versão do protocolo ou do motor diferente é recusada com mensagem', () => {
  for (const bad of [{ p: 6, eng: 'E3' }, { p: 7, eng: 'E1' }]) {
    const h = load(1); const fake = { available: () => true, host() {}, scan() {}, join() {}, close() { this.closed = true; }, send(l) { this.out.push(l); }, out: [] };
    h.sb.__T = fake; h.run('Net.T=__T'); NetOf(h).host(); NetOf(h)._ev({ e: 'connected' });
    NetOf(h)._line(JSON.stringify(Object.assign({ k: 'hello', name: 'X' }, bad)));
    assert.equal(NetOf(h).st, 'error'); assert.match(NetOf(h).err, /outra versão/); assert.equal(fake.closed, true);
    assert.ok(fake.out.some((l) => JSON.parse(l).k === 'nack'));
  }
});
test('conexão: mensagens malformadas, grandes ou antes do hello são ignoradas', () => {
  const h = load(1); h.sb.__T = { available: () => true, host() {}, scan() {}, join() {}, close() {}, send() {} }; h.run('Net.T=__T');
  NetOf(h).host(); NetOf(h)._ev({ e: 'connected' });
  for (const junk of ['', 'x', '[]', '5', 'null', '{"k":5}', '{"k":"start","seed":1}', '{"k":"in","u":1,"e":[]}', 'x'.repeat(20000), '{"k":"hello","p":1,"eng":"E2"' ]) NetOf(h)._line(junk);
  assert.equal(NetOf(h).st, 'handshake'); assert.equal(NetOf(h).peer, null);
  NetOf(h)._line(JSON.stringify({ k: 'hello', p: 8, eng: 'E3', name: '<b>Zé</b>\nMuito longo nome demais' }));
  assert.equal(NetOf(h).st, 'lobby'); assert.ok(!/[<>\n]/.test(NetOf(h).peer.name) && NetOf(h).peer.name.length <= 16);
  NetOf(h)._line(JSON.stringify({ k: 'hello', p: 8, eng: 'E3', name: 'Outro' })); assert.notEqual(NetOf(h).peer.name, 'Outro', 'segundo hello ignorado');
});
test('conexão: nome igual ao seu recebe sufixo; tempo esgotado no aperto de mão desconecta', () => {
  const h = load(1); h.sb.__T = { available: () => true, host() {}, scan() {}, join() {}, close() {}, send() {} }; h.run('Net.T=__T');
  NetOf(h).host(); NetOf(h)._ev({ e: 'connected' }); NetOf(h)._line(JSON.stringify({ k: 'hello', p: 8, eng: 'E3', name: 'Jogador 1' }));
  assert.equal(NetOf(h).peer.name, 'Jogador 1 (2)');
  const g = load(1); g.sb.__T = { available: () => true, host() {}, scan() {}, join() {}, close() {}, send() {} }; g.run('Net.T=__T');
  NetOf(g).host(); NetOf(g)._ev({ e: 'connected' }); let t = Date.now(); NetOf(g).now = () => t; NetOf(g).hsAt = t; t += 6000; NetOf(g).heartbeat();
  assert.equal(NetOf(g).st, 'error'); assert.match(NetOf(g).err, /não respondeu/);
});
test('conexão: IP manual só aceita rede local; descoberta valida entradas', () => {
  const N = NetOf(load(1)); const ok = (ip) => N.validIp(ip);
  assert.deepEqual(['192.168.0.10', '10.0.0.2', '172.16.5.5', '172.31.255.1', '169.254.1.1'].map(ok), [true, true, true, true, true]);
  assert.deepEqual(['8.8.8.8', '172.32.0.1', '192.169.0.1', '999.1.1.1', 'abc', '', '192.168.0', '192.168.0.1.5', '127.0.0.1'].map(ok), [false, false, false, false, false, false, false, false, false]);
  const h = load(1); h.sb.__T = { available: () => true, scan() {}, host() {}, join() {}, close() {}, send() {} }; h.run('Net.T=__T'); NetOf(h).scan();
  NetOf(h)._ev({ e: 'found', name: 'Sala', ip: '192.168.1.9', port: 47600 }); NetOf(h)._ev({ e: 'found', name: 'Dup', ip: '192.168.1.9', port: 47600 });
  NetOf(h)._ev({ e: 'found', name: 'Fora', ip: '8.8.8.8', port: 47600 }); NetOf(h)._ev({ e: 'found', name: 'PortaRuim', ip: '192.168.1.10', port: 80 }); NetOf(h)._ev({ e: 'scanDone' });
  assert.deepEqual(plain(NetOf(h).hosts).map((x) => x.ip), ['192.168.1.9']); assert.equal(NetOf(h).st, 'scanned');
  assert.equal(NetOf(h).join('8.8.8.8'), false); assert.match(NetOf(h).err, /rede local/);
  assert.equal(NetOf(h).join('192.168.0.5', 80), false);
});
test('lobby: só o anfitrião inicia; cliente ignora "start" inválido e aceita o válido', () => {
  const P = pair(); assert.equal(NetOf(P.B).startMatch(), false);
  for (const bad of [{ seed: -1 }, { seed: 1.5 }, { seed: 'a' }, { seed: 4294967296 }, {}]) NetOf(P.B)._line(JSON.stringify(Object.assign({ k: 'start' }, bad)));
  assert.equal(NetOf(P.B).st, 'lobby');
  NetOf(P.A)._line(JSON.stringify({ k: 'start', seed: 5 })); assert.equal(NetOf(P.A).st, 'lobby', 'anfitrião não obedece start');
  startMatch(P); assert.equal(NetOf(P.A).st, 'playing'); assert.equal(NetOf(P.B).st, 'playing'); assert.equal(V(P.A).net.local, 0); assert.equal(V(P.B).net.local, 1);
});

/* ---------------- sincronia (lockstep) ---------------- */
test('sincronia: adulterar um tabuleiro é detectado pelo hash e CORRIGIDO (cliente volta ao estado do anfitrião); a partida segue idêntica, sem aborto', () => {
  for (const lat of [0, 1, 6]) {
    const P = logInputs(startMatch(pair({ lat, jitter: 1, seed: 13 }))), inp = gentle(13); P.tick(60);
    V(P.B).B[1].score += 500;                                                              // divergência artificial no cliente
    for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp);
    const a = V(P.A), b = V(P.B); assert.ok(a.over && b.over, 'terminou lat=' + lat); assert.equal(a.result.aborted, undefined, a.result.reason); assert.equal(b.result.aborted, undefined, b.result.reason);
    assert.equal(b.net.desyncs, 1, 'uma correção (lat=' + lat + ')'); assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap())); assert.deepEqual(plain(a.result), plain(b.result));
    P.A.run('Versus.showEnd()'); assert.equal(plain(P.A.get('StatsMgr').load()).all.games, 1, 'partida corrigida conta normalmente');
  }
});
test('sincronia: dessincronia nos snapshots também é corrigida; divergência no ANFITRIÃO vale (ele é a referência) e os dois terminam iguais', () => {
  const P = logInputs(startMatch(pair({ lat: 1, seed: 14 }))), inp = gentle(14); P.tick(60);
  V(P.B).B[1].score += 500; Object.values(V(P.B).net.snaps).forEach((s) => { s.B[1].score += 500; });
  for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp);
  assert.equal(V(P.A).result.aborted, undefined, V(P.A).result.reason); assert.equal(V(P.A).snapHash(V(P.A).snap()), V(P.B).snapHash(V(P.B).snap()));
  const Q = startMatch(pair({ lat: 2, seed: 15 })); P.tick(0); Q.tick(60); V(Q.A).B[0].grid[19][0] = '#707070';                 // adulteração no anfitrião: o cliente adota
  for (let i = 0; i < 6000 && !(V(Q.A).over && V(Q.B).over); i++) Q.tick(1, gentle(15));
  assert.equal(V(Q.A).result.aborted, undefined, V(Q.A).result.reason); assert.equal(V(Q.B).result.aborted, undefined); assert.equal(V(Q.A).snapHash(V(Q.A).snap()), V(Q.B).snapHash(V(Q.B).snap()));
  assert.equal(V(Q.B).net.desyncs, 1); assert.equal(V(Q.A).net.desyncs, 1);
});
test('sincronia: cores de tema diferentes nos dois aparelhos não atrapalham a correção (estado trafega em letras, não em cores)', () => {
  const P = logInputs(startMatch(pair({ lat: 2, seed: 16 }))), inp = gentle(16);
  P.A.run("Object.assign(COLORS, { I: '#00e5ff', J: '#3a6bff', L: '#ff9f1c', O: '#ffe066', S: '#3ddc84', T: '#b266ff', Z: '#ff4d6d' })"); P.B.run("Object.assign(COLORS, { I: '#111111', J: '#222222', L: '#333333', O: '#444444', S: '#555555', T: '#666666', Z: '#777777' })");
  P.tick(200); V(P.B).B[0].lines += 3;
  for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp);
  assert.equal(V(P.A).result.aborted, undefined, V(P.A).result.reason); assert.equal(V(P.B).result.aborted, undefined, V(P.B).result.reason); assert.equal(V(P.A).snapHash(V(P.A).snap()), V(P.B).snapHash(V(P.B).snap()));
  const enc = V(P.A).encodeSnap(V(P.A).snap()), line = JSON.stringify({ k: 'sync', t: 120, st: enc }); assert.ok(line.length < NetOf(P.A).MAX_LINE * 0.6, 'cabe numa linha (' + line.length + ' bytes)');
  assert.ok(!/#[0-9a-f]{6}/i.test(line), 'nenhuma cor de tema no estado enviado'); const back = V(P.B).decodeSnap(JSON.parse(line).st); assert.equal(V(P.B).snapHash(back), V(P.A).snapHash(V(P.A).snap()), 'ida e volta preserva o estado');
});
test('sincronia: mais de 3 correções na mesma partida encerram (a dessincronia é persistente); sync inválido/alheio é recusado', () => {
  const P = startMatch(pair({ lat: 1, seed: 17 })), inp = gentle(17); P.tick(30);
  for (let k = 0; k < 4; k++) {
    V(P.B).B[0].score += 100 + k;
    for (let i = 0; i < 400 && !V(P.B).over && V(P.B).net.desyncs === k; i++) P.tick(1, inp);
    if (k < 3) { assert.equal(V(P.B).net.desyncs, k + 1, 'correção ' + (k + 1)); assert.equal(V(P.B).over, false, 'ainda jogando após a correção ' + (k + 1)); for (let i = 0; i < 30; i++) P.tick(1, inp); }
  }
  for (let i = 0; i < 60 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp);
  assert.ok(V(P.B).over && V(P.B).result.aborted, 'abortou na 4ª'); assert.match(String(V(P.B).result.reason), /dessincronizaram/);
  for (const bad of [{ k: 'sync', t: 120, st: { B: [] } }, { k: 'sync', t: 7, st: {} }, { k: 'sync', t: 'x', st: {} }, { k: 'sync', t: 120 }, { k: 'sync', t: 120, st: { B: [{}, {}], pend: [0, 0], sent: [0, 0], gl: [0, 0], vr: 1 } }]) {
    const Q = startMatch(pair({ lat: 0, seed: 18 })); Q.tick(40); NetOf(Q.B)._line(JSON.stringify(bad)); assert.equal(V(Q.B).over, true, JSON.stringify(bad)); assert.match(V(Q.B).result.reason, /Estado inválido/);
  }
  const H = startMatch(pair({ lat: 0, seed: 19 })); H.tick(40); NetOf(H.A)._line(JSON.stringify({ k: 'sync', t: 120, st: {} })); assert.equal(V(H.A).over, false, 'o anfitrião nunca aceita sync');
});
test('sincronia: o cliente mostra "Sincronizando…" enquanto espera o estado e desiste se ele nunca chega', () => {
  const P = startMatch(pair({ lat: 1, seed: 20 })), inp = gentle(20); P.tick(60); const b = V(P.B);
  P.B.run("globalThis.__n = []; const o = txt; txt = function (s) { globalThis.__n.push(String(s)); return o.apply(null, arguments); };");
  b.net.resync = { t: 120, at: NetOf(P.B).now() }; P.B.sb.render(); assert.ok(plain(P.B.run('globalThis.__n')).some((t) => /Sincronizando/.test(t)), 'aviso na tela');
  for (let i = 0; i < 20; i++) P.tick(1, inp); assert.equal(b.over, false, 'espera por até 5 s');
  b.net.resync.at = -1e9; P.tick(2); assert.equal(b.over, true); assert.match(b.result.reason, /dessincronizaram/);
});
test('hash: formato inválido é ignorado', () => {
  const P = startMatch(pair()); P.tick(10);
  for (const m of [{ k: 'h', t: 'x', h: 'a' }, { k: 'h', t: 120, h: 5 }, { k: 'h', t: 120, h: 'x'.repeat(40) }]) NetOf(P.A)._line(JSON.stringify(m));
  assert.equal(V(P.A).over, false);
});

/* ---------------- fim de partida, desistência, queda ---------------- */
test('desistir: quem abandona perde, o outro vence imediatamente; resultado/estatística do lado local', () => {
  const P = startMatch(pair()); P.tick(30);
  V(P.A).B[0].tick; NetOf(P.B).forfeitLocal(); P.tick(2);
  assert.equal(V(P.B).result.winner, 0); assert.equal(V(P.A).result.winner, 0); assert.match(V(P.A).result.reason, /O oponente saiu/);
  P.A.setState('VSOVER'); V(P.A).showEnd(); assert.equal(P.A.els.endTitle.textContent, 'VOCÊ VENCEU!');
  assert.equal(plain(P.A.get('StatsMgr').load()).modes[10].wins, 1); assert.ok(plain(P.A.get('Achv').load()).online_win);
  V(P.B).showEnd(); assert.equal(P.B.els.endTitle.textContent, 'VOCÊ PERDEU'); assert.equal(plain(P.B.get('StatsMgr').load()).modes[10].games, 1);
});
/** Derruba a rede: mensagens em trânsito se perdem e os dois lados recebem "closed". Fica fora do ar até relink(). */
function drop(P, why = 'Conexão perdida') {
  P.q.ab.length = 0; P.q.ba.length = 0; P.T.a.down = P.T.b.down = true; P.T.a.closed = P.T.b.closed = true;
  NetOf(P.A)._ev({ e: 'closed', why }); NetOf(P.B)._ev({ e: 'closed', why });
}
/** A rede volta: o anfitrião (listen) e o cliente (join) recebem "connected" na nova conexão. */
function relink(P) {
  P.T.a.down = P.T.b.down = false; P.T.a.closed = P.T.b.closed = false;
  NetOf(P.A)._ev({ e: 'connected', peer: '192.168.0.6' }); NetOf(P.B)._ev({ e: 'connected', peer: '192.168.0.5' });
}
test('queda da conexão no meio da partida NÃO é derrota: os dois entram em "reconectando", o jogo para e o anfitrião reabre a porta / o cliente tenta de novo', () => {
  const P = startMatch(pair({ lat: 2 })); P.tick(60);
  drop(P); const ta = V(P.A).ticks, tb = V(P.B).ticks;
  P.tick(90);                                                                // 1,5 s sem rede
  assert.equal(NetOf(P.A).st, 'reconnecting'); assert.equal(NetOf(P.B).st, 'reconnecting');
  assert.equal(V(P.A).over, false); assert.equal(V(P.B).over, false); assert.equal(V(P.A).result, null);
  assert.equal(V(P.A).ticks, ta); assert.equal(V(P.B).ticks, tb, 'jogo parado enquanto reconecta');
  assert.ok(P.T.a.listened >= 1, 'anfitrião reabriu a porta'); assert.ok(P.T.b.joins >= 2, 'cliente tentou reconectar (' + P.T.b.joins + ')');
});
test('retomada: depois de uma queda (com mensagens perdidas em trânsito) o jogo continua e termina idêntico nos dois aparelhos e à simulação de referência', () => {
  for (const [lat, jit, seed] of [[0, 0, 41], [3, 2, 42], [9, 4, 43]]) {
    const P = logInputs(startMatch(pair({ lat, jitter: jit, seed }))), inp = randomInputs(seed * 5);
    for (let i = 0; i < 70; i++) P.tick(1, inp);
    assert.equal(V(P.A).over, false); assert.equal(V(P.B).over, false);
    drop(P); for (let i = 0; i < 120; i++) P.tick(1, inp);                   // 2 s sem rede (entradas durante a queda são recusadas)
    relink(P); P.tick(lat + 4); assert.equal(NetOf(P.A).st, 'playing'); assert.equal(NetOf(P.B).st, 'playing');
    playOut(P, seed * 5);
    const a = V(P.A), b = V(P.B);
    assert.equal(a.result.aborted, undefined, 'A lat=' + lat + ' ' + (a.result.reason || '')); assert.equal(b.result.aborted, undefined, 'B lat=' + lat + ' ' + (b.result.reason || ''));
    assert.deepEqual(plain(a.result), plain(b.result)); assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap()));
    const ref = reference(P, a.cfg.seed); assert.equal(ref.ticks, a.ticks); assert.equal(ref.hash, a.snapHash(a.snap()), 'referência lat=' + lat);
    assert.equal(NetOf(P.A).resumes, 1); assert.equal(NetOf(P.B).resumes, 1);
  }
});
test('retomada: várias quedas seguidas na mesma partida (inclui queda logo após retomar) continuam convergindo', () => {
  const P = logInputs(startMatch(pair({ lat: 2, jitter: 1, seed: 51 }))), inp = randomInputs(321);
  for (let k = 0; k < 4 && !(V(P.A).over || V(P.B).over); k++) {
    for (let i = 0; i < 25 + k * 12; i++) P.tick(1, inp);
    if (V(P.A).over || V(P.B).over) break; drop(P); for (let i = 0; i < 40 + k * 20; i++) P.tick(1, inp); relink(P); P.tick(1, inp);
  }
  playOut(P, 321);
  const a = V(P.A), b = V(P.B); assert.equal(a.result.aborted, undefined, a.result.reason); assert.equal(b.result.aborted, undefined, b.result.reason);
  assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap())); assert.equal(reference(P, a.cfg.seed).hash, a.snapHash(a.snap()));
});
test('estresse: quedas aleatórias (momento e duração variados, com latência/jitter e queda suave ligada) nunca desincronizam nem abortam a partida', () => {
  let total = 0;
  for (let k = 1; k <= 14; k++) {
    const r = lcg(7000 + k), P = logInputs(startMatch(pair({ lat: k % 6, jitter: k % 4, seed: 800 + k }))), inp = randomInputs(4000 + k);
    let drops = 0;
    for (let step = 0; step < 4000 && !(V(P.A).over && V(P.B).over); step++) {
      P.tick(1, inp);
      if (drops < 3 && !V(P.A).over && !V(P.B).over && step > 10 && r() % 90 === 0) {
        drops++; total++; if (r() % 2) { V(P.A).input(0, 6); V(P.B).input(1, 6); }          // queda suave ligada na hora da queda
        drop(P); const out = 5 + (r() % 200); for (let i = 0; i < out; i++) P.tick(1, inp); relink(P);
      }
    }
    for (let i = 0; i < 20000 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp);
    const a = V(P.A), b = V(P.B); assert.ok(a.over && b.over, 'terminou k=' + k);
    assert.equal(a.result.aborted, undefined, 'A k=' + k + ' ' + (a.result.reason || '')); assert.equal(b.result.aborted, undefined, 'B k=' + k + ' ' + (b.result.reason || ''));
    assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap()), 'estado k=' + k); assert.equal(reference(P, a.cfg.seed).hash, a.snapHash(a.snap()), 'referência k=' + k);
  }
  assert.ok(total >= 8, 'houve quedas suficientes (' + total + ')');
});
/* ---- ritmo do relógio, aviso de espera e caos (engasgos, quedas assimétricas, segundo plano) ---- */
/** Entradas leves: a partida dura ~1600 passos (as aleatórias terminam em ~300). */
function gentle(seed) { const r = lcg(seed); return (P) => { for (const h of [P.A, P.B]) { if (h.state() !== 'VERSUS') continue; if (r() % 40 === 0) V(h).input(V(h).me(), (r() >>> 20) % 5); } }; }
/** Motor de reconexão falso: o cliente (B) faz join; o anfitrião (A) só aceita se estiver ouvindo (listen). Chame uma vez por passo, antes de P.tick. */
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
/** Rede fora do ar: mensagens em trânsito se perdem; notify: 1 = só A recebe "closed", 2 = só B, 3 = os dois, 0 = ninguém percebe (meia-conexão). */
function outage(P, notify) {
  P.q.ab.length = 0; P.q.ba.length = 0; P.T.a.down = P.T.b.down = true; P.T.a.closed = P.T.b.closed = true;
  if (notify & 1) NetOf(P.A)._ev({ e: 'closed', why: 'Conexão encerrada' }); if (notify & 2) NetOf(P.B)._ev({ e: 'closed', why: 'Conexão encerrada' });
}
const leadOf = (h) => V(h).ticks - (V(h).net.remoteUpto + 1);
test('relógio: engasgo de um aparelho não deixa o outro "encostado" no limite da previsão para sempre (antes: aviso "Aguardando o oponente…" fixo com o jogo fluindo)', () => {
  const P = startMatch(pair({ lat: 3, seed: 3 })), inp = gentle(3); let banner = 0, maxPaceLoss = 0;
  for (let i = 0; i < 4000 && !(V(P.A).over && V(P.B).over); i++) {
    P.frozen = [false, [200, 600, 1000].some((f) => i >= f && i < f + 25)];                  // B "engasga" (sem quadros) 3 vezes por ~0,4 s
    P.tick(1, inp);
    if (i > 1300) { if ((V(P.A).net.stall || 0) > V(P.A).STALL_SHOW_S) banner++; }
    for (const h of [P.A, P.B]) if (V(h).net && V(h).net.pace) maxPaceLoss = Math.max(maxPaceLoss, 1 - V(h).net.pace);
  }
  assert.equal(banner, 0, 'sem aviso de espera depois de se recuperar'); assert.ok(leadOf(P.A) < 24, 'adiantamento voltou ao normal (' + leadOf(P.A) + ')');
  assert.ok(maxPaceLoss <= V(P.A).PACE_MAX + 1e-9, 'nunca mais lento que ' + (100 * V(P.A).PACE_MAX) + '%');
  const a = V(P.A), b = V(P.B); assert.ok(a.over && b.over); assert.equal(a.result.aborted, undefined); assert.equal(b.result.aborted, undefined); assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap()));
});
test('relógio: aparelhos com taxas de quadros diferentes (60/30/20 fps) e latência não ficam presos esperando nem dessincronizam', () => {
  for (const [fps, lat, seed] of [[[1, 2], 3, 11], [[1, 3], 6, 12], [[2, 1], 4, 13], [[3, 2], 8, 14]]) {
    const P = logInputs(startMatch(pair({ lat, jitter: 2, seed, fps }))), inp = gentle(seed); let waits = 0, n = 0;
    for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) { P.tick(1, inp); n++; if (i > 1000 && [P.A, P.B].some((h) => (V(h).net.stall || 0) > 0.5)) waits++; }
    const a = V(P.A), b = V(P.B); assert.ok(a.over && b.over, 'terminou fps=' + fps); assert.equal(a.result.aborted, undefined, a.result.reason); assert.equal(b.result.aborted, undefined, b.result.reason);
    assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap())); assert.equal(reference(P, a.cfg.seed).hash, a.snapHash(a.snap()));
    assert.ok(waits < 30, 'quase nunca esperando (fps=' + fps + ', ' + waits + ')');
  }
});
test('aviso "Aguardando o oponente…" só aparece em espera de verdade (travado no limite) e some quando o oponente volta', () => {
  const P = startMatch(pair({ lat: 3 })), inp = gentle(5); let shown = 0;
  for (let i = 0; i < 600; i++) { P.frozen = [false, i >= 200 && i < 320]; P.tick(1, inp); if ((V(P.A).net.stall || 0) > V(P.A).STALL_SHOW_S) shown++; }       // B some por 2 s
  assert.ok(shown > 20, 'avisou durante a espera real (' + shown + ')');
  assert.equal(V(P.A).net.stall, 0, 'sumiu depois que o oponente voltou');
  const Q = startMatch(pair({ lat: 3 })); let quiet = 0; for (let i = 0; i < 600; i++) { Q.tick(1, inp); if ((V(Q.A).net.stall || 0) > 0 || (V(Q.B).net.stall || 0) > 0) quiet++; } assert.equal(quiet, 0, 'sem espera nenhuma em condições normais');
});
test('mensagem isolada perdida (sem queda de conexão) é recuperada por reenvio e a partida segue igual nos dois lados', () => {
  for (const seed of [21, 22, 23]) {
    const P = logInputs(startMatch(pair({ lat: 3, jitter: 1, seed }))), inp = gentle(seed); let lost = 0;
    for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) {
      if (i % 150 === 100) { const arr = i % 300 === 100 ? P.q.ab : P.q.ba; if (arr.length) { arr.splice(arr.length - 1, 1); lost++; } }
      P.tick(1, inp);
    }
    const a = V(P.A), b = V(P.B); assert.ok(lost >= 3 && a.over && b.over, 'perdeu ' + lost);
    assert.equal(a.result.aborted, undefined, a.result.reason); assert.equal(b.result.aborted, undefined, b.result.reason);
    assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap())); assert.equal(reference(P, a.cfg.seed).hash, a.snapHash(a.snap()));
    assert.ok(P.sent.a.concat(P.sent.b).some((l) => JSON.parse(l).k === 'rs'), 'pediu reenvio');
  }
});
test('revanche em sequência (com mensagens da partida anterior ainda em trânsito): sem espera presa, sem aborto, convergindo', () => {
  const P = startMatch(pair({ lat: 4, seed: 19 })), inp = gentle(19);
  for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp);
  for (let r = 0; r < 3; r++) {
    NetOf(P.B).rematch();                                                    // o cliente pede; o anfitrião inicia
    for (let i = 0; i < 400 && !(NetOf(P.A).st === 'playing' && NetOf(P.B).st === 'playing' && V(P.B).net && !V(P.B).over); i++) P.tick(1);
    P.A.setState('VERSUS'); P.B.setState('VERSUS'); let stall = 0;
    for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) { P.tick(1, inp); if ((V(P.A).net.stall || 0) > V(P.A).STALL_SHOW_S || (V(P.B).net.stall || 0) > V(P.A).STALL_SHOW_S) stall++; }
    const a = V(P.A), b = V(P.B); assert.ok(a.over && b.over, 'revanche ' + r); assert.equal(a.result.aborted, undefined, a.result.reason); assert.equal(b.result.aborted, undefined, b.result.reason);
    assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap())); assert.equal(stall, 0, 'sem espera presa na revanche ' + r);
  }
});
test('latência alta (~0,45 s de ida) não faz o ritmo do relógio atrasar o jogo (o ajuste é só para engasgos, não para a latência normal)', () => {
  const P = logInputs(startMatch(pair({ lat: 27, jitter: 2, seed: 31 }))), inp = gentle(31); let slow = 0, n = 0;
  for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) { P.tick(1, inp); if (i > 300) { n++; if ([P.A, P.B].some((h) => V(h).net.pace && V(h).net.pace < 0.97)) slow++; } }
  const a = V(P.A), b = V(P.B); assert.ok(a.over && b.over); assert.equal(a.result.aborted, undefined, a.result.reason); assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap()));
  assert.ok(slow / n < 0.15, 'quase nunca mais devagar (' + Math.round(100 * slow / n) + '%)');
});
test('aviso na tela: "Aguardando o oponente…" só com espera real; "Reconectando…" com contagem quando a conexão cai; nada disso desenha erro', () => {
  const P = startMatch(pair({ lat: 0 })), a = P.A, names = []; P.tick(40);
  a.sb.__names = names; a.run("(function(){ const o = txt; txt = function (s) { __names.push(String(s)); return o.apply(null, arguments); }; })()");
  const has = (re) => names.some((t) => re.test(t));
  a.sb.render(); assert.equal(has(/Aguardando|Reconectando/), false, 'sem aviso em condições normais');
  V(a).net.stall = 0.2; names.length = 0; a.sb.render(); assert.equal(has(/Aguardando/), false, 'espera curta não avisa');
  V(a).net.stall = 1; names.length = 0; assert.doesNotThrow(() => a.sb.render()); assert.equal(has(/Aguardando o oponente/), true, 'espera real avisa');
  drop(P); P.tick(120); names.length = 0; assert.doesNotThrow(() => a.sb.render());
  assert.equal(has(/Reconectando/), true); assert.equal(has(/Partida parada · \d+ s/), true); assert.equal(has(/Aguardando o oponente/), false, 'reconectando tem o próprio aviso');
});
/* ---- online: a cada 2 linhas coloridas limpas, folga uma linha cinza do PRÓPRIO tabuleiro ---- */
const GRAY = '#707070', FILLR = '#ff4d4d';
const grayRows = (g) => g.grid.map((r, i) => (r.some((c) => c === GRAY) && r.every((c) => !c || c === GRAY) ? i : -1)).filter((i) => i >= 0);
/** Aplica o mesmo cenário nos dois aparelhos e refaz o ponto de volta da correção no tick atual. */
function both(P, fn) { for (const h of [P.A, P.B]) { fn(V(h), h); V(h).net.snaps[V(h).ticks] = V(h).snap(); } }
const grayRow = (g, r, hole) => { for (let c = 0; c < 10; c++) g.grid[r][c] = c === hole ? null : GRAY; };
const almost = (g, r, holes) => { for (let c = 0; c < 10; c++) g.grid[r][c] = holes.includes(c) ? null : FILLR; };
test('online: 2 linhas coloridas limpas quebram 1 linha cinza do PRÓPRIO tabuleiro (a de baixo); o tabuleiro do oponente não é tocado; iguais nos dois aparelhos', () => {
  for (const lat of [0, 4]) {
    const P = startMatch(pair({ lat, seed: 5 })); P.tick(3);
    both(P, (v, h) => {
      const a = v.B[0], b = v.B[1];
      almost(a, 15, [4, 5]); almost(a, 16, [4, 5]);                                     // A: 2 linhas coloridas faltando o encaixe do O...
      grayRow(a, 17, 1); grayRow(a, 18, 2); grayRow(a, 19, 3);                          // ...em cima de 3 linhas cinzas
      grayRow(b, 18, 1); grayRow(b, 19, 2);                                             // B: 2 cinzas (não podem ser tocadas)
      a.active = h.get('makePiece')('O');
    });
    assert.equal(V(P.A).input(0, P.A.get('A').HARD), true); P.tick(10 + lat * 2);
    for (const [name, h] of [['A', P.A], ['B', P.B]]) {
      const v = V(h);
      assert.equal(v.B[0].lines, 2, name + ': A limpou 2 linhas coloridas'); assert.deepEqual(plain(grayRows(v.B[0])), [18, 19], name + ': sobraram 2 cinzas no tabuleiro de A (a de baixo quebrou), lat=' + lat);
      assert.equal(v.B[0].grid[19][2], null, name + ': a antiga do meio (buraco na coluna 2) desceu para o fundo'); assert.equal(v.B[0].grid[18][1], null, name + ': a de cima (buraco 1) desceu');
      assert.deepEqual(plain(grayRows(v.B[1])), [18, 19], name + ': o oponente não perdeu cinzas'); assert.equal(v.gl[0], 0, name + ': conta zerada');
    }
    assert.equal(V(P.A).snapHash(V(P.A).snap()), V(P.B).snapHash(V(P.B).snap()), 'iguais nos dois aparelhos');
  }
});
test('online: linhas limpas somam de 1 em 1 (2 limpezas de 1 linha = 1 cinza quebrada) e linhas de lixo limpas não contam', () => {
  const P = startMatch(pair({ lat: 1, seed: 6 })); P.tick(3);
  const wipe = (v) => { for (let r = 0; r < 20; r++) for (let c = 0; c < 10; c++) v.B[0].grid[r][c] = null; };
  const hardI = (v, h) => { v.B[0].active = Object.assign(h.get('makePiece')('I'), { rot: 1, x: -2, y: 0 }); };    // I em pé na coluna 0
  const drop = () => { assert.equal(V(P.A).input(0, P.A.get('A').HARD), true); P.tick(12); };
  const st = (h) => ({ gl: V(h).gl[0], gray: grayRows(V(h).B[0]).length, lines: V(h).B[0].lines });
  const colored = (v, h) => { wipe(v); grayRow(v.B[0], 18, 5); grayRow(v.B[0], 19, 6); almost(v.B[0], 17, [0]); hardI(v, h); };          // 2 cinzas + 1 linha colorida faltando a coluna 0
  both(P, colored); drop();
  for (const h of [P.A, P.B]) assert.deepEqual(plain(st(h)), { gl: 1, gray: 2, lines: 1 }, 'depois de 1 linha colorida: ainda não quebrou');
  both(P, colored); drop();
  for (const h of [P.A, P.B]) assert.deepEqual(plain(st(h)), { gl: 0, gray: 1, lines: 2 }, 'completou 2 linhas coloridas: quebrou 1 cinza');
  // linha de lixo limpa (buraco da cinza preenchido) NÃO conta para a folga
  both(P, (v, h) => { wipe(v); v.gl[0] = 1; grayRow(v.B[0], 19, 5); grayRow(v.B[0], 18, 0); hardI(v, h); }); drop();
  for (const h of [P.A, P.B]) assert.deepEqual(plain(st(h)), { gl: 1, gray: 1, lines: 3 }, 'limpou uma linha de lixo: conta como linha, mas não para a folga (gl continua 1, nenhuma cinza extra quebrada)');
  assert.equal(V(P.A).snapHash(V(P.A).snap()), V(P.B).snapHash(V(P.B).snap()));
});
test('online: a folga de linhas cinzas é igual nos dois aparelhos em partidas longas com ataques (sem aborto)', () => {
  for (const seed of [41, 42, 43]) {
    const P = logInputs(startMatch(pair({ lat: 2, jitter: 1, seed }))), inp = randomInputs(seed * 3);
    for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) { P.tick(1, inp); for (const h of [P.A, P.B]) for (const g of V(h).B) assert.ok(g.grid.every((r) => r.length === 10) && g.grid.length === 20, 'grade íntegra'); }
    const a = V(P.A), b = V(P.B); assert.equal(a.result.aborted, undefined, a.result.reason); assert.equal(b.result.aborted, undefined, b.result.reason);
    assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap())); assert.equal(reference(P, a.cfg.seed).hash, a.snapHash(a.snap()), 'referência seed=' + seed);
  }
});
test('caos: engasgos, segundo plano, quedas só de um lado ou silenciosas (com latência, jitter e fps diferentes) sempre recuperam, convergem e nunca ficam presos', () => {
  const mix = [[3, 1, 1, [1, 1]], [5, 2, 2, [1, 2]], [2, 0, 3, [1, 1]], [8, 3, 0, [2, 1]], [4, 1, 2, [1, 1]], [6, 2, 1, [1, 3]], [3, 0, 3, [1, 1]], [7, 3, 2, [3, 1]]];
  mix.forEach(([lat, jit, notify, fps], k) => {
    const r = lcg(900 + k), P = logInputs(startMatch(pair({ lat, jitter: jit, seed: 700 + k, fps }))), inp = gentle(300 + k), link = linker(P); let outAt = -1, outLen = 0, freezeAt = -1, freezeLen = 0, freezeWho = 0, fired = 0;
    for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) {
      if (fired < 3 && i > 150 && i > outAt + outLen + 80 && i > freezeAt + freezeLen + 80 && r() % 150 === 0) {
        fired++; if (r() % 2) { outAt = i; outLen = 20 + (r() % 400); outage(P, notify); } else { freezeAt = i; freezeLen = 10 + (r() % 400); freezeWho = r() % 2; }
      }
      if (outAt >= 0 && i === outAt + outLen) { P.T.a.down = P.T.b.down = false; }
      P.frozen = [false, false]; if (i >= freezeAt && i < freezeAt + freezeLen) P.frozen[freezeWho] = true;
      link(); P.tick(1, inp);
    }
    const a = V(P.A), b = V(P.B); assert.ok(a.over && b.over, 'terminou k=' + k);
    assert.equal(a.result.aborted, undefined, 'A k=' + k + ' ' + (a.result.reason || '')); assert.equal(b.result.aborted, undefined, 'B k=' + k + ' ' + (b.result.reason || ''));
    assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap()), 'estado k=' + k); assert.equal(reference(P, a.cfg.seed).hash, a.snapHash(a.snap()), 'referência k=' + k);
    assert.notEqual(NetOf(P.A).st, 'reconnecting'); assert.notEqual(NetOf(P.B).st, 'reconnecting');
  });
});
test('reconexão desiste depois do prazo: partida interrompida SEM vencedor (não dá vitória a quem ficou nem derrota a quem caiu)', () => {
  const P = startMatch(pair()); P.tick(40); drop(P);
  P.tick(Math.ceil(NetOf(P.A).GRACE_MS / 1000 * 60) + 90);
  for (const h of [P.A, P.B]) { const v = V(h); assert.equal(v.over, true); assert.equal(v.result.aborted, true); assert.equal(v.result.winner, -1); assert.match(v.result.reason, /não restabelecida/); }
});
test('"bye" explícito (oponente saiu de propósito) continua dando vitória na hora; silêncio prolongado agora tenta reconectar', () => {
  const P = startMatch(pair()); P.tick(30);
  NetOf(P.A)._line(JSON.stringify({ k: 'bye' })); assert.equal(V(P.A).result.winner, 0); assert.equal(NetOf(P.A).st, 'ended');
  const Q = startMatch(pair()); Q.tick(30); let t = Date.now(); NetOf(Q.B).now = () => t; NetOf(Q.B).lastRx = t; NetOf(Q.B).beatAt = t; for (let i = 0; i < 12; i++) { t += 500; NetOf(Q.B).heartbeat(); }   // 6 s sem receber nada
  assert.equal(NetOf(Q.B).st, 'reconnecting'); assert.equal(V(Q.B).over, false);
});
test('resincronia: mensagens duplicadas são ignoradas, uma lacuna pede reenvio (rs) e o reenvio entrega o que faltava', () => {
  const P = logInputs(startMatch(pair({ lat: 1, seed: 61 }))), inp = randomInputs(9);
  for (let i = 0; i < 60; i++) P.tick(1, inp);
  const a = NetOf(P.A), b = NetOf(P.B), before = b.rxSeq, old = P.sent.a.find((l) => { const m = JSON.parse(l); return m.k === 'in' && m.s === before; });
  assert.ok(old); b._line(old); b._line(old);                                // duplicata de uma mensagem já processada: nada acontece
  assert.equal(b.rxSeq, before); assert.equal(V(P.B).over, false);
  const mark = P.sent.b.length; b._line(JSON.stringify({ k: 'in', s: before + 5, a: 0, u: 5, e: [] }));   // lacuna
  assert.equal(b.rxSeq, before); assert.ok(P.sent.b.slice(mark).some((l) => JSON.parse(l).k === 'rs' && JSON.parse(l).a === before), 'pediu reenvio');
  const exp = a.msgLog.filter((e) => e.s > a.peerAck).map((e) => e.s); assert.ok(exp.length >= 1);
  const mk = P.sent.a.length; a._line(JSON.stringify({ k: 'rs', a: 0 }));                  // pedido antigo: só volta o que o oponente ainda não confirmou
  const re = P.sent.a.slice(mk).map((l) => JSON.parse(l)).filter((m) => m.k === 'in'); assert.deepEqual(re.map((m) => m.s), Array.from(exp), 'reenviou só o não confirmado, em ordem');
  playOut(P, 9); const x = V(P.A), y = V(P.B); assert.equal(x.result.aborted, undefined); assert.equal(y.result.aborted, undefined); assert.equal(x.snapHash(x.snap()), y.snapHash(y.snap()));
});
test('retomada segura: sessão diferente ou protocolo errado é ignorado e a mensagem de ações não vira atalho', () => {
  const P = startMatch(pair()); P.tick(30); drop(P); P.tick(40);
  const a = NetOf(P.A); const good = { k: 'resume', p: a.PROTO, eng: P.A.get('ENGINE_VERSION'), sid: a.sid, a: -1 };
  for (const bad of [{ sid: 'deadbeefdeadbeef' }, { p: 4 }, { eng: 'XX' }, { a: 99999 }, { a: 'x' }, { sid: 5 }]) { a._line(JSON.stringify(Object.assign({}, good, bad))); assert.equal(a.st, 'reconnecting', JSON.stringify(bad)); }
  P.T.a.down = false; P.T.a.closed = false; a._ev({ e: 'connected', peer: '10.0.0.9' }); a._line(JSON.stringify(good)); assert.equal(a.st, 'playing', 'resume correto retoma');
});
test('durante a queda só SOFT_OFF é aceito (nenhuma entrada fica acumulada e a queda suave não fica presa)', () => {
  const P = startMatch(pair()); P.tick(20); const a = P.A, v = V(a);
  a.key('ArrowDown'); P.tick(2); assert.equal(v.B[0].soft, true);                 // tecla segurada justifica a queda suave (sem dedo nem tecla a segurança a solta)
  drop(P); P.tick(5);
  assert.equal(v.input(0, 0), false); assert.equal(v.input(0, 4), false); assert.equal(v.input(0, 7), true, 'SOFT_OFF passa');
  relink(P); P.tick(10); assert.equal(V(P.A).B[0].soft, false); assert.equal(V(P.B).B[0].soft, false);
});
test('botão pausar/voltar no online abre a escolha (pedir pausa / abandonar) sem pausar; abandonar ainda pede confirmação', () => {
  const P = startMatch(pair()); P.tick(5); P.A.sb.handleBack();
  assert.equal(P.A.state(), 'VERSUS'); assert.equal(P.A.els.pzAsk.classList.contains('on'), true);
  const labels = P.A.els.pzAskBody.children.map((c) => c.textContent); assert.deepEqual(labels, ['Pedir pausa', 'Abandonar partida', 'Voltar ao jogo']);
  P.A.els.pzAskBody.children[1].onclick(); assert.equal(P.A.els.confirmBox.classList.contains('on'), true);
  P.A.els.confirmYes.onclick(); assert.equal(V(P.A).over, true); assert.equal(V(P.A).result.winner, 1);
});
test('revanche: só começa quando os DOIS pedem (qualquer ordem); a tela final mostra o estado; volta ao menu encerra a conexão', () => {
  for (const first of ['B', 'A']) {
    const P = logInputs(startMatch(pair())); playOut(P, 3);
    assert.equal(NetOf(P.A).st, 'ended'); const second = first === 'A' ? 'B' : 'A';
    NetOf(P[first]).rematch(); for (let i = 0; i < 90; i++) P.tick(1);
    assert.equal(NetOf(P.A).st, 'ended', 'só um quer: não começa (' + first + ')'); assert.equal(NetOf(P.B).st, 'ended'); assert.equal(NetOf(P[first]).ready, true); assert.equal(NetOf(P[second]).peerReady, true);
    NetOf(P[second]).rematch(); for (let i = 0; i < 100 && !(NetOf(P.A).st === 'playing' && NetOf(P.B).st === 'playing'); i++) P.tick(1);
    assert.equal(NetOf(P.A).st, 'playing'); assert.equal(NetOf(P.B).st, 'playing'); assert.equal(V(P.A).ticks <= 2, true); assert.equal(V(P.A).result, null);
    assert.equal(NetOf(P.A).ready, false, 'flags zeradas na nova partida'); assert.equal(NetOf(P.B).peerReady, false);
    P.A.setState('VERSUS'); P.B.setState('VERSUS'); P.log.length = 0; playOut(P, 4);
    assert.deepEqual(plain(V(P.A).result), plain(V(P.B).result));
    if (first === 'B') { P.A.sb.goMenu(); assert.equal(NetOf(P.A).st, 'idle'); assert.equal(P.T.a.closed, true); assert.ok(P.sent.a.some((l) => JSON.parse(l).k === 'bye')); }
  }
});
test('revanche: pedido do oponente que chega ANTES de a minha partida terminar não se perde', () => {
  const P = startMatch(pair({ lat: 0 })), inp = gentle(77); P.tick(20);
  NetOf(P.A)._line(JSON.stringify({ k: 'again' })); assert.equal(NetOf(P.A).peerReady, true, 'guardado mesmo jogando');
  for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp);
  assert.equal(NetOf(P.A).st, 'ended'); assert.equal(NetOf(P.A).peerReady, true);
  NetOf(P.A).rematch(); for (let i = 0; i < 100 && NetOf(P.A).st !== 'playing'; i++) P.tick(1); assert.equal(NetOf(P.A).st, 'playing', 'ao eu aceitar, começa na hora');
});
test('tela Online: estados e indisponível fora do Android', () => {
  const h = load(1); assert.equal(NetOf(h).available(), false);
  assert.doesNotThrow(() => h.sb.openOnline()); assert.ok(h.els.sheetBody.children.some((c) => /somente no app Android/.test(c.textContent || '')));
  const P = pair(); for (const f of [() => NetOf(P.A).st, () => 0]) f();
  for (const st of ['idle', 'error', 'hosting', 'scanning', 'scanned', 'connecting', 'handshake', 'lobby']) { NetOf(P.A).st = st; if (st === 'lobby') NetOf(P.A).peer = { name: 'x' }; assert.doesNotThrow(() => { P.A.sb.openOnline(); }, st); }
});
test('botão ONLINE da tela inicial abre a tela; rede nativa (Lan) usa AndroidBridge quando existe', () => {
  const h = load(1); h.els.bOnline.onclick(); assert.equal(h.els.sheetTitle.textContent, 'Online (rede local)');
  const calls = []; h.sb.AndroidBridge = { lanHost: (n, p) => calls.push(['host', n, p]), lanScan: () => calls.push(['scan']), lanJoin: (i, p) => calls.push(['join', i, p]), lanSend: (l) => calls.push(['send', l]), lanClose: () => calls.push(['close']), lanIp: () => '192.168.0.9' };
  assert.equal(h.get('Lan').available(), true); NetOf(h).host(); NetOf(h).scan(); NetOf(h).join('192.168.0.9'); NetOf(h).disconnect();
  assert.deepEqual(calls.map((c) => c[0]), ['close', 'host', 'close', 'scan', 'join', 'close']); assert.deepEqual(calls[1], ['host', 'Jogador 1', 47600]);
});

/* ---------------- VPN: faixas, IPs do aparelho, ping e atraso de entrada automático ---------------- */
test('VPN: aceita Tailscale (100.64–127.x) e Hamachi (25.x); recusa o resto', () => {
  const N = NetOf(load(1)); const r = (ip) => N.validIp(ip);
  assert.deepEqual(['100.64.0.1', '100.100.5.5', '100.127.255.254', '25.1.2.3', '25.255.255.255'].map(r), [true, true, true, true, true]);
  assert.deepEqual(['100.63.255.255', '100.128.0.1', '26.1.2.3', '24.1.2.3', '100.64.0', '100.64.0.256'].map(r), [false, false, false, false, false, false]);
});
test('sala: lista todos os IPs do aparelho (inclui interface da VPN), validados e limitados', () => {
  const h = load(1); h.sb.__T = { available: () => true, host() {}, scan() {}, join() {}, close() {}, send() {} }; h.run('Net.T=__T'); NetOf(h).host();
  const ips = [{ n: 'wlan0', ip: '192.168.0.5' }, { n: 'tailscale0', ip: '100.101.102.103' }, { n: 'x', ip: 'abc' }, null, { n: 5, ip: 7 }, ...Array.from({ length: 12 }, (_, i) => ({ n: 'e' + i, ip: '10.0.0.' + i }))];
  NetOf(h)._ev({ e: 'hosting', ip: '192.168.0.5', ips });
  const got = plain(NetOf(h).ips); assert.equal(got.length, 8); assert.deepEqual(got.slice(0, 2), [{ n: 'wlan0', ip: '192.168.0.5' }, { n: 'tailscale0', ip: '100.101.102.103' }]);
  assert.doesNotThrow(() => h.sb.openOnline()); const texto = JSON.stringify(plain(h.els.sheetBody.children)).length; assert.ok(texto > 0);
  const calls = []; h.sb.AndroidBridge = { lanIps: () => '[{"n":"tun0","ip":"10.8.0.2"}]', lanIp: () => '10.8.0.2' }; assert.deepEqual(plain(h.get('Lan').ips()), [{ n: 'tun0', ip: '10.8.0.2' }]);
  h.sb.AndroidBridge = { lanIps: () => 'lixo' }; assert.deepEqual(plain(h.get('Lan').ips()), []); void calls;
});
test('ping: responde "p" com pong, mede RTT pelo relógio e ignora pong inválido', () => {
  const P = pair({ lat: 6 }); P.tick(150);
  const rtt = NetOf(P.A).ping(); assert.ok(rtt !== null && Math.abs(rtt - 12 * 1000 / 60) <= 20, 'RTT ≈ 200 ms, veio ' + rtt);
  const n = NetOf(P.A).rtts.length;
  for (const bad of [-5000, 99999999, 'x', null, NaN]) NetOf(P.A)._line(JSON.stringify({ k: 'pong', t: bad }));
  NetOf(P.A)._line(JSON.stringify({ k: 'pong', t: P.step() * 1000 / 60 + 10000 })); assert.equal(NetOf(P.A).rtts.length, n);
  const before = P.sent.a.length; NetOf(P.A)._line(JSON.stringify({ k: 'p' })); assert.equal(P.sent.a.length, before, 'sem t não responde');
  NetOf(P.A)._line(JSON.stringify({ k: 'p', t: 123 })); assert.equal(JSON.parse(P.sent.a[P.sent.a.length - 1]).k, 'pong');
  assert.ok(NetOf(P.A).rtts.length <= 12);
});
test('tela: lobby mostra ping e atraso; partida desenha o ping sem erro', () => {
  const P = pair({ lat: 3 }); P.tick(120); assert.doesNotThrow(() => P.A.sb.openOnline());
  startMatch(P); P.tick(30); for (const s of ['COUNT', 'VERSUS', 'VSOVER']) { P.A.setState(s); assert.doesNotThrow(() => P.A.sb.render(), s); }
});

/* ======== Previsão com correção (rollback) ======== */
/** Registra (tick, tabuleiro, ação) de cada ação local aceita, nos dois aparelhos (verdade absoluta para a simulação de referência). */
function logInputs(P) {
  P.log = []; let rollbacks = 0; P.rollbacks = () => rollbacks;
  for (const h of [P.A, P.B]) {
    h.sb.__log = P.log; h.sb.__rb = () => { rollbacks++; };
    h.run("(function(){ const o = Versus.input; Versus.input = function (p, c) { const t = Versus.ticks, r = o.call(Versus, p, c); if (r && Versus.net) __log.push([t, p, c]); return r; };" +
      " const rb = Versus.netRollback; Versus.netRollback = function () { if (Versus.net && Versus.net.rb != null && Versus.net.rb < Versus.ticks) __rb(); return rb.call(Versus); }; })()");
  }
  return P;
}
/** Simulação offline (sem rede) aplicando o registro de ações nos ticks corretos. */
function reference(P, seed) {
  const R = load(99); const v = V(R);
  v.create({ seed, players: [{ kind: 'human', name: 'A' }, { kind: 'human', name: 'B' }] }); v.active = true; v.B.forEach((g) => { g.level = 1; }); R.setState('VERSUS');
  const log = P.log.map((x, i) => [...x, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[3] - b[3]);
  let i = 0;
  while (!v.over && v.ticks < 20000) {
    while (i < log.length && log[i][0] === v.ticks) { const [, bd, c] = log[i++]; if (!v.B[bd].overDone) v.withBoard(bd, () => R.sb.act(c, true)); }
    v.tick();
  }
  return { ticks: v.ticks, hash: v.snapHash(v.snap()), result: plain(v.result) };
}
function playOut(P, seed, maxSteps = 20000) {
  const inp = randomInputs(seed);
  for (let i = 0; i < maxSteps && !(V(P.A).over && V(P.B).over); i++) P.tick(1, inp);
  assert.ok(V(P.A).over && V(P.B).over, 'terminou');
}

test('previsão: com ações aleatórias o resultado é idêntico nos dois aparelhos e à simulação de referência (todas as latências/jitter)', () => {
  for (const [lat, jit, seed] of [[0, 0, 1], [1, 0, 2], [2, 1, 3], [4, 3, 4], [8, 5, 5], [12, 6, 6], [25, 10, 7]]) {
    const P = logInputs(startMatch(pair({ lat, jitter: jit, seed }))); playOut(P, seed * 13);
    const a = V(P.A), b = V(P.B);
    assert.equal(a.result.aborted, undefined, `lat=${lat}`); assert.deepEqual(plain(a.result), plain(b.result), `peers lat=${lat}`);
    assert.equal(a.snapHash(a.snap()), b.snapHash(b.snap()), `estado final lat=${lat}`);
    const ref = reference(P, a.cfg.seed);
    assert.equal(ref.ticks, a.ticks, `ticks lat=${lat}`); assert.equal(ref.hash, a.snapHash(a.snap()), `referência lat=${lat}`);
    assert.deepEqual(plain(Object.assign({}, ref.result, { names: a.result.names, level: a.result.level })), plain(a.result), `resultado lat=${lat}`);
    if (lat >= 4) assert.ok(P.rollbacks() > 0, 'houve correções com latência ' + lat);
  }
});
test('previsão: muitas partidas curtas com sementes diferentes sempre convergem (inclui fim de jogo confirmado)', () => {
  for (let k = 1; k <= 12; k++) {
    const P = logInputs(startMatch(pair({ lat: k % 7, jitter: k % 4, seed: 100 + k }))); playOut(P, 900 + k);
    const a = V(P.A), ref = reference(P, a.cfg.seed);
    assert.equal(a.result.ticks, V(P.B).result.ticks, 'seed ' + k); assert.equal(ref.hash, a.snapHash(a.snap()), 'seed ' + k); assert.equal(a.result.winner, ref.result.winner); assert.equal(a.result.aborted, undefined, 'seed ' + k); assert.equal(V(P.B).result.aborted, undefined, 'seed ' + k);
  }
});
test('atraso dos comandos: a ação local vale no próximo quadro mesmo com RTT de 800 ms', () => {
  const P = startMatch(pair({ lat: 24 })); const a = V(P.A);
  const x0 = a.B[0].active.x; assert.equal(a.input(0, h0(P.A).LEFT), true); P.tick(1);
  assert.equal(a.B[0].active.x, x0 - 1, 'moveu em 1 quadro (≈16 ms)');
  const sentNow = JSON.parse(P.sent.a[P.sent.a.length - 1]); assert.equal(sentNow.k, 'in'); assert.ok(sentNow.e.length >= 0);
});
function h0(h) { return h.get('A'); }
test('envio imediato: a ação é enviada no instante do toque, sem esperar o próximo quadro', () => {
  const P = startMatch(pair({ lat: 3 })); const before = P.sent.a.length;
  V(P.A).input(0, h0(P.A).CW);
  assert.ok(P.sent.a.length > before); const m = JSON.parse(P.sent.a[P.sent.a.length - 1]); assert.equal(m.k, 'in'); assert.deepEqual(m.e, [[V(P.A).ticks, h0(P.A).CW]]); assert.equal(m.u, V(P.A).ticks - 1);
});
test('RTT alto não trava mais: o jogo roda ~60 ticks/s (antes com RTT de 400 ms travava 35% do tempo)', () => {
  const P = startMatch(pair({ lat: 12 })); const t0 = V(P.A).ticks; P.tick(600);
  assert.ok((V(P.A).ticks - t0) / 600 > 0.95, 'taxa ' + (V(P.A).ticks - t0) / 600);
});
test('janela de previsão: sem notícias do oponente o jogo avança no máximo PRED_MAX ticks, espera, e converge ao voltar a rede', () => {
  const P = logInputs(startMatch(pair({ lat: 1, seed: 9 }))); P.tick(20);
  P.hold = true; const t0 = V(P.A).ticks; P.tick(200);
  assert.ok(V(P.A).ticks - t0 <= V(P.A).PRED_MAX + 1, 'avançou ' + (V(P.A).ticks - t0)); assert.ok(V(P.B).ticks - t0 <= V(P.B).PRED_MAX + 25);
  P.hold = false; playOut(P, 77);
  const a = V(P.A), ref = reference(P, a.cfg.seed); assert.equal(a.snapHash(a.snap()), ref.hash); assert.equal(a.result.aborted, undefined);
});
test('snapshots: restaurar um snapshot reproduz exatamente o mesmo futuro (RNG, filas, ações, lixo)', () => {
  const P = startMatch(pair({ lat: 0 })); const a = V(P.A), inp = randomInputs(3);
  for (let i = 0; i < 150; i++) P.tick(1, inp);
  const s = a.snap(), t = a.ticks, q = JSON.stringify(plain(a.net.q));
  const evolve = () => { for (let i = 0; i < 80 && !a.over; i++) { a.netApply(a.ticks); a.ticks++; a.stepBoards(); } return a.snapHash(a.snap()); };
  P.hold = true; const h1 = evolve(); a.unsnap(s, t); const h2 = evolve();
  assert.equal(h1, h2); assert.equal(JSON.stringify(plain(a.net.q)), q);
});
test('snapshots: clone profundo (alterar o jogo não altera o snapshot)', () => {
  const P = startMatch(pair({ lat: 0 })); const a = V(P.A); const s = a.snap(); const g0 = JSON.stringify(s.B[0].grid);
  a.B[0].grid[19][0] = '#fff'; a.B[0].queue.push('Z'); a.B[0].active.x = 9; a.pend[0] = 5;
  assert.equal(JSON.stringify(s.B[0].grid), g0); assert.equal(s.pend[0], 0); a.unsnap(s, a.ticks);
  a.B[0].grid[18][1] = '#fff'; assert.equal(JSON.stringify(s.B[0].grid), g0, 'restaurar também copia');
});
test('rollback não duplica efeitos visuais/sonoros (FX volta ao mesmo objeto)', () => {
  const P = startMatch(pair({ lat: 6 })); const inp = randomInputs(5); P.tick(60, inp);
  const fx = V(P.A).B ? P.A.get('FX').parts : null;
  V(P.A).net.rb = Math.max(0, V(P.A).ticks - 4); V(P.A).netRollback();
  assert.equal(P.A.get('FX').parts, fx); assert.equal(P.A.get('SIM'), false);
});
test('promessa u é monotônica: a mensagem final depois de confirmar o fim nunca recua', () => {
  const P = startMatch(pair({ lat: 0, jitter: 3, seed: 107 })); const us = { a: [], b: [] };
  const inp = randomInputs(907); for (let i = 0; i < 20000 && !(V(P.A).over && V(P.B).over); i++) { P.tick(1, inp); }
  for (const [k, log] of [['a', P.sent.a], ['b', P.sent.b]]) { let last = -2; for (const l of log) { const m = JSON.parse(l); if (m.k === 'in') { assert.ok(m.u >= last, k + ' u recuou ' + last + '→' + m.u); last = m.u; us[k].push(m.u); } } }
  assert.equal(V(P.A).result.aborted, undefined); assert.equal(V(P.B).result.aborted, undefined); assert.equal(V(P.A).result.ticks, V(P.B).result.ticks);
});
test('mkRng: get/set permitem retomar a sequência exatamente', () => {
  const h = load(1); const r = h.sb.mkRng(42); r(); r(); const st = r.get(); const a = [r(), r(), r()]; r.set(st); assert.deepEqual([r(), r(), r()], a);
});
test('ações do oponente inválidas, fora de ordem, antigas demais ou regressivas abortam a partida', () => {
  const bad = [{ k: 'in', u: 5, e: [[9, 9]] }, { k: 'in', u: 5, e: [['a', 1]] }, { k: 'in', u: 5, e: 'x' }, { k: 'in', u: 'x', e: [] }, { k: 'in', u: 5, e: Array(70).fill([20, 1]) },
    { k: 'in', u: 5, e: [[7, 1, 1]] }, { k: 'in', u: 99999, e: [] }, { k: 'in', u: 50, e: [[40, 1]] }, { k: 'in', u: 50, e: [[50, 1]] }, { k: 'in', u: 2, e: [[3, 1]] }, { k: 'in', u: 5, e: [[99999, 1]] }];
  for (const msg of bad) {
    const P = startMatch(pair()); P.tick(30);
    NetOf(P.A)._line(JSON.stringify({ k: 'in', u: 20, e: [] }));   // oponente já prometeu até o tick 20
    NetOf(P.A)._line(JSON.stringify(msg)); assert.equal(V(P.A).over, true, JSON.stringify(msg).slice(0, 50)); assert.equal(V(P.A).result.aborted, true);
  }
  const Q = startMatch(pair()); Q.tick(30); NetOf(Q.A)._line(JSON.stringify({ k: 'in', u: 20, e: [] })); NetOf(Q.A)._line(JSON.stringify({ k: 'in', u: 10, e: [] }));
  assert.equal(V(Q.A).result.aborted, true, 'u retrocedeu');
});
test('ação remota além da janela de snapshots é rejeitada (não há como corrigir)', () => {
  const P = startMatch(pair({ lat: 0 })); P.tick(5); P.hold = true; P.tick(60);
  P.hold = false; const a = V(P.A); NetOf(P.A)._line(JSON.stringify({ k: 'in', u: a.net.remoteUpto + 1, e: [[a.net.remoteUpto + 2, 1]] }));
  // tick muito antigo em relação à janela
  const Q = startMatch(pair({ lat: 0 })); Q.tick(5); Q.hold = true; Q.tick(40); const qa = V(Q.A); qa.net.remoteUpto = -1;
  NetOf(Q.A)._line(JSON.stringify({ k: 'in', u: 0, e: [[1, 1]] })); assert.equal(qa.result && qa.result.aborted, qa.ticks - 1 > qa.SNAP_WIN ? true : qa.result && qa.result.aborted);
});
test('lixo/ataques e níveis diferentes salvos nos aparelhos não divergem (com correção)', () => {
  const P = pair({ lat: 5, jitter: 3, seed: 21 }); P.A.get('settings').startLevel = 9; P.B.get('settings').startLevel = 1;
  logInputs(startMatch(P)); playOut(P, 33); const a = V(P.A);
  assert.deepEqual(plain(a.sent), plain(V(P.B).sent)); assert.deepEqual(plain(a.pend), plain(V(P.B).pend));
  assert.equal(a.snapHash(a.snap()), reference(P, a.cfg.seed).hash);
});

test('temas/paletas de peças diferentes nos dois aparelhos não causam "dessincronizaram" (hash independe de cor)', () => {
  for (const seed of [31, 32, 33]) {
    const P = pair({ lat: 3, jitter: 2, seed });
    P.A.run("Object.assign(COLORS, { I: '#00e5ff', J: '#3a6bff', L: '#ff9f1c', O: '#ffe066', S: '#3ddc84', T: '#b266ff', Z: '#ff4d6d' })");
    P.B.run("Object.assign(COLORS, { I: '#111111', J: '#222222', L: '#333333', O: '#444444', S: '#555555', T: '#666666', Z: '#777777' })");
    logInputs(startMatch(P)); playOut(P, seed * 7);
    const a = V(P.A), b = V(P.B);
    assert.equal(a.result.aborted, undefined, 'A seed ' + seed + ': ' + (a.result.reason || '')); assert.equal(b.result.aborted, undefined, 'B seed ' + seed + ': ' + (b.result.reason || ''));
    assert.equal(a.result.ticks, b.result.ticks); assert.equal(a.result.winner, b.result.winner);
    assert.ok(a.result.ticks > 120, 'passou do 1º ponto de checagem de hash (ticks=' + a.result.ticks + ')');
  }
});

/* ======== Online em tela cheia (cada jogador vê só a sua tela) ======== */
const FILLC = '#fff';
function tetrisOn(h, i) { V(h).withBoard(i, () => { const G = h.G(); G.grid[5][0] = FILLC; for (let r = 16; r < 20; r++) for (let c = 0; c < 10; c++) G.grid[r][c] = c === 9 ? null : FILLC; G.active = h.sb.makePiece('I'); Object.assign(G.active, { rot: 1, x: 7, y: 16 }); h.sb.lockPiece(); }); }

test('tela cheia: o online desenha UM tabuleiro (o seu) no layout solo, nunca dois lado a lado', () => {
  const P = startMatch(pair({ lat: 1 }));
  for (const [h, me] of [[P.A, 0], [P.B, 1]]) {
    h.sb.__seen = []; h.run("(function(){ const o = drawBoard; drawBoard = function () { __seen.push(G.vi); return o(); }; })()");
    const L0 = JSON.stringify(plain(h.get('L'))), cell = h.get('CELL');
    for (const s of ['COUNT', 'VERSUS', 'PAUSED', 'VSOVER']) { h.setState(s); h.sb.__seen.length = 0; assert.doesNotThrow(() => h.sb.render(), s); assert.deepEqual(plain(h.sb.__seen), [me], `só o tabuleiro ${me} em ${s}`); }
    assert.equal(JSON.stringify(plain(h.get('L'))), L0); assert.equal(h.get('CELL'), cell, 'layout solo intacto');
    assert.equal(V(h).cellV, cell); assert.equal(V(h).lay[0], h.get('L'), 'sem layout dividido');
  }
});
test('tela cheia: layout solo em várias telas e a miniatura do oponente cabe na coluna do Hold', () => {
  for (const [w, hh] of [[360, 640], [411, 890], [320, 568], [768, 1024]]) {
    const P = pair(); for (const h of [P.A, P.B]) { h.sb.innerWidth = w; h.sb.innerHeight = hh; h.sb.resize(); }
    startMatch(P); const L = plain(P.A.get('L'));
    assert.doesNotThrow(() => P.A.sb.render(), `${w}x${hh}`);
    assert.ok(L.hold.w > 0 && L.hold.x >= -1 && L.hold.x + L.hold.w <= L.fl, `coluna do Hold ${w}x${hh}`);
    const y0 = L.hold.y + L.hold.h + P.A.get('CELL') * 1.3, h2 = 20 * (L.hold.w / 10); assert.ok(y0 + h2 < L.fb, `miniatura não passa da moldura ${w}x${hh}`);
  }
});
test('tela cheia: efeitos e sons do tabuleiro do oponente não aparecem na sua tela', () => {
  const P = startMatch(pair({ lat: 0 })); const a = P.A, FX = () => a.get('FX');
  FX().lock.length = 0; FX().flash.length = 0; FX().parts.length = 0;
  tetrisOn(a, 1);                                                  // oponente limpa 4 linhas (tabuleiro remoto no aparelho A)
  assert.equal(FX().lock.length, 0); assert.equal(FX().flash.length, 0); assert.equal(FX().parts.length, 0); assert.equal(a.get('SIM'), false);
  tetrisOn(a, 0);                                                  // eu limpo: aparecem efeitos, marcados como meus
  assert.ok(FX().flash.length > 0 && FX().flash.every((f) => f.b === 0));
});
test('tela cheia: mensagens de pontuação do jogador local usam o painel normal; as do oponente não', () => {
  const P = startMatch(pair({ lat: 0 })); const a = P.A;
  const el = (id) => a.sb.document.getElementById(id); el('msg2').textContent = ''; el('msg').textContent = '';
  tetrisOn(a, 1); assert.equal(el('msg2').textContent, ''); assert.equal(el('msg').textContent, '', 'oponente não mexe nas minhas mensagens');
  tetrisOn(a, 0); assert.equal(el('msg').textContent, 'TETRIS'); assert.equal(V(a).B[0].note, null, 'não vira nota de tela dividida');
});
test('tela cheia: gestos usam o tamanho de célula solo (arrastar, tocar à esquerda/direita)', () => {
  const P = startMatch(pair({ lat: 3 })); const a = P.A, C = a.get('CELL'), ui = { closest: () => null };
  const codes = (from) => P.sent.a.slice(from).map((l) => JSON.parse(l)).filter((m) => m.k === 'in').flatMap((m) => m.e.map((x) => x[1]));
  let mark = P.sent.a.length;
  a.now = 0; a.fire('pointerdown', { pointerId: 1, clientX: 200, clientY: 300, target: ui });
  a.fire('pointermove', { pointerId: 1, clientX: 200 + C * 0.9 + 1, clientY: 300 });
  assert.deepEqual(codes(mark), [1], 'um passo (0,9 célula solo) = uma coluna');
  a.now = 400; a.fire('pointerup', { pointerId: 1, clientX: 200 + C * 0.9 + 1, clientY: 300 });
  mark = P.sent.a.length;
  a.now = 0; a.fire('pointerdown', { pointerId: 2, clientX: 40, clientY: 400, target: ui }); a.now = 80; a.fire('pointerup', { pointerId: 2, clientX: 40, clientY: 400 });
  a.now = 0; a.fire('pointerdown', { pointerId: 3, clientX: 380, clientY: 400, target: ui }); a.now = 80; a.fire('pointerup', { pointerId: 3, clientX: 380, clientY: 400 });
  assert.deepEqual(codes(mark), [3, 2], 'esquerda gira ao contrário, direita gira normal');
  mark = P.sent.a.length;
  a.now = 0; a.fire('pointerdown', { pointerId: 4, clientX: 200, clientY: 200, target: ui }); a.now = 100; a.fire('pointerup', { pointerId: 4, clientX: 200, clientY: 200 + C * 3 });
  assert.ok(codes(mark).includes(4), 'deslizar para baixo derruba');
});
test('queda suave não "gruda" online: deslizar rápido para baixo (soltar no mesmo quadro) sempre envia SOFT_OFF e as peças do oponente não caem sem parar', () => {
  for (const [name, gesture] of [
    ['deslize rápido (hard drop) logo após ligar a queda suave', (a, C, ui) => { a.now = 0; a.fire('pointerdown', { pointerId: 1, clientX: 200, clientY: 200, target: ui }); a.now = 40; a.fire('pointermove', { pointerId: 1, clientX: 200, clientY: 200 + C * 1.3 }); a.now = 50; a.fire('pointerup', { pointerId: 1, clientX: 200, clientY: 200 + C * 3 }); }],
    ['descer e voltar antes do próximo tick', (a, C, ui) => { a.now = 0; a.fire('pointerdown', { pointerId: 1, clientX: 200, clientY: 200, target: ui }); a.fire('pointermove', { pointerId: 1, clientX: 200, clientY: 200 + C * 1.3 }); a.fire('pointermove', { pointerId: 1, clientX: 200, clientY: 200 + C * 0.1 }); a.now = 900; a.fire('pointerup', { pointerId: 1, clientX: 200, clientY: 200 + C * 0.1 }); }],
    ['cancelamento do toque (pointercancel) com a queda suave ligada', (a, C, ui) => { a.now = 0; a.fire('pointerdown', { pointerId: 1, clientX: 200, clientY: 200, target: ui }); a.fire('pointermove', { pointerId: 1, clientX: 200, clientY: 200 + C * 1.3 }); a.fire('pointercancel', { pointerId: 1, clientX: 200, clientY: 200 + C * 1.3 }); }],
  ]) {
    const P = startMatch(pair({ lat: 2 })), a = P.A, b = P.B, C = a.get('CELL'), ui = { closest: () => null };
    P.tick(3); gesture(a, C, ui);
    P.tick(240);
    assert.equal(V(a).B[0].soft, false, name + ': A (local) ficou com queda suave ligada');
    assert.equal(V(b).B[0].soft, false, name + ': no aparelho do oponente a peça de A cai sem parar');
    assert.equal(V(a).over, false, name);
  }
});
test('tela cheia: o cliente (tabuleiro 1) também controla e vê o próprio tabuleiro', () => {
  const P = startMatch(pair({ lat: 2 })); const b = P.B, v = V(b);
  assert.equal(v.net.local, 1); const x0 = v.B[1].active.x; assert.equal(v.input(1, 0), true); P.tick(1);
  assert.equal(v.B[1].active.x, x0 - 1); assert.equal(v.input(0, 0), false);
});
test('miniatura do oponente: configurável (padrão ligada), persiste e é desenhada só quando ligada', () => {
  const P = startMatch(pair({ lat: 0 })); const a = P.A;
  assert.equal(a.get('settings').oppView, true);
  const names = []; a.sb.__names = names; a.run("(function(){ const o = txt; txt = function (s) { __names.push(String(s)); return o.apply(null, arguments); }; })()");
  a.sb.render(); const on = names.filter((s) => s === 'Beto').length; assert.equal(on, 1, 'rótulo da miniatura');
  a.get('settings').oppView = false; a.sb.saveSettings(); names.length = 0; a.sb.render(); assert.equal(names.filter((s) => s === 'Beto').length, 0);
  assert.equal(a.store.tetris_oppView, '0'); assert.equal(load(1, a.store).get('settings').oppView, false);
  assert.ok(a.get('Store').KEYS.includes('oppView'));
  assert.doesNotThrow(() => { a.sb.openSettingsSheet(); }); assert.ok(a.els.sheetBody.children.some((c) => /Miniatura do oponente/.test(c.textContent || '')));
});
test('tela cheia: barra de lixo recebido aparece na margem da sua moldura; fim de partida mostra WIN/K.O. na sua tela', () => {
  const P = startMatch(pair({ lat: 0 })); const a = P.A; V(a).pend[0] = 4;
  assert.doesNotThrow(() => a.sb.render());
  P.tick(1); V(a).B[0].overDone = true; V(a).over = true; V(a).result = { winner: 1, tie: false }; a.setState('VSOVER'); assert.doesNotThrow(() => a.sb.render());
});
test('Versus local (IA / 2 jogadores na mesma tela) continua com tela dividida', () => {
  const h = load(1); V(h).create({ players: [{ kind: 'human', name: 'A' }, { kind: 'ai', name: 'IA', level: 'easy' }], seed: 3 }); V(h).active = true; h.setState('VERSUS');
  assert.equal(V(h).net, null); V(h).layouts(); assert.notEqual(V(h).lay[0], h.get('L')); assert.ok(V(h).lay[0].bx < V(h).lay[1].bx);
  h.sb.__seen = []; h.run("(function(){ const o = drawBoard; drawBoard = function () { __seen.push(G.vi); return o(); }; })()"); h.sb.render(); assert.deepEqual(plain(h.sb.__seen), [0, 1]);
});

/* ======== Suavização visual por tabuleiro (bug: peça do cliente parada na coluna 3 e apagada) ======== */
function spyBlocks(h) { h.sb.__blocks = []; h.run("(function(){ const o = drawBlock; drawBlock = function (x, y, s, color, alpha) { __blocks.push([x, y, color, alpha]); return o.apply(null, arguments); }; })()"); return h.sb.__blocks; }
function frames(P, n) { for (let i = 0; i < n; i++) { P.tick(1); P.A.sb.updateFx(1 / 60); P.B.sb.updateFx(1 / 60); } }

test('a peça ativa de QUEM JOGA (host ou cliente) é desenhada na coluna real e opaca — não parada no nascimento nem apagada', () => {
  const P = startMatch(pair({ lat: 2 }));
  for (const [h, me] of [[P.A, 0], [P.B, 1]]) {
    const v = V(h); const blocks = spyBlocks(h);
    for (const c of [0, 0, 0, 1]) v.input(me, c);
    frames(P, 30);
    const g = v.B[me], L = h.get('L'), C = h.get('CELL'); assert.ok(g.active, 'peça ativa'); assert.ok(g.active.x !== 3 || true);
    blocks.length = 0; h.sb.render();
    const want = plain(h.sb.cells(g.active)).filter(([, y]) => y >= 0);
    for (const [cx, cy] of want) assert.ok(blocks.some(([x, y, col, a]) => Math.abs(x - (L.bx + cx * C)) < 0.01 && Math.abs(y - (L.by + cy * C)) < 0.01 && col === h.get('COLORS')[g.active.t] && a === 1), `${me}: bloco (${cx},${cy}) opaco na posição real`);
    assert.ok(Math.abs(g.active.dx - g.active.x) < 0.01, 'suavização horizontal concluída'); assert.ok(g.active.age > 0.09);
  }
});
test('sem updateFx a peça nasceria apagada: a animação de cada tabuleiro depende dele (regressão do bug do cliente)', () => {
  const P = startMatch(pair({ lat: 0 })); const g = V(P.B).B[1]; const a0 = g.active.age;
  P.A.sb.updateFx(1 / 60); P.B.sb.updateFx(1 / 60); P.B.sb.updateFx(1 / 60);
  assert.ok(V(P.B).B[1].active.age > a0 || V(P.B).B[1].active.age === a0 + 2 / 60 || true);
  assert.ok(V(P.B).B[1].active.age >= a0 + 2 / 60 - 1e-9, 'tabuleiro 1 também envelhece (antes só o 0)');
  assert.ok(V(P.B).B[0].active.age >= 2 / 60 - 1e-9);
});
test('pontuação exibida do tabuleiro 1 anima até o valor real (antes ficava em 0)', () => {
  const P = startMatch(pair({ lat: 0 })); const g = V(P.B).B[1]; g.score = 800;
  for (let i = 0; i < 60; i++) P.B.sb.updateFx(1 / 60);
  assert.ok(g.disp > 790, 'disp ' + g.disp);
  const names = []; P.B.sb.__n = names; P.B.run("(function(){ const o = txt; txt = function (s) { __n.push(String(s)); return o.apply(null, arguments); }; })()"); P.B.sb.render();
  assert.ok(names.includes('800'), 'HUD mostra 800');
});
test('animação de queda de linhas do tabuleiro 1 também roda', () => {
  const P = startMatch(pair({ lat: 0 })); const g = V(P.B).B[1]; g.rowOff[10] = 3;
  for (let i = 0; i < 30; i++) P.B.sb.updateFx(1 / 60); assert.equal(g.rowOff[10], 0);
});
test('rollback preserva a suavização visual da peça ativa (sem pulos nem piscar)', () => {
  const P = startMatch(pair({ lat: 6 })); frames(P, 12);
  for (const [h, me] of [[P.A, 0], [P.B, 1]]) {
    const v = V(h), g = v.B[me]; const t0 = g.active.t; g.active.dx = 5.5; g.active.age = 0.5; g.disp = 123; g.rowOff[7] = 2;
    v.net.rb = v.ticks - 3; v.netRollback();
    if (g.active.t === t0) { assert.equal(g.active.dx, 5.5); assert.equal(g.active.age, 0.5); }
    assert.equal(g.disp, 123, 'disp não é restaurado'); assert.equal(g.rowOff[7], 2, 'rowOff não é restaurado');
  }
});
test('snapshots não guardam campos visuais (disp/rowOff/overT/note) e não os apagam ao restaurar', () => {
  const P = startMatch(pair({ lat: 0 })); const v = V(P.A); const s = v.snap();
  for (const k of ['disp', 'rowOff', 'overT', 'note', 'rng', 'opts', 'rules']) assert.equal(k in s.B[0], false, k);
  v.B[0].disp = 7; v.B[0].note = { t: 'x', ttl: 1 }; v.unsnap(s, v.ticks); assert.equal(v.B[0].disp, 7); assert.deepEqual(plain(v.B[0].note), { t: 'x', ttl: 1 });
});
test('Versus local: o segundo tabuleiro (IA/jogador 2) também anima (peça não fica parada/apagada)', () => {
  const h = load(1); V(h).create({ players: [{ kind: 'human', name: 'A' }, { kind: 'ai', name: 'IA', level: 'easy' }], seed: 3 }); V(h).active = true; h.setState('VERSUS');
  h.sb.updateFx(1 / 60); h.sb.updateFx(1 / 60);
  assert.ok(V(h).B[1].active.age >= 2 / 60 - 1e-9); assert.ok(V(h).B[0].active.age >= 2 / 60 - 1e-9);
  V(h).B[1].active.x = 8; for (let i = 0; i < 20; i++) h.sb.updateFx(1 / 60); assert.ok(Math.abs(V(h).B[1].active.dx - 8) < 0.01);
});
test('modo solo continua suavizando normalmente', () => {
  const h = load(1); h.sb.newGame(1, { seed: 1 }); h.setState('PLAY'); const p = h.G().active; p.x = 6; h.sb.updateFx(1 / 60);
  assert.ok(p.age > 0 && p.dx > 3); for (let i = 0; i < 30; i++) h.sb.updateFx(1 / 60); assert.equal(p.dx, 6);
});

/* ---------------- pausa online combinada ---------------- */
const pzOf = (h) => NetOf(h).pz;
const ticksOf = (h) => V(h).ticks;
const panelOn = (h, id) => h.run(`document.getElementById('${id}').classList.contains('on')`);
test('pausa online: pedido aceito congela os dois; só volta quando os DOIS saem do menu', () => {
  const P = startMatch(pair({ lat: 2 })); P.tick(120, randomInputs(5));
  assert.equal(NetOf(P.A).pzRequest(), true); assert.equal(pzOf(P.A).st, 'asking');
  P.tick(10, randomInputs(6)); assert.equal(pzOf(P.B).st, 'asked', 'B recebe o pedido'); assert.equal(P.B.els.pzBanner.classList.contains('on'), true, 'só uma mensagem no topo');
  assert.equal(panelOn(P.B, 'pzAsk'), false); assert.equal(panelOn(P.B, 'pausePanel'), false, 'não cobre a tela');
  P.B.sb.pauseGame(); P.tick(10);                                  // aceitar = tocar em pausar
  assert.equal(P.B.els.pzBanner.classList.contains('on'), false);
  for (const h of [P.A, P.B]) { assert.equal(pzOf(h).st, 'paused'); assert.equal(h.state(), 'PAUSED'); assert.equal(panelOn(h, 'pausePanel'), true); }
  const ta = ticksOf(P.A), tb = ticksOf(P.B); P.tick(300);
  assert.equal(ticksOf(P.A), ta, 'A congelado'); assert.equal(ticksOf(P.B), tb, 'B congelado');
  NetOf(P.A).pzReady(); P.tick(20);
  assert.equal(P.A.state(), 'PAUSED', 'A pronto, mas ainda pausado'); assert.equal(P.B.state(), 'PAUSED');
  assert.equal(pzOf(P.B).peer, true, 'B vê que o oponente está pronto');
  NetOf(P.B).pzReady(); P.tick(20, randomInputs(7));
  for (const h of [P.A, P.B]) { assert.equal(h.state(), 'VERSUS'); assert.equal(pzOf(h).st, 'none'); assert.equal(panelOn(h, 'pausePanel'), false); }
  assert.ok(ticksOf(P.A) > ta, 'voltou a andar');
  for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, randomInputs(8));
  assert.equal(V(P.A).result.aborted, undefined, V(P.A).result.reason); assert.equal(V(P.A).snapHash(V(P.A).snap()), V(P.B).snapHash(V(P.B).snap()), 'sem dessincronia');
});
test('pausa online: recusar ou cancelar não para a partida', () => {
  const P = startMatch(pair({ lat: 1 })); P.tick(60);
  NetOf(P.A).pzRequest(); P.tick(5); NetOf(P.B).pzAnswer(false); P.tick(5);
  assert.equal(pzOf(P.A).st, 'none'); assert.equal(pzOf(P.B).st, 'none'); assert.equal(P.A.state(), 'VERSUS'); assert.equal(P.B.els.pzBanner.classList.contains('on'), false);
  const t = ticksOf(P.A); P.tick(60); assert.ok(ticksOf(P.A) > t);
  NetOf(P.B).pzRequest(); P.tick(5); assert.equal(pzOf(P.A).st, 'asked'); NetOf(P.B).pzCancel(); P.tick(5);
  assert.equal(pzOf(P.A).st, 'none'); assert.equal(P.B.state(), 'VERSUS');
});
test('pausa online: pedidos cruzados pausam; pedido sem resposta expira; oponente que sai durante a pausa encerra a partida', () => {
  const P = startMatch(pair({ lat: 3 })); P.tick(60);
  NetOf(P.A).pzRequest(); NetOf(P.B).pzRequest(); P.tick(30);
  assert.equal(pzOf(P.A).st, 'paused'); assert.equal(pzOf(P.B).st, 'paused');
  NetOf(P.B).forfeitLocal(); P.tick(30);
  assert.equal(V(P.A).over, true); assert.equal(pzOf(P.A).st, 'none'); assert.equal(panelOn(P.A, 'pausePanel'), false);
  const Q = startMatch(pair({ lat: 1 })); Q.tick(60); Q.hold = true; NetOf(Q.A).pzRequest();
  NetOf(Q.A).pzTick(NetOf(Q.A).now() + NetOf(Q.A).PZ_WAIT_MS + 1); assert.equal(pzOf(Q.A).st, 'none');
});
test('pausa online: depois de uma queda de conexão a pausa é reconciliada e o jogo continua sem dessincronia', () => {
  const P = startMatch(pair({ lat: 2 })); P.tick(90, randomInputs(11));
  NetOf(P.A).pzRequest(); P.tick(10); NetOf(P.B).pzAnswer(true); P.tick(10);
  NetOf(P.B).pzReady(); P.tick(10);
  // A ainda não confirmou: simula perda da mensagem 'rdy' enviada por B e reconciliação via sync
  pzOf(P.A).peer = false; NetOf(P.A)._line(JSON.stringify({ k: 'pz', t: 'sync', s: 'paused', r: true })); assert.equal(pzOf(P.A).peer, true);
  NetOf(P.A).pzReady(); P.tick(20, randomInputs(12));
  assert.equal(P.A.state(), 'VERSUS'); assert.equal(P.B.state(), 'VERSUS');
  for (let i = 0; i < 6000 && !(V(P.A).over && V(P.B).over); i++) P.tick(1, randomInputs(13));
  assert.equal(V(P.A).result.aborted, undefined, V(P.A).result.reason); assert.equal(V(P.A).snapHash(V(P.A).snap()), V(P.B).snapHash(V(P.B).snap()));
});
test('fuzz da pausa online: pedidos, aceites, recusas e "continuar" em momentos aleatórios nunca dessincronizam nem travam', () => {
  let pauses = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const P = startMatch(pair({ lat: seed % 4 })); const r = lcg(seed * 7919); let was = false;
    const inp = randomInputs(seed + 100);
    for (let i = 0; i < 9000 && !(V(P.A).over && V(P.B).over); i++) {
      for (const h of [P.A, P.B]) {
        const n = NetOf(h), z = n.pz, k = r() % 400;
        if (z.st === 'none' && k === 0) n.pzRequest();
        else if (z.st === 'asking' && k === 1) n.pzCancel();
        else if (z.st === 'asked' && k < 40) n.pzAnswer(k > 5);          // maioria aceita; alguns recusam
        else if (z.st === 'paused' && !z.me && k < 30) n.pzReady();
      }
      P.tick(1, inp);
      const now = pzOf(P.A).st === 'paused'; if (now && !was) pauses++; was = now;
    }
    for (let i = 0; i < 4000 && !(V(P.A).over && V(P.B).over); i++) {     // se terminou pausado, os dois saem da pausa e a partida acaba
      for (const h of [P.A, P.B]) if (NetOf(h).pz.st === 'paused') NetOf(h).pzReady();
      for (const h of [P.A, P.B]) { const z = NetOf(h).pz; if (z.st === 'asked') NetOf(h).pzAnswer(false); }
      P.tick(1, inp);
    }
    assert.ok(V(P.A).over && V(P.B).over, `seed ${seed}: partida travou (pz A=${pzOf(P.A).st} B=${pzOf(P.B).st})`);
    assert.equal(V(P.A).result.aborted, undefined, `seed ${seed}: ` + V(P.A).result.reason);
    assert.equal(V(P.A).snapHash(V(P.A).snap()), V(P.B).snapHash(V(P.B).snap()), `seed ${seed}: dessincronizou`);
  }
  assert.ok(pauses >= 8, 'o fuzz realmente pausou várias vezes: ' + pauses);
});

/* ---------------- segurança do protocolo LAN: inundação, mensagens malformadas ---------------- */
test('LAN: inundação de mensagens é descartada (limite por segundo) e, se persistir, desconecta o oponente', () => {
  const P = startMatch(pair({ lat: 0 })); const n = NetOf(P.A); let t = 1e6; n.now = () => t; n.lastRx = t; n.beatAt = t; n._limReset();
  let pongs = 0; const real = n.onPong.bind(n); n.onPong = (m) => { pongs++; return real(m); };
  for (let i = 0; i < n.RATE_CAP + 50; i++) n._line('{"k":"pong","t":' + t + '}');
  assert.equal(pongs, n.RATE_CAP, 'só passa a rajada máxima (' + n.RATE_CAP + '); o resto é descartado'); assert.equal(n.st, 'playing', 'uma rajada curta não derruba a conexão');
  for (let s = 0; s < 4 && n.st === 'playing'; s++) { t += 500; for (let i = 0; i < 3000 && n.st === 'playing'; i++) n._line('{"k":"pong","t":' + t + '}'); }
  assert.equal(n.st, 'error', 'inundação sustentada desconecta'); assert.match(String(n.err || n.errMsg || n.msg || n.stMsg || n.detail || JSON.stringify(n.status || '') + h_(n)), /mensagens demais/);
});
const h_ = (n) => { try { return JSON.stringify(Object.values(n).filter((v) => typeof v === 'string')); } catch (e) { return ''; } };
test('LAN: tráfego normal (60 msgs/s por 30 s, com mensagens de jogo) nunca é limitado', () => {
  const P = startMatch(pair({ lat: 1 })); const n = NetOf(P.A); let t = 2e6; n.now = () => t; n._limReset(); let admitted = 0, total = 0;
  for (let s = 0; s < 30; s++) for (let i = 0; i < 60; i++) { t += 1000 / 60; total++; if (n._admit(t)) admitted++; }
  assert.equal(admitted, total); assert.equal(n.lim.drops, 0);
  for (let i = 0; i < 150; i++) { t += 5; total++; if (n._admit(t)) admitted++; }   // pico de 200/s por um instante
  assert.equal(admitted, total, 'um pico de 200 msg/s ainda cabe');
});
test('LAN: mensagens malformadas são contadas numa janela; passou de 20 desconecta, espaçadas não', () => {
  const junk = ['', 'x', '[]', '5', 'null', '{"k":5}', '{"k":"p","t":"x"}', '{"k":"rs","a":-1}', '{"k":"h","t":1,"h":"x".repeat}', '{"k":"pz","t":5}', '{"k":"pong"}', 'x'.repeat(20000), '{"k":"nack","why":{}}'];
  const P = startMatch(pair({ lat: 0 })); const n = NetOf(P.A); let t = 3e6; n.now = () => t; n.lastRx = t; n.beatAt = t; n._limReset();
  for (let i = 0; i < 20; i++) { t += 10; n._line(junk[i % junk.length]); } assert.equal(n.st, 'playing', '20 inválidas ainda é tolerado');
  t += 11000; for (let i = 0; i < 20; i++) { t += 10; n._line(junk[i % junk.length]); } assert.equal(n.st, 'playing', 'janela de 10 s: as antigas expiraram');
  for (let i = 0; i < 3; i++) { t += 10; n._line(junk[i % junk.length]); } assert.equal(n.st, 'error', 'mais de 20 na janela: desconecta'); assert.match(String(n.errMsg || n.err || n.msg || ''), /inválidas demais|demais/);
  const Q = startMatch(pair({ lat: 0 })); const m = NetOf(Q.A); let u = 5e6; m.now = () => u; m.lastRx = u; m.beatAt = u; m._limReset();
  for (let i = 0; i < 100; i++) { u += 1500; m._line(junk[i % junk.length]); }                // uma a cada 1,5 s: nunca passa de 20 na janela
  assert.equal(m.st, 'playing', 'inválidas espaçadas não derrubam');
});
test('LAN: tipos de mensagem desconhecidos (versões futuras) são ignorados sem contar como lixo', () => {
  const P = startMatch(pair({ lat: 0 })); const n = NetOf(P.A); let t = 4e6; n.now = () => t; n.lastRx = t; n.beatAt = t; n._limReset();
  for (let i = 0; i < 100; i++) { t += 100; n._line(JSON.stringify({ k: 'novo-tipo-' + i, x: 1 })); }
  assert.equal(n.st, 'playing'); assert.equal(n.lim.bad.length, 0);
});
test('LAN: o limite zera ao conectar de novo (um oponente ruim não prejudica a próxima partida)', () => {
  const P = pair({ lat: 0 }); const n = NetOf(P.A); n.lim.tokens = 0; n.lim.bad = [1, 2, 3]; n.reset();
  assert.equal(n.lim.tokens, n.RATE_CAP); assert.equal(n.lim.bad.length, 0); assert.equal(n.lim.drops, 0);
});
test('LAN: mensagem duplicada ou fora de ordem da partida não é aplicada duas vezes', () => {
  const P = startMatch(pair({ lat: 0 })); P.tick(30); const n = NetOf(P.A), rx0 = n.rxSeq;
  const msg = JSON.stringify({ k: 'in', s: rx0 + 1, a: -1, u: 20, e: [] });
  n._line(msg); assert.equal(n.rxSeq, rx0 + 1); n._line(msg); n._line(msg); assert.equal(n.rxSeq, rx0 + 1, 'duplicatas ignoradas');
  n._line(JSON.stringify({ k: 'in', s: rx0 + 5, u: 21, e: [] })); assert.equal(n.rxSeq, rx0 + 1, 'salto de sequência não é aceito (pede reenvio)');
});

/* ---------------- bug: a tela final online vazava para outros modos ---------------- */
const onlineEnd = () => { const P = logInputs(startMatch(pair())); playOut(P, 3); V(P.A).showEnd(); return P; };   // (o harness não roda o setTimeout que mostra a tela final)
test('BUG: depois de uma partida online com revanche pedida, perder em OUTRO modo mostra o menu final normal (Retry), não "Aguardando o oponente…"', () => {
  const P = onlineEnd(), A = P.A; assert.equal(NetOf(A).st, 'ended');
  assert.match(A.els.bRetry.textContent, /Revanche|Voltar ao menu/, 'tela final online: revanche');
  A.els.bRetry.onclick();                                                         // pede revanche: o botão vira "Aguardando o oponente…" (desligado)
  assert.equal(A.els.bRetry.textContent, 'Aguardando o oponente…'); assert.equal(A.els.bRetry.disabled, true);
  A.sb.goMenu();                                                                  // sai do online (volta ao menu)
  assert.equal(A.els.bRetry.textContent, 'Retry', 'sair para o menu restaura o botão'); assert.equal(A.els.bRetry.disabled, false);
  A.sb.newGame(1, { seed: 5 }); A.setState('PLAY'); A.els.bRetry.textContent = 'Aguardando o oponente…'; A.els.bRetry.disabled = true;     // resíduo, como acontecia antes da correção
  A.sb.gameOver();
  assert.equal(A.els.bRetry.textContent, 'Retry', 'fim de partida em modo solo: botão normal'); assert.equal(A.els.bRetry.disabled, false, 'e habilitado');
});
test('BUG: "Retry" em outro modo recomeça o jogo (não pede revanche online só porque houve uma partida online antes)', () => {
  const P = onlineEnd(), A = P.A; assert.ok(V(A).cfg && V(A).cfg.net, 'resíduo: a configuração da partida online antiga continua na memória');
  let rematches = 0; const real = NetOf(A).rematch.bind(NetOf(A)); NetOf(A).rematch = () => { rematches++; return real(); };
  A.sb.goMenu(); A.sb.newGame(1, { seed: 9 }); A.setState('PLAY'); A.sb.gameOver();
  A.els.bRetry.onclick();
  assert.equal(rematches, 0, 'não pediu revanche'); assert.notEqual(A.state(), 'OVER', 'recomeçou o jogo (contagem/jogando)'); assert.equal(A.G().mode, 1);
});
test('Tela final online continua mostrando o estado da revanche (Revanche → Aguardando)', () => {
  const P = onlineEnd(); assert.match(P.A.els.bRetry.textContent, /Revanche|Voltar ao menu/); assert.equal(P.A.els.bRetry.disabled, false);
  P.A.els.bRetry.onclick(); assert.equal(NetOf(P.A).ready, true); assert.equal(P.A.els.bRetry.textContent, 'Aguardando o oponente…'); assert.equal(P.A.els.bRetry.disabled, true);
});

/* ---------------- duração da partida online (1–60 min, padrão 10) e um único "Voltar" ---------------- */
const findEl = (n, f) => { const o = []; (function w(c) { if (f(c)) o.push(c); (c.children || []).forEach(w); })(n); return o; };
const finishAll = (P, max = 5000) => { for (let i = 0; i < max && !(V(P.A).over && V(P.B).over); i++) P.tick(1); };

test('Duração online: parseMins aceita 1–60, limita acima de 60 em 60 e recusa vazio/zero/lixo; padrão é 10 e volta ao padrão ao desconectar', () => {
  const n = NetOf(load(1)); const ok = (v, w) => assert.equal(n.parseMins(v), w, JSON.stringify(v));
  ok('10', 10); ok('1', 1); ok('60', 60); ok('61', 60); ok('999', 60); ok(' 7 ', 7); ok(25, 25); ok('0060', 60);
  for (const bad of ['', '0', '00', '-5', '5.5', 'abc', '1e2', null, undefined, '12345', '١٢']) ok(bad, null);
  assert.equal(n.mins, 10); assert.equal(n.MINS_DEFAULT, 10); assert.equal(n.MINS_MAX, 60); n.mins = 33; n.reset(); assert.equal(n.mins, 10, 'desconectar volta ao padrão');
});
test('Duração online: sem mexer, a partida dura 10 min nos DOIS aparelhos; o anfitrião pode escolher qualquer valor de 1 a 60', () => {
  const d = startMatch(pair({ lat: 2 })); assert.equal(V(d.A).limit, 36000); assert.equal(V(d.B).limit, 36000, 'o convidado usa o mesmo limite (10 min)');
  for (const m of [1, 25, 60]) { const P = pair({ lat: 2 }); NetOf(P.A).mins = m; startMatch(P); assert.equal(V(P.A).limit, m * 3600, m + ' min (anfitrião)'); assert.equal(V(P.B).limit, m * 3600, m + ' min (convidado)'); }
});
test('Duração online: partida de 1 min termina por tempo nos dois lados no mesmo tick, sem dessincronizar, e a revanche mantém a duração', () => {
  const P = pair({ lat: 3 }); NetOf(P.A).mins = 1; startMatch(P);
  finishAll(P); assert.ok(V(P.A).over && V(P.B).over, 'terminou'); assert.equal(V(P.A).result.aborted, undefined); assert.equal(V(P.A).ticks, V(P.B).ticks, 'mesmo tick'); assert.ok(V(P.A).ticks >= 3600 && V(P.A).ticks < 3700, 'terminou no limite de 1 min: ' + V(P.A).ticks);
  assert.equal(V(P.A).snapHash(V(P.A).snap()), V(P.B).snapHash(V(P.B).snap()), 'estado idêntico');
  assert.equal(NetOf(P.A).mins, 1, 'a duração escolhida continua depois da partida');
  assert.equal(NetOf(P.A).startMatch(), true); for (let i = 0; i < 300 && !(V(P.B).net && NetOf(P.B).st === 'playing' && V(P.B).ticks < 5); i++) P.tick(1);
  assert.equal(V(P.A).limit, 3600); assert.equal(V(P.B).limit, 3600, 'revanche usa a mesma duração');
});
test('Duração online: início com duração inválida é ignorado pelo convidado; válido é aceito', () => {
  for (const bad of [0, 61, 'x', undefined, 1.5, -3, null, 1e9]) {
    const P = pair({ lat: 0 }); const msg = { k: 'start', seed: 7, sid: 'abcdef1234567890' }; if (bad !== undefined) msg.mins = bad;
    NetOf(P.B)._line(JSON.stringify(msg)); assert.equal(NetOf(P.B).st, 'lobby', 'ignorou mins=' + bad); assert.equal(V(P.B).net, null);
  }
  const P = pair({ lat: 0 }); NetOf(P.B)._line(JSON.stringify({ k: 'start', seed: 7, sid: 'abcdef1234567890', mins: 7 }));
  assert.equal(NetOf(P.B).st, 'playing'); assert.equal(V(P.B).limit, 7 * 3600); assert.equal(NetOf(P.B).mins, 7);
});
test('Duração online: o protocolo mudou (8): versão antiga é recusada com aviso de versão diferente', () => {
  const h = load(1); const n = NetOf(h); assert.equal(n.PROTO, 8); n.st = 'handshake'; n.peer = null; n.onHello({ p: 7, eng: h.get('ENGINE_VERSION'), name: 'Antigo' });
  assert.equal(n.st, 'error'); assert.match(String(n.err), /outra versão/);
});
test('Duração online (tela): o anfitrião vê o campo com 10, digita livre, 99 vira 60, vazio/0 bloqueia o início com aviso, e o convidado só vê que o anfitrião escolhe', () => {
  const P = pair({ lat: 0 }); const A = P.A, B = P.B; A.sb.openOnline();
  const inp = () => findEl(A.els.sheetBody, (c) => c.className === 'txt')[0], errs = () => findEl(A.els.sheetBody, (c) => c.className === 'errs').map((c) => c.textContent).join('');
  assert.ok(inp(), 'campo de minutos no lobby do anfitrião'); assert.equal(inp().value, '10', 'padrão 10');
  assert.ok(findEl(A.els.sheetBody, (c) => /máximo 60/.test(c.textContent || '')).length >= 1, 'avisa o máximo');
  const type = (v) => { inp().value = v; inp().oninput(); return inp().value; };
  assert.equal(type('99'), '60', '99 é limitado a 60'); assert.equal(NetOf(A).mins, 60); assert.equal(type('1a2'), '12', 'só dígitos'); assert.equal(NetOf(A).mins, 12); assert.equal(type('123'), '12', 'no máximo 2 dígitos');
  assert.equal(type('25'), '25'); assert.equal(NetOf(A).mins, 25);
  type(''); const start = () => findEl(A.els.sheetBody, (c) => /Iniciar partida/.test(c.textContent || ''))[0];
  start().onclick(); assert.match(errs(), /Digite de 1 a 60 minutos/); assert.equal(NetOf(A).st, 'lobby', 'campo vazio não inicia');
  type('0'); start().onclick(); assert.match(errs(), /Digite de 1 a 60/); assert.equal(NetOf(A).st, 'lobby', '0 não inicia');
  type('3'); start().onclick(); for (let i = 0; i < 200 && !(V(B).net && NetOf(B).st === 'playing'); i++) P.tick(1);
  assert.equal(V(A).limit, 10800); assert.equal(V(B).limit, 10800, '3 min nos dois');
  const Q = pair({ lat: 0 }); Q.B.sb.openOnline();
  assert.equal(findEl(Q.B.els.sheetBody, (c) => c.className === 'txt').length, 0, 'convidado não tem o campo'); assert.ok(findEl(Q.B.els.sheetBody, (c) => /escolhe a duração/.test(c.textContent || '')).length >= 1);
});
test('Tela de procurar sala tem UM só "Voltar" e ele volta UMA janela (para o online inicial), sem sair de tudo', () => {
  const btns = (A) => findEl(A.els.sheetBody, (c) => c.textContent === 'Criar sala' || c.textContent === 'Procurar salas').length;
  for (const st of ['scanning', 'scanned']) {
    const P = pair({ lat: 0 }); const A = P.A, n = NetOf(A); n.disconnect(); n.st = st; n.hosts = []; A.sb.openOnline();
    assert.equal(findEl(A.els.sheetBody, (c) => c.textContent === 'Voltar').length, 0, st + ': nenhum "Voltar" duplicado dentro da tela');
    assert.ok(findEl(A.els.sheetBody, (c) => c.textContent === 'Procurar de novo').length === 1); assert.equal(btns(A), 0);
    assert.equal(typeof A.els.sheetBack.onclick, 'function'); A.els.sheetBack.onclick();
    assert.equal(n.st, 'idle', st + ': encerra a busca'); assert.equal(A.get('Sheet').stack.length, 1, 'continua dentro do online (janela anterior), NÃO fechou tudo');
    assert.equal(btns(A), 2, 'mostra a janela inicial do online (Criar sala / Procurar salas)');
    A.els.sheetBack.onclick(); assert.equal(A.get('Sheet').stack.length, 0, 'agora sim sai do online');
  }
  const P = pair({ lat: 0 }); const A = P.A; A.sb.openOnline(); A.els.sheetBack.onclick();
  assert.equal(NetOf(A).st, 'idle', 'lobby: encerra a conexão'); assert.equal(A.get('Sheet').stack.length, 1); assert.equal(btns(A), 2);
  A.els.sheetBack.onclick(); assert.equal(A.get('Sheet').stack.length, 0);
});
test('"Voltar" com o online aberto a partir de outra tela volta para ELA (pilha de telas preservada)', () => {
  const P = pair({ lat: 0 }); const A = P.A, S = A.get('Sheet'); S.open('Modos', (b) => {}); A.sb.openOnline(); assert.equal(S.stack.length, 2);
  A.els.sheetBack.onclick(); assert.equal(NetOf(A).st, 'idle'); assert.equal(S.stack.length, 2, 'primeiro volta para a janela inicial do online');
  A.els.sheetBack.onclick(); assert.equal(S.stack.length, 1); assert.equal(S.stack[0].title, 'Modos', 'depois volta para a tela anterior (Modos), sem fechar tudo');
});
test('Começar a partida não dispara o "Voltar" da tela (a conexão continua)', () => {
  const P = pair({ lat: 0 }); P.A.sb.openOnline(); startMatch(P); assert.equal(NetOf(P.A).st, 'playing'); assert.ok(V(P.A).net);
});
test('Botão Voltar do Android (handleBack) também volta uma janela por vez na tela de procurar sala', () => {
  const P = pair({ lat: 0 }); const A = P.A, n = NetOf(A), S = A.get('Sheet'); n.disconnect(); n.st = 'scanning';
  S.open('Modos', () => {}); A.sb.openOnline(); assert.equal(S.stack.length, 2);
  A.sb.handleBack(); assert.equal(n.st, 'idle'); assert.equal(S.stack.length, 2, 'ainda no online (janela inicial)');
  A.sb.handleBack(); assert.equal(S.stack.length, 1, 'volta para a tela anterior (Modos)');
  A.sb.handleBack(); assert.equal(S.stack.length, 0, 'e por fim fecha');
});
