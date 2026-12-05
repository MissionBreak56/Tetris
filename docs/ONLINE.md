# Modo online em rede local

Dois aparelhos Android no **mesmo Wi-Fi (ou hotspot)** jogam Versus um contra o outro. Não usa internet nem servidor externo.

## Como usar
1. Um jogador abre **ONLINE → Criar sala** (aparece o IP dele).
2. O outro abre **ONLINE → Procurar salas** (a sala aparece sozinha) ou digita o IP em **Conectar por IP**.
3. O anfitrião toca em **Iniciar partida**. Perde quem topar primeiro; desistir (botão de pausa/voltar) dá a vitória ao outro.
4. No fim, **Retry** pede revanche (o anfitrião inicia). **Home** encerra a conexão.

Requisitos: mesma versão do app nos dois aparelhos (o aperto de mão compara protocolo e `ENGINE_VERSION`), Wi-Fi sem isolamento de clientes
("AP isolation" desligado). Faixas aceitas: redes privadas (10.x, 172.16–31.x, 192.168.x, 169.254.x) e de VPN (Tailscale 100.64–127.x, Hamachi 25.x).

## Jogar à distância com VPN
Qualquer VPN que coloque os dois celulares na mesma rede virtual serve (Tailscale, ZeroTier, WireGuard, Hamachi...):
1. Os dois entram na mesma rede da VPN.
2. O anfitrião toca em **Criar sala**: a tela lista **todos os IPs do aparelho** com o nome da interface (ex.: `wlan0`, `tun0`, `tailscale0`); ele passa o IP da interface da VPN.
3. O outro usa **Conectar por IP** (a busca automática não atravessa VPN, pois o broadcast UDP não é repassado).

A porta TCP 47600 precisa estar liberada na VPN (por padrão está).

## Ping
No lobby e durante a partida os aparelhos trocam `p`/`pong` com carimbo de tempo e medem o RTT (mediana das últimas 12 medidas), mostrado no lobby e no topo da partida.
Não há mais "atraso de entrada" fixo: o ping só afeta o quão rápido você *vê* as jogadas do oponente (≈ RTT/2) e quantas correções ocorrem.
Acima de ~750 ms de ida o jogo espera o oponente (janela de previsão) e mostra "Aguardando o oponente…" — mesmo assim nunca dessincroniza.

## Tela
No online **cada jogador vê só a sua tela**, em tela cheia, igual ao modo solo (tabuleiro grande, Hold, Next, pontuação, mensagens de TETRIS/T-SPIN/COMBO e os mesmos gestos).
O que é específico da partida online:
- uma **miniatura do tabuleiro do oponente** na coluna esquerda, abaixo do Hold (pilha, peça atual, lixo a caminho e K.O.). Dá para desligar em **Ajustes → Miniatura do oponente (online)**;
- uma **barra vermelha** na margem esquerda da sua moldura mostrando quantas linhas de lixo estão a caminho;
- "vs Nome · ping" sob a pontuação e **WIN / K.O.** sobre o seu tabuleiro ao final.
O Versus local (contra a IA ou dois jogadores no mesmo aparelho) continua com a tela dividida.

## Arquitetura
- **Camada de rede** (`LanNet.java`, Java puro, testado na JVM): anfitrião = `ServerSocket` TCP 47600 + anúncio por broadcast UDP (47601)
  até alguém conectar; cliente = `scan` (escuta anúncios) ou `join` por IP. Uma única conexão; mensagens em **linhas UTF-8**
  (limite 16 KB; excedeu = conexão fechada). `listen(porta)` reabre a porta **sem anunciar a sala** (usado na retomada de partida). `MainActivity` expõe `lanHost/lanListen/lanScan/lanJoin/lanSend/lanClose/lanIp` ao JavaScript
  e mantém um `MulticastLock` durante a busca.
- **Protocolo** (`js/net.js`, versão 7, JSON por linha): `hello{p,eng,name,av}` / `nack` / `start{seed,sid}` / `again` (revanche: cada lado avisa que quer) / `in{s,a,u,e}` / `rs{a}` / `resume{p,eng,sid,a}` / `h{t,h}` / `sync{t,st}` (estado do anfitrião) / `emote{i}` / `p{t}` / `pong{t}` / `bye`.
  Nada além de `hello` é aceito antes do aperto de mão; valores são validados (inteiros, limites, nomes sanitizados). Versão de protocolo diferente é recusada.
- **Sincronização por previsão com correção (rollback)** — latência dos seus comandos ≈ 0:
  os dois aparelhos simulam **os dois tabuleiros** com a mesma semente (motor determinístico, ver replays). Suas ações valem **no próximo tick**
  (≤ 16 ms) e são enviadas **no instante do toque**. O tabuleiro do oponente é *previsto* sem ação nova; quando uma ação dele chega com tick
  já simulado, o jogo volta ao *snapshot* daquele tick e re-simula em silêncio até o presente (sem repetir som/efeitos). A mensagem `in`
  carrega as ações novas e a promessa monotônica `u` ("não haverá ação minha antes do tick u+1"). Janela: o jogo só prevê até 45 ticks (≈ 0,75 s)
  além do que o oponente já confirmou (depois espera) e guarda 70 snapshots. Custo medido: ~0,3–1 ms por correção com latências de rede local.
