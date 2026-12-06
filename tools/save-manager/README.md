# Tetris Save Manager

Aplicativo desktop independente para Windows. Não é integrado ao APK e não modifica o projeto Android.

## Uso
1. No Tetris, abra Configurações → Backup e restauração.
2. Exporte um backup JSON ou TMB para o computador.
3. Abra TetrisSaveManager.exe e selecione o arquivo. Informe a senha se necessário.
4. Escolha um perfil e dê duplo clique no campo que deseja modificar.
5. Salve uma cópia ou substitua o original; a substituição cria antes um arquivo .bak.
6. No Android, importe o arquivo alterado pelo menu de backup do jogo.

## Compatibilidade
- Backup JSON v1 com checksum FNV-1a do Tetris.
- Backup TMB v2 com SHA-256 e, quando protegido, PBKDF2-HMAC-SHA256 + AES-256-GCM.
- Validação de estrutura, chaves conhecidas e campos JSON antes de gravar.
- TMB protegido é regravado com salt e IV novos.
- Não acessa dados privados do Android. A exportação pelo próprio jogo é necessária.

## Privacidade
Processamento local, sem rede, telemetria ou conta. Ao substituir o original, cria primeiro uma cópia .bak.

## Desenvolvimento
Requer Python 3.12+ e requirements.txt. No PowerShell, nesta pasta:
- $env:PYTHONPATH = "src"
- python -m unittest discover -s tests -v
- python src/main.py

O GitHub Actions executa testes e gera TetrisSaveManager.exe como artefato Windows x64.
