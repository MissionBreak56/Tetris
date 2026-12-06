# Tetris Save Manager

Aplicativo desktop independente para Windows. Não é integrado ao APK e não modifica o projeto Android.

## Recursos
- Edição de campos com categorias, pesquisa, explicações e comparação antes/depois.
- Adição de estrelas em quantidade livre, com atalhos de 100, 500, 1.000 e 10.000.
- Editor de progresso que altera apenas métricas numéricas já existentes em `stats`.
- Desbloqueio total ou seletivo de conquistas, temas e skins.
- Desfazer as últimas alterações em memória (até 50 operações).
- Comparação de dois backups, perfil por perfil e campo por campo.
- Carregamento/restauração de uma versão anterior e backup automático antes de sobrescrever.
- Preservação de replays, histórico, configurações e campos adicionais desconhecidos.

## Uso
1. No Tetris, abra Configurações → Backup e restauração.
2. Exporte um backup JSON ou TMB para o computador.
3. Abra TetrisSaveManager.exe e selecione o arquivo. Informe a senha se necessário.
4. Escolha um perfil e edite os campos ou use as ferramentas de progresso/desbloqueio.
5. Salve uma cópia ou substitua o original; a substituição cria antes uma cópia .bak.
6. No Android, importe o arquivo alterado pelo menu de backup do jogo.

## Compatibilidade
- Backup JSON v1 com checksum FNV-1a do Tetris.
- Backup TMB v2 com SHA-256 e, quando protegido, PBKDF2-HMAC-SHA256 + AES-256-GCM.
- Validação de estrutura, campos JSON e valores antes de gravar.
- TMB protegido é regravado com salt e IV novos.
- O editor de progresso não inventa chaves ou estatísticas ausentes.
- Não acessa dados privados do Android. A exportação pelo próprio jogo é necessária.

## Privacidade e segurança
Processamento local, sem rede, telemetria ou conta. Ao substituir o original, cria primeiro um arquivo .bak com nome único quando necessário. As alterações permanecem em memória até serem salvas.

## Desenvolvimento
Requer Python 3.12+ e requirements.txt. No PowerShell, nesta pasta:
- `$env:PYTHONPATH = "src"`
- `python -m unittest discover -s tests -v`
- `python src/main.py`

O GitHub Actions executa testes e gera TetrisSaveManager.exe como artefato Windows x64.