- **Fim de partida confirmado**: derrota/vitória só vale quando todas as ações anteriores ao fim são conhecidas; o estado final vem do snapshot
  do tick do fim, idêntico nos dois aparelhos (um topo "previsto" que depois some com uma ação atrasada é desfeito).
- **Detecção de divergência**: a cada 120 ticks cada lado envia o hash do estado **confirmado** (o grid entra só como ocupação 0/1: as cores vêm do tema de cada aparelho e podem diferir) (a partir dos snapshots) dos dois tabuleiros;
  hash diferente **não encerra mais na hora**: o anfitrião é a referência e envia o estado confirmado daquele tick (`sync`, grid em letras — independente do tema), o cliente volta a ele e re-simula
  com as ações já recebidas (`Versus.netDesync` / `netRecvSync`). Até 3 correções por partida; a 4ª, estado inválido ou ausente em 5 s encerra ("dessincronizaram") sem estatística.
  No **fim** da partida os dois também conferem o hash do estado final antes de encerrar (uma divergência nos últimos ticks não dá resultados diferentes). Mensagens inválidas, fora de ordem ou além da janela abortam.
- **Regra online — linhas cinzas**: a cada **2 linhas coloridas** que um jogador limpa, **uma linha cinza (lixo) do próprio tabuleiro dele é quebrada** (a de baixo primeiro; as de cima descem).
  Linhas de lixo que ele limpa não contam; sobra 0 ou 1 linha para a conta seguinte (`Versus.gl`, parte do estado/snapshot/hash). Roda dentro da simulação (`Versus.onLock` → `breakGray`), então é idêntica nos dois
  aparelhos. Vale em **todos** os modos Versus (online, contra a IA e 2 jogadores na mesma tela).
- **Social**: `js/social.js`. **Revanche** só começa quando os DOIS tocam em "Revanche" (o botão mostra "Aguardando o oponente…" e avisa quando o outro quer; pedido que chega antes de a sua partida terminar é guardado).
  **Placar contra cada oponente** (por perfil, `h2h`: vitórias × derrotas por nome; partida interrompida não conta; aparece na sala e na tela final). **Emotes** (💬, 8 opções, limite de 1 por 1,2 s, só online).
  **Avatar** do perfil vai no `hello` (índice validado) e aparece no nome do oponente.
- **Ritmo do relógio e aviso de espera**: se um aparelho engasga (GC, notificação, app em 2º plano por instantes), o outro ficava "encostado" no limite da previsão
  **para sempre** (o adiantamento nunca diminuía) e mostrava "Aguardando o oponente…" com o jogo fluindo. Agora quem está adiantado (mínimo recente de
  `ticks − (remoteUpto+1)` acima de ≈ meia latência + 6 ticks) anda até **20% mais devagar** (`Versus.netPace`, só escala o tempo — os ticks seguem iguais, sem risco de
  dessincronia) até o excesso sumir; latência normal não muda nada. O aviso só aparece quando o jogo está **realmente travado** no limite por mais de 0,35 s (`net.stall`).
- **Reconexão automática (queda no meio da partida)**: soquete fechado ou 5 s sem receber nada **não é mais derrota**. Os dois lados entram em "Reconectando…"
  (o jogo fica parado nos dois, com contagem regressiva na tela) por até **20 s**: o anfitrião reabre a porta com `listen` (sem anunciar) e o cliente tenta
  conectar de novo a cada 1 s. Ao reconectar trocam `resume{sid,a}` (`sid` = identificador secreto da sessão, gerado pelo anfitrião em `start`; conexões de outra
  sessão/aparelho são ignoradas) e cada um **reenvia só as mensagens `in` que o outro não recebeu**. Cada `in` tem número de sequência `s` e confirma `a` (última do oponente
  recebida): duplicatas são ignoradas, uma lacuna pede `rs{a}` (reenvio) e o registro de envio é aparado pelas confirmações. Durante a queda só `SOFT_OFF` é aceito
  (nenhuma entrada acumula e a queda suave não fica presa). Passou de 20 s: partida interrompida **sem vencedor**. `bye` (sair/desistir de propósito) continua dando a vitória na hora.
  App em segundo plano/tela apagada (relógio parado > 3 s) não é confundido com queda. `p`/`pong` a cada ~0,5 s (lobby) / ~1 s (partida) medem o ping mostrado na tela.
- **Baixa latência no Android**: `TCP_NODELAY` + `IPTOS_LOWDELAY`, e `WifiLock` em modo de baixa latência (`WIFI_MODE_FULL_LOW_LATENCY`, Android 10+; `HIGH_PERF` antes)
  enquanto houver sala/partida (permissão `WAKE_LOCK`).
