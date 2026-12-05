'use strict';
/* Tutorial interativo: usa o motor real (modo 9). Não grava estatísticas, histórico, recordes nem conquistas. */
const Tut = {
  steps: [
    { id: 'move', text: 'MOVA a peça: arraste para os lados ou use ← → / direcional.', need: 3, ev: 'move' },
    { id: 'rotate', text: 'GIRE a peça: toque na tela ou use ↑ / Z / X. O lado tocado define o sentido.', need: 2, ev: 'rotate' },
    { id: 'ghost', text: 'A sombra indica onde a peça vai parar. Observe a posição antes de derrubar.', need: 1, ev: 'ok', manual: true },
    { id: 'soft', text: 'DESCIDA SUAVE: arraste para baixo ou mantenha ↓ pressionado.', need: 3, ev: 'soft' },
    { id: 'hard', text: 'QUEDA RÁPIDA: deslize para baixo rapidamente ou pressione Espaço.', need: 1, ev: 'hard' },
    { id: 'hold', text: 'GUARDAR PEÇA: deslize para cima ou pressione C para trocar com o Hold.', need: 1, ev: 'hold' },
    { id: 'line', text: 'COMPLETE A LINHA: encaixe a peça I no espaço vazio da última linha.', need: 1, ev: 'line' },
  ],
  step: 0, count: 0, pending: null,
  saved() { const d = Store.getJSON('tut', {}); return { done: !!(d && d.done), step: Math.max(0, Math.min(this.steps.length - 1, num(d && d.step))) }; },
  save(done) { Store.setJSON('tut', { done: !!done, step: this.step }); },
  start(from) { this.step = Math.max(0, Math.min(this.steps.length - 1, num(from))); this.count = 0; this.pending = null; this.enter(); },
  enter() { this.count = 0; const s = this.steps[this.step]; if (s && s.id === 'line') this.pending = 'line'; this.paint(); },
  event(t) { const s = this.steps[this.step]; if (s && s.ev === t) this.count++; },
  /** Chamado a cada atualização em modo tutorial. Avança de passo e prepara cenários. */
  tick() {
    const s = this.steps[this.step]; if (!s) return;
    if (this.pending === 'line' && G) {
      for (let c = 0; c < COLS; c++) G.grid[ROWS - 1][c] = (c >= 3 && c <= 6) ? null : '#7a7a7a';
      G.active = makePiece('I'); G.held = null; G.pending = null; this.pending = null;
    }
    if (this.count >= s.need) {
      this.step++; this.save(false);
      if (this.step >= this.steps.length) { this.finish(); return; }
      this.enter();
    }
  },
  /* Desenha uma mão-guia vetorial no Canvas. Não captura eventos nem interfere nos gestos. */
  draw(c) {
    if (!G || !G.rules || !G.rules.tutorial || !G.active || !CELL) return;
    const s = this.steps[this.step]; if (!s) return;
    const p = G.active, t = FX.t || 0, wave = Math.sin(t * 2.8), bob = Math.sin(t * 3.6) * CELL * .12;
    const px = L.bx + (p.x + 1.5) * CELL, py = L.by + (p.y + 1.5) * CELL;
    const ghost = ghostY();
    let x = px, y = py, angle = 0, ax = px, ay = py, bx = px, by = py;
    if (s.id === 'move') {
      x = px + wave * CELL * 1.8; y = py + CELL * 1.35 + bob; angle = wave >= 0 ? Math.PI / 2 : -Math.PI / 2;
      ax = px - CELL * 2.1; bx = px + CELL * 2.1; ay = by = y - CELL * .2;
    } else if (s.id === 'rotate') {
      const a = t * 1.8; x = px + Math.cos(a) * CELL * 2.0; y = py + Math.sin(a) * CELL * 1.45;
      angle = a + Math.PI / 2; ax = px - CELL * 1.45; ay = py - CELL * 1.2; bx = px + CELL * 1.45; by = py - CELL * 1.2;
    } else if (s.id === 'ghost') {
      x = px + CELL * 2.15; y = L.by + (ghost + 1) * CELL - CELL * .2 + bob;
      ax = px; ay = L.by + (p.y + 2) * CELL; bx = x; by = y;
    } else if (s.id === 'soft' || s.id === 'hard') {
      x = px + CELL * 2.0; y = py + CELL * (s.id === 'hard' ? 2.2 : 1.65) + bob; angle = Math.PI;
      ax = px + CELL * 1.1; ay = py + CELL * .7; bx = x; by = y - CELL * .65;
    } else if (s.id === 'hold') {
      const hx = L.hold.x + L.hold.w / 2, hy = L.hold.y + L.hold.h / 2;
      x = (px + hx) / 2; y = (py + hy) / 2 + bob;
      angle = Math.atan2(hy - py, hx - px) + Math.PI / 2; ax = px; ay = py; bx = hx; by = hy;
    } else {
      x = L.bx + 5 * CELL; y = L.by + (ROWS - .65) * CELL + bob; angle = 0;
      ax = x; ay = y - CELL * 1.9; bx = x; by = y - CELL * .45;
    }
    c.save();
    c.globalAlpha = .72 + Math.sin(t * 3) * .08;
    c.lineWidth = Math.max(2, CELL * .075); c.strokeStyle = 'rgba(255,224,112,.9)';
    c.shadowColor = '#ffd54a'; c.shadowBlur = CELL * .35;
    c.setLineDash([CELL * .16, CELL * .13]); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.arc(bx, by, CELL * .22, 0, Math.PI * 2); c.stroke();
    if (s.id === 'rotate') { c.beginPath(); c.arc(px, py, CELL * 1.75, -.55, 2.3); c.stroke(); }
    c.translate(x, y); c.rotate(angle); c.scale(CELL / 40, CELL / 40);
    c.shadowColor = '#ffd54a'; c.shadowBlur = 12;
    c.fillStyle = '#fff4c2'; c.strokeStyle = '#9a6415'; c.lineWidth = 1.8;
    const rr = (xx, yy, ww, hh, r) => { c.beginPath(); if (c.roundRect) c.roundRect(xx, yy, ww, hh, r); else c.rect(xx, yy, ww, hh); };
    rr(-10, 1, 21, 22, 8); c.fill(); c.stroke();
    rr(-3.5, -23, 8, 29, 4); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-9, 8); c.lineTo(-17, 1); c.lineTo(-21, 5); c.lineTo(-12, 16); c.stroke();
    c.beginPath(); c.moveTo(-3, 8); c.lineTo(5, 8); c.moveTo(-3, 13); c.lineTo(5, 13); c.stroke();
    c.restore();
  },
  finish() { this.save(true); showTutBanner(false); if (typeof goMenu === 'function') { goMenu(); } },
  skip() { this.save(true); showTutBanner(false); goMenu(); },
  paint() { const s = this.steps[this.step]; if (!s) return; showTutBanner(true, s.text, (this.step + 1) + '/' + this.steps.length, !!s.manual); },
};
function showTutBanner(on, text, prog, manual) {
  const b = $('tut'); b.style.display = on ? 'block' : 'none';
  if (!on) return;
  $('tutText').textContent = text; $('tutProg').textContent = prog;
  $('tutOk').style.display = manual ? 'inline-block' : 'none';
}
function tutEv(t) { if (G && G.rules && G.rules.tutorial) Tut.event(t); }
function startTutorial(from) { startGame(9); Tut.start(from); }
Modes.add(90, 'Tutorial', () => {
  const sv = Tut.saved();
  Sheet.push('Tutorial', (b) => {
    b.appendChild(h('div', { class: 'hint', text: 'Aprenda com demonstrações animadas: uma mão mostra onde e como executar cada movimento. O tutorial usa o tabuleiro real e não registra estatísticas, histórico, recordes ou conquistas.' }));
    b.appendChild(btn(sv.done ? 'Repetir tutorial' : 'Começar', () => startTutorial(0)));
    if (!sv.done && sv.step > 0) b.appendChild(btn('Continuar do passo ' + (sv.step + 1), () => startTutorial(sv.step)));
  });
}, 'tutorial');
