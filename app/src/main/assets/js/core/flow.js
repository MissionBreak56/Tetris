'use strict';
/* Fluxo da partida (início, pausa, fim) e atualização por passo fixo (update). */
/* ================= FLUXO ================= */
function show(id){ $(id).classList.add('on'); }
function hide(id){ $(id).classList.remove('on'); }
/** Botão "Retry" da tela final: volta ao padrão. A tela final ONLINE troca o texto/estado dele ("Aguardando o oponente…", desligado) e isso não pode vazar para outros modos. */
function resetRetryBtn(){ const b=$('bRetry'); b.textContent='Retry'; b.disabled=false; }
function hideAll(){ ['menu','sheet','confirmBox','pausePanel','endPanel','pzAsk'].forEach(hide); $('pzBanner').classList.remove('on'); resetRetryBtn(); }      // pzAsk (escolha online) também: um overlay esquecido engole os toques da partida seguinte
function restartAnim(el,cls){ el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

function startGame(mode,opts){
  if(mode===8){ Versus.start(opts.cfg); return; }
  try{ac();}catch(e){} hideAll(); showTutBanner(false); newGame(mode,opts); Ghost.onGame(G);
  $('pauseBtn').style.display='flex';
  let n=3; state='COUNT';
  const cd=$('count'); cd.style.display='flex';
  const step=()=>{
    if(n>0){ cd.textContent=n; restartAnim(cd,'cpop'); sfx.tick(); n--; setTimeout(step,650); }
    else { cd.style.display='none'; state='PLAY'; startMusic(true); }
  }; step();
}
function gameOver(reason){
  if(!G||G.overDone) return; G.overDone=true;
  if(G.replay||G.versus) return;            // replay/versus: quem encerra e grava é o respectivo controlador
  state='OVER'; G.overT=0; stopMusic(); sfx.gameover(); vib([80,60,80],'over');
  FX.shake=CELL*0.4;
  const res=Results.compile(G,reason), rec=Results.commit(res);
  Results.render(res,rec);
  $('pauseBtn').style.display='none';
  resetRetryBtn();
  setTimeout(()=>{ if(state==='OVER') show('endPanel'); },1100);
}
let pauseFrom='PLAY';
function pauseGame(){
  if(Versus.active&&Versus.net){                       // online: pausa combinada (um pede, o outro aceita) ou abandonar
    if(state==='VERSUS'&&!document.hidden&&!Versus.over){ if(Net.pz.st==='asked') Net.pzAnswer(true); else openOnlineChoice(); }   // pedido recebido: tocar em pausar aceita
    return;
  }
  if(state!=='PLAY'&&state!=='VERSUS') return;
  pauseFrom=state; if(Versus.active) Versus.B.forEach(g=>{ g.soft=false; });
  if(G&&G.soft) act(A.SOFT_OFF);
  state='PAUSED'; stopMusic(); if(G) G.soft=false; tS=null;
  try{ if(AC&&AC.suspend) AC.suspend(); }catch(e){}
  renderPause(); show('pausePanel');
}
function resumeGame(){
  if(Versus.active&&Versus.net&&Net.pz.st==='paused'){ Net.pzReady(); return; }      // online: só volta quando os DOIS saírem da pausa
  hide('pausePanel'); hide('confirmBox'); state=pauseFrom; try{ac();}catch(e){} startMusic(); }
/** Botão Voltar do Android: fecha confirmação > folha > pausa/retoma > sai do replay. */
function handleBack(){
  if(Onboarding.open) return;                           // escolha de nome/avatar é obrigatória: não dá para sair
  if($('confirmBox').classList.contains('on')){ hide('confirmBox'); return; }
  if($('pzAsk').classList.contains('on')){ hide('pzAsk'); return; }
  if($('sheet').classList.contains('on')){ Sheet.back(); return; }
  if(state==='PLAY'||state==='VERSUS') pauseGame(); else if(state==='PAUSED') resumeGame(); else if(state==='REPLAY') goMenu();
}
function renderPause(){
  const b=$('pauseBody'); clearEl(b);
  if(Versus.active&&Versus.net&&Net.pz.st==='paused'){ $('pauseTitle').textContent='Pausa online'; renderPauseOnline(b); return; }
  $('pauseTitle').textContent='Paused!';
  if(G){ [kv('Modo',MODE_NAMES[G.mode]||'?'),kv('Score',fmtNum(G.score)),kv('Nível',G.level),kv('Linhas',G.lines),kv('Tempo',fmtMsP(G.ms))].forEach(r=>b.appendChild(r)); }
  b.appendChild(btn('Resume',resumeGame));
  b.appendChild(btn('Restart',()=>Confirm.ask('Reiniciar a partida? O progresso atual será perdido.',()=>startGame(G.mode,G.opts)),''));
  b.appendChild(h('div',{class:'sec',text:'AJUSTES RÁPIDOS'}));
  const row=h('div',{class:'row'});
  row.appendChild(toggleBtn('Sons',()=>settings.sound,v=>{settings.sound=v;saveSettings();refreshMenu();}));
  row.appendChild(toggleBtn('Música',()=>settings.music,v=>{settings.music=v;saveSettings();refreshMenu();}));
  row.appendChild(toggleBtn('Ghost',()=>settings.ghost,v=>{settings.ghost=v;saveSettings();refreshMenu();}));
  b.appendChild(row);
  b.appendChild(slider('Volume música',0,1,0.05,()=>settings.musicVol,v=>{settings.musicVol=v;saveSettings();}));
  b.appendChild(slider('Volume efeitos',0,1,0.05,()=>settings.sfxVol,v=>{settings.sfxVol=v;saveSettings();}));
  b.appendChild(btn('Home',()=>Confirm.ask(G&&G.rules.recordOnExit?'Encerrar a sessão Zen? Ela será salva nas estatísticas.':'Sair para o menu? A partida atual será encerrada sem registro.',leaveGame),'danger'));
}
/* ================= PAUSA ONLINE (combinada) ================= */
let pzToastT=null;
function pzToast(t){ const e=$('pzToast'); e.textContent=t; e.classList.add('on'); if(pzToastT) clearTimeout(pzToastT); pzToastT=setTimeout(()=>{ e.classList.remove('on'); },3200); }
/** Escolha ao tocar em pausar numa partida online: pedir pausa, abandonar ou voltar. A partida continua enquanto isso. */
function openOnlineChoice(){ renderPzAsk(); show('pzAsk'); }
function renderPzAsk(){
  const b=$('pzAskBody'); clearEl(b); const z=Net.pz;
  if(z.st==='asking'){ b.appendChild(h('div',{class:'stat',text:'Pedido enviado. Aguardando o oponente aceitar…'})); b.appendChild(btn('Cancelar pedido',()=>{ Net.pzCancel(); hide('pzAsk'); })); }
  else b.appendChild(btn('Pedir pausa',()=>{ hide('pzAsk'); if(Net.pzRequest()) pzToast('Pedido de pausa enviado. Aguardando o oponente…'); }));
  b.appendChild(btn('Abandonar partida',()=>Confirm.ask('Abandonar a partida? Você perde e o oponente vence.',()=>{ hide('pzAsk'); Net.forfeitLocal(); }),'danger'));
  b.appendChild(btn('Voltar ao jogo',()=>hide('pzAsk')));
}
/** Atualiza tudo que depende do estado da pausa: pedido recebido, aviso (toast), menu de pausa e painel de escolha. */
function pzRender(){
  const z=Net.pz;
  if(z.note){ pzToast(z.note); z.note=''; }
  const bn=$('pzBanner');          // pedido do oponente: só uma mensagem no topo (não cobre a tela); tocar em pausar aceita
  if(z.st==='asked'){ bn.textContent=Net.pzPeerName()+' pediu pausa. Toque em pausar para aceitar.'; bn.classList.add('on'); } else bn.classList.remove('on');
  if(z.st==='paused'){ hide('pzAsk'); renderPause(); } else if($('pzAsk').classList.contains('on')) renderPzAsk();
}
function pzHideUi(wasPaused){ hide('pzAsk'); $('pzBanner').classList.remove('on'); if(wasPaused) hide('pausePanel'); }
function pauseEnterOnline(){ Versus.releaseTouches(); pauseFrom='VERSUS'; state='PAUSED'; stopMusic(); tS=null; try{ if(AC&&AC.suspend) AC.suspend(); }catch(e){} hide('pzAsk'); $('pzBanner').classList.remove('on'); hide('confirmBox'); renderPause(); show('pausePanel'); }
function pauseLeaveOnline(){ Versus.releaseTouches(); hide('pausePanel'); hide('confirmBox'); state='VERSUS'; try{ac();}catch(e){} startMusic(); }
function renderPauseOnline(b){
  const z=Net.pz, on=Net.pzPeerName();
  b.appendChild(kv('Modo','Online'));
  b.appendChild(kv('Tempo',fmtMsP(Versus.ticks*1000/60)));
  if(z.peer) b.appendChild(h('div',{class:'newrec',text:'✔ '+on+' está pronto!'}));
  else b.appendChild(h('div',{class:'sub',text:on+' ainda está na pausa.'}));
  if(z.me) b.appendChild(h('div',{class:'stat',text:'✔ Você está pronto. Aguardando '+on+' sair da pausa…'}));
  else b.appendChild(btn('Continuar',()=>Net.pzReady()));
  b.appendChild(h('div',{class:'hint',text:'A partida só volta quando os dois saírem da pausa.'}));
  b.appendChild(h('div',{class:'sec',text:'AJUSTES RÁPIDOS'}));
  const row=h('div',{class:'row'});
  row.appendChild(toggleBtn('Sons',()=>settings.sound,v=>{settings.sound=v;saveSettings();refreshMenu();}));
  row.appendChild(toggleBtn('Música',()=>settings.music,v=>{settings.music=v;saveSettings();refreshMenu();}));
  row.appendChild(toggleBtn('Ghost',()=>settings.ghost,v=>{settings.ghost=v;saveSettings();refreshMenu();}));
  b.appendChild(row);
  b.appendChild(slider('Volume música',0,1,0.05,()=>settings.musicVol,v=>{settings.musicVol=v;saveSettings();}));
  b.appendChild(slider('Volume efeitos',0,1,0.05,()=>settings.sfxVol,v=>{settings.sfxVol=v;saveSettings();}));
  b.appendChild(btn('Abandonar partida',()=>Confirm.ask('Abandonar a partida? Você perde e o oponente vence.',()=>Net.forfeitLocal()),'danger'));
}
/** Sair de uma partida em andamento. Zen grava a sessão (sem recorde); outros modos descartam. */
function leaveGame(){
  if(G&&G.rules&&G.rules.recordOnExit&&!G.overDone&&G.ms>3000){ G.overDone=true; Results.commit(Results.compile(G,'exit')); }
  goMenu();
}
function goMenu(){ state='MENU'; stopMusic(); G=null; Ghost.clear(); Theme.clearOverride(); Social.syncUi(); hideAll(); Updater.maybeShow(); show('menu'); showTutBanner(false); Replay.stop(); Versus.stop();
  $('pauseBtn').style.display='none'; canvas.style.filter=''; }

/* ================= UPDATE ================= */
function update(dt){
  if((state!=='PLAY'&&state!=='REPLAY'&&state!=='VERSUS')||!G||G.over) return;
  G.ms+=dt*1000; G.tick++;
  if(G.speedT>0){ G.speedT-=dt; if(G.speedT<=0) G.speed=1; }
  if(G.blurT>0){ G.blurT-=dt; if(G.blurT<=0) canvas.style.filter=''; }
  if(G.rules.tutorial){ Tut.tick(); if(!G) return; }
  if(G.rules.timeLimit){ G.timeAcc+=dt;
    while(G.timeAcc>=1){ G.timeAcc-=1; G.timeLeft--;
      if(G.timeLeft<=0){ G.won=!G.rules.goal||G.rules.goal.type==='time'; gameOver('time'); return; } } }
  const p=G.active; if(!p) return;
  const iv=interval();
  if(G.soft){
    if(!collides(cells(p.t,p.rot,p.x,p.y+1),G.grid)){ p.y++; G.lastRot=false; G.score+=G.level; G.lockT=0; tutEv('soft'); }
  } else if(!G.rules.noGravity){
    G.fallAcc+=dt;
    while(G.fallAcc>=iv){ G.fallAcc-=iv;
      if(!collides(cells(p.t,p.rot,p.x,p.y+1),G.grid)){ p.y++; G.lastRot=false; G.lockT=0; } }
  }
  if(collides(cells(p.t,p.rot,p.x,p.y+1),G.grid)){
    G.lockT+=dt;
    if(G.lockT>=0.5&&!(G.rules.noGravity&&!G.soft)) lockPiece();
  } else G.lockT=0;
}
function updateFx(dt){
  FX.t+=dt;
  const lite=Perf.save();                                       // economia: sem partículas/tremor/clarão e fundo parado
  if(!settings.fx||lite){ FX.shake=0; FX.parts.length=0; FX.screen=null; FX.pulse=0; }
  for(let i=FX.parts.length-1;i>=0;i--){ const q=FX.parts[i];
    q.life-=dt; if(q.life<=0){FX.parts.splice(i,1);continue;}
    q.vy+=CELL*22*dt; q.x+=q.vx*dt; q.y+=q.vy*dt; }
  for(let i=FX.flash.length-1;i>=0;i--){ FX.flash[i].t-=dt; if(FX.flash[i].t<=0) FX.flash.splice(i,1); }
  for(let i=FX.lock.length-1;i>=0;i--){ FX.lock[i].t-=dt; if(FX.lock[i].t<=0) FX.lock.splice(i,1); }
  if(FX.trail){ FX.trail.t-=dt; if(FX.trail.t<=0) FX.trail=null; }
  if(FX.screen){ FX.screen.t-=dt; if(FX.screen.t<=0) FX.screen=null; }
  FX.shake*=Math.exp(-dt*9); if(FX.shake<.2) FX.shake=0;
  FX.pulse=Math.max(0,FX.pulse-dt*1.3);
  if(!lite){
    BG.stars.forEach(s=>{ s.y-=s.v*dt; if(s.y<-.02){ s.y=1.02; s.x=Math.random(); } });
    BG.fall.forEach(f=>{ f.y+=f.v*dt; f.r+=f.rs*dt; if(f.y>1.15){ f.y=-.2; f.x=Math.random(); f.t=pickT(); } });
  }
  // suavização visual de CADA tabuleiro em jogo (no Versus são dois; antes só o G global — o tabuleiro 1 ficava com a peça parada/apagada)
  (Versus.active ? Versus.B : (G ? [G] : [])).forEach((g)=>smoothBoard(g,dt));
}
function smoothBoard(g,dt){
  g.disp+=(g.score-g.disp)*Math.min(1,dt*9); if(Math.abs(g.score-g.disp)<1) g.disp=g.score;
  for(let r=0;r<ROWS;r++){ if(g.rowOff[r]){ g.rowOff[r]-=g.rowOff[r]*Math.min(1,dt*16); if(Math.abs(g.rowOff[r])<.02) g.rowOff[r]=0; } }
  if(g.active){ const p=g.active; p.age+=dt; p.dx+=(p.x-p.dx)*Math.min(1,dt*30); if(Math.abs(p.x-p.dx)<.01) p.dx=p.x; }
  if(state==='OVER'&&g===G) g.overT+=dt;
}
const pickT=()=>'IJLOSTZ'[(Math.random()*7)|0];