- **Resultado**: modo 10 ("Online (rede local)") nas estatísticas/conquistas do perfil local; fora do ranking oficial e sem replay.

## Testes
`tests/net.test.js` simula dois aparelhos com uma rede falsa (latência 0 a 25 quadros, jitter, corte, adulteração, mensagens inválidas, desistência,
revanche, **quedas e reconexões aleatórias com mensagens perdidas**) e compara cada partida com uma **simulação de referência offline** alimentada pelo registro real das ações (mesmo hash final, mesmos ticks e vencedor); `tests/java/LanNetTest.java` testa sockets, ordem, UTF-8, limite de linha, recusa do segundo cliente,
descoberta UDP e erros (roda no CI).

## Pausa combinada (v1.7.5+)
No online não há pausa unilateral (o oponente continuaria jogando). O fluxo é por acordo, com mensagens `{k:'pz', t:...}`:
`req` (pedido) → o outro vê só um aviso no topo e aceita tocando em **pausar** (`acc`) ou ignora (expira em 15 s / `cxl` / `dec`).
Ao aceitar, os DOIS congelam (a simulação só para de avançar ticks, como na queda de conexão, então não há dessincronia) e abrem o menu **Pausa online**.
Cada um toca em **Continuar** (`rdy`); quem toca primeiro vê "aguardando", o outro vê "✔ [nome] está pronto!". A partida só volta quando os dois estiverem prontos.
Depois de uma reconexão, `sync` reconcilia o estado (mensagens podem se perder na queda). Pedidos cruzados pausam direto. Abandonar durante a pausa encerra a partida normalmente.

## Duração da partida (v1.9.2+, protocolo 8)
O **anfitrião** escolhe a duração no lobby (campo em minutos: padrão **10**, de **1 a 60**; acima de 60 vira 60; vazio/0 não inicia). A duração vai no `start`
(`{k:'start', seed, sid, mins}`) e os **dois** aparelhos usam o mesmo limite de ticks (`mins × 3600`, 60 ticks/s) em `Versus.limit` (o antigo `MAX_TICKS` de 5 min continua sendo o padrão dos modos locais).
O convidado só aceita `start` com `mins` inteiro de 1 a 60 (senão ignora). A revanche mantém a duração enquanto a conexão durar; ao desconectar volta a 10.
Como mudou o início da partida, `PROTO` passou de 7 para **8**: versões antigas são recusadas com "outra versão do jogo" (em vez de jogarem durações diferentes e dessincronizarem).
No fim do tempo o vencedor segue a regra de sempre (`Versus.decide`: quem não perdeu, depois ataques enviados, depois pontos).

## Controles que "morrem" / peças caindo sem controle (v1.9.4)
Causas encontradas e corrigidas (todas com testes em `tests/online_input.test.js` e `tests/online_modes.test.js`, que **falham no código antigo**):
1. **Toque "perdido"**: o Android às vezes não entrega `pointerup`/`pointercancel` (gesto do sistema, 3 dedos, sombra de notificações). O registro do toque ficava para sempre e `pointerdown` ignorava
   todo toque novo → comandos mortos e as peças caíam sozinhas. Agora um novo `pointerdown` **substitui** o toque antigo (e solta a queda suave dele). Vale também no solo.
2. **Queda suave presa**: soltar o dedo durante a pausa/contagem (estado ≠ `VERSUS`) descartava o `SOFT_OFF`. Agora `SOFT_OFF` passa sempre; há `releaseTouches()` ao entrar/sair da pausa, ao perder o foco (`blur`) e ao ir
   para segundo plano (`visibilitychange`), e uma **rede de segurança** a cada quadro (`softGuard`): queda suave sem dedo nem tecla, ou dedo sem nenhum evento por 2,5 s, é solta. Solo: `soloSoftGuard`.
3. **Overlay esquecido**: o menu "Partida online" (`pzAsk`) não era fechado por `hideAll()`; se ficasse aberto quando a partida acabava, cobria a revanche e engolia os toques. Agora `hideAll()` o fecha.
   O diálogo de atualização também nunca aparece por cima de uma partida (espera o menu).
4. **Contagem 3-2-1 antiga** podia mudar o estado depois de a partida acabar/ser abandonada na contagem (voltava a `VERSUS` e ligava a música). Agora cada contagem tem um `token`.
5. **Pausa travada**: se um lado terminava a partida antes de o pedido de pausa chegar, o outro ficava pausado para sempre. Agora quem termina envia `pz:fin` e o outro volta e também termina.
6. `rs{a:-1}` (pedido legítimo de reenvio logo no começo) era tratado como inválido; agora é aceito.

Nível/gravidade: no online `levelUps` continua ligado (a cada 10 linhas sobe 1 nível; não muda).

