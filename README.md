# Tetris — código próprio

Tetris para Android feito do zero, sem anúncios e sem rede.

- Grade 10×20, sorteio 7-bag, hold, peça-fantasma, T-Spin e Back-to-Back
- Gravidade pela tabela de quadros (níveis 1–30)
- Tela inicial neon com TODOS os modos (CLASSIC, 2 MINUTES, STRATEGY, ZEN, SPRINT 40, DAILY, CUSTOM, VERSUS, TORNEIO, TUTORIAL) e os botões LEVEL, THEME, GHOST, MUSIC, SOUND, que acompanha o tema escolhido
- Modos: **Classic**, **2 Minutes** (Ultra), **Strategy** (bloco-pergunta com 9 habilidades), **Zen** (sem game over), **Sprint 40**, **Desafio diário** (determinístico por data), **Desafios personalizados**, **Versus** (IA em 3 níveis ou 2 jogadores) e **Torneios** eliminatórios
- **Atualização dentro do app** (procura a última release, baixa e instala; `docs/UPDATES.md`) e versão + créditos na tela inicial
- Fantasma do seu recorde, vibração por ação, modo economia de bateria, avatares e PIN por perfil, temas/skins desbloqueáveis com estrelas, tema dinâmico e backup automático do Android
- Tutorial interativo, estatísticas, histórico, ranking local (um por perfil), conquistas (com recompensas em estrelas)
- **Online em rede local** (Wi-Fi/hotspot ou VPN): crie ou procure uma sala e jogue Versus contra outra pessoa em outro aparelho, cada um com a sua tela cheia e latência de comando ≈ 0 (`docs/ONLINE.md`)
- **Perfis locais** com dados isolados, **replays** determinísticos (exportar/importar com verificação), **backup/restauração** transacional
- 4 temas + **editor de temas** que personaliza tudo: tabuleiro, peças e a **interface** (janelas, botões e textos), com validação de contraste, 4 skins de peças, controles e áudio personalizáveis
- Sons e música sintetizados (WebAudio) com volumes independentes; tudo offline e sem anúncios
- Android 6.0+ (minSdk 23). O jogo é HTML/Canvas/JS em `app/src/main/assets` (módulos em `js/`), dentro de uma WebView. Arquitetura: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · Desempenho: [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md)

> Nota de versão 1.3.0: corrigida a rotação de estado 2 da peça **S**, que assumia o formato de um Z. Por isso `ENGINE_VERSION` passou a `E2` (replays de versões anteriores não são compatíveis).

## Controles
Toque gira (o lado escolhe o sentido) · arrastar move · arrastar para baixo = queda suave · deslizar para baixo = queda dura · deslizar para cima = hold · Voltar = pausa.
Teclado: setas, Z/X girar, Espaço queda dura, C hold, P pausa.

## Build
O APK é compilado pelo GitHub Actions ao enviar uma tag `v*` (ver `.github/workflows/release.yml`).

## Testes
241 testes automatizados (regras do motor, modos, replays determinísticos, IA/Versus, torneios, perfis, backup, robustez/fuzz, caches de desenho). Carregam o `index.html` real em Node com DOM simulado e semente fixa — não exigem dependências:

```
node --test tests/*.test.js
```
O CI roda os testes em todo push/PR e só compila o APK se passarem.

## Primeiro acesso
Ao abrir o app pela primeira vez é obrigatório escolher um **nome de perfil** (diferente do padrão "Jogador 1") e um **avatar**. Quem já tinha o nome padrão vê o aviso "Você deve mudar seu nome"; os dados continuam no mesmo perfil.

## Tetris Save Manager para Android

O módulo independente `save-manager-android` gera um segundo aplicativo Android, separado do jogo Tetris. Ele usa a identidade visual de blocos do Tetris e abre backups exportados pelo próprio jogo através do seletor de documentos do Android.

Recursos:
- Leitura e exportação de backups JSON v1 e TMB v2.
- Suporte a backups TMB protegidos por senha (PBKDF2-HMAC-SHA256 + AES-256-GCM).
- Seleção de perfil, resumo de partidas e conquistas.
- Adição de estrelas em quantidade livre e atalhos.
- Desbloqueio total ou seletivo de conquistas, temas e skins.
- Edição de métricas numéricas já existentes em `stats`.
- Desfazer até 50 alterações, comparar backups e carregar uma versão anterior.
- Exportação como novo arquivo; o original nunca é sobrescrito automaticamente.

Como usar:
1. No jogo Tetris, exporte um backup em Configurações → Backup e restauração.
2. Abra o Tetris Save Manager e selecione o arquivo JSON ou TMB.
3. Edite o perfil e os dados desejados.
4. Exporte uma cópia e importe-a no jogo.

Build:
- `gradle :save-manager-android:assembleDebug`
- APK: `save-manager-android/build/outputs/apk/debug/save-manager-android-debug.apk`

O aplicativo não pede permissões de armazenamento amplo, não exige root e não acessa dados privados do jogo. O usuário escolhe explicitamente os arquivos usando o Storage Access Framework.
