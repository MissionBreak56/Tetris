'use strict';
/* Editor local de saves. Edita somente os dados do perfil ativo e reaproveita
   o validador, snapshot durável e rollback transacional do Backup existente. */
const SaveEditor = {
  labels: {
    bestScore: 'Recorde Classic', bestScore2Minutes: 'Recorde 2 Minutes',
    bestScoreStrategy: 'Recorde Strategy', bestSprintMs: 'Recorde Sprint',
    startLevel: 'Nível inicial', zenLevel: 'Nível Zen', spent: 'Moedas / gastos',
    stats: 'Estatísticas', history: 'Histórico de partidas', achv: 'Conquistas',
    rewards: 'Recompensas', daily: 'Desafios diários', tut: 'Tutorial',
    ctl: 'Controles', themes: 'Temas', skin: 'Skin', custom: 'Desafios personalizados',
    tourney: 'Torneios', tourneyWins: 'Vitórias em torneios', h2h: 'Confrontos',
    ghost: 'Fantasma', ghostRace: 'Corrida fantasma', replays: 'Replays',
    vibMap: 'Mapa de vibração', dynTheme: 'Tema dinâmico', isSound: 'Efeitos sonoros',
    isMusic: 'Música', isShowGhost: 'Mostrar fantasma', isVabiration: 'Vibração',
    isTouchControl: 'Controles por toque', musicVol: 'Volume da música',
    sfxVol: 'Volume dos efeitos', isFx: 'Efeitos visuais', oppView: 'Miniatura do oponente',
    isPerf: 'Desempenho', updAuto: 'Atualização automática'
  },
  currentRaw(key) {
    try { return localStorage.getItem(Profile.prefixFor(Profile.state.current) + key); }
    catch (e) { return null; }
  },
  isJsonKey(key, raw) {
    if (Backup.JSON_KEYS.includes(key)) return true;
    const value = raw == null ? this.currentRaw(key) : raw;
    return typeof value === 'string' && (value.trim().startsWith('{') || value.trim().startsWith('['));
  },
  displayValue(key, raw) {
    if (raw == null) return '';
    if (this.isJsonKey(key, raw)) {
      try { return JSON.stringify(JSON.parse(raw), null, 2); } catch (e) { return raw; }
    }
    return raw;
  },
  validateValue(key, value) {
    if (typeof value !== 'string' || value.length > Backup.MAX_VALUE) return 'Valor grande ou inválido';
    if (value === '') return null;
    if (this.isJsonKey(key, value)) {
      try { JSON.parse(value); } catch (e) { return 'Este campo exige JSON válido'; }
    } else if (!/^[A-Za-z0-9_.-]{0,40}$/.test(value)) {
      return 'Este campo aceita somente letras, números, ponto, hífen e sublinhado (até 40 caracteres)';
    }
    return null;
  },
  apply(key, value) {
    if (!Store.KEYS.includes(key)) return { ok: false, errors: ['Campo de save desconhecido'] };
    const error = this.validateValue(key, value);
    if (error) return { ok: false, errors: [error] };
    const pid = Profile.state.current;
    const raw = Backup.text();
    let backup;
    try { backup = JSON.parse(raw); } catch (e) { return { ok: false, errors: ['Não foi possível preparar o save atual'] }; }
    const data = backup.data.profiles[pid] || (backup.data.profiles[pid] = {});
    if (value === '') delete data[key];
    else data[key] = value;
    backup.sum = fnv(JSON.stringify(backup.data));
    return Backup.restore(JSON.stringify(backup));
  }
};

function openSaveEditor() {
  Sheet.push('Editor de saves', (b) => {
    const profile = Profile.cur();
    b.appendChild(h('div', { class: 'hint', text: 'Edite os dados locais do perfil ativo (' + profile.name + '). Campos JSON são formatados para leitura. Antes de gravar, o editor valida o conteúdo e usa o sistema de snapshot e restauração transacional do jogo.' }));
    const select = h('select', { class: 'txt' });
    Store.KEYS.forEach((key) => {
      const opt = h('option', { value: key, text: (SaveEditor.labels[key] || key) + '  [' + key + ']' });
      select.appendChild(opt);
    });
    const area = h('textarea', { class: 'txt', rows: '12', spellcheck: 'false', autocapitalize: 'off' });
    const info = h('div', { class: 'hint' });
    const out = h('div', { class: 'errs' });
    const load = () => {
      const key = select.value, raw = SaveEditor.currentRaw(key);
      area.value = SaveEditor.displayValue(key, raw);
      info.textContent = (SaveEditor.isJsonKey(key, raw) ? 'Formato: JSON. Edite a estrutura sem remover campos obrigatórios.' : 'Formato: valor simples. Campo vazio remove esta chave do perfil.') +
        (raw == null ? ' Este campo ainda não possui valor salvo.' : ' Tamanho atual: ' + raw.length + ' caracteres.');
      out.textContent = '';
      out.className = 'errs';
    };
    select.onchange = load;
    b.appendChild(sec('CAMPO DO SAVE'));
    b.appendChild(select);
    b.appendChild(area);
    b.appendChild(info);
    b.appendChild(btn('Validar alterações', () => {
      const key = select.value, value = area.value;
      const error = SaveEditor.validateValue(key, value);
      if (error) { out.textContent = error; out.className = 'errs'; return; }
      if (value !== '' && SaveEditor.isJsonKey(key, value)) {
        try { JSON.parse(value); } catch (e) { out.textContent = 'JSON inválido'; return; }
      }
      out.textContent = 'Conteúdo válido. Nenhum dado foi alterado ainda.';
      out.className = 'errs ok';
    }));
    b.appendChild(btn('Gravar no save', () => {
      const key = select.value, value = area.value, error = SaveEditor.validateValue(key, value);
      if (error) { out.textContent = error; out.className = 'errs'; return; }
      Confirm.ask('Aplicar a alteração em "' + (SaveEditor.labels[key] || key) + '" no perfil ' + profile.name + '? O estado atual será preservado para recuperação.', () => {
        const result = SaveEditor.apply(key, value);
        if (!result.ok) { out.textContent = (result.errors || ['Falha ao gravar']).join(' · '); out.className = 'errs'; return; }
        const raw = SaveEditor.currentRaw(key);
        area.value = SaveEditor.displayValue(key, raw);
        out.textContent = 'Save atualizado e conferido com sucesso.';
        out.className = 'errs ok';
      });
    }));
    b.appendChild(h('div', { class: 'hint', text: 'O editor não expõe PINs, dados globais de ranking nem saves de outros perfis. Para editar outro perfil, troque-o primeiro na tela Perfis.' }));
    load();
  });
}
Hub.add(71, 'Editor de saves', openSaveEditor, 'data');
