for (const id of ['editor', 'settings']) {
  $('#' + id).addEventListener('cancel', event => {
    event.preventDefault();
    closeForm(event.currentTarget);
  });
}

$('#editor-close').onclick = $('#editor-cancel').onclick = () => closeForm($('#editor'));
$$('[data-view]').forEach(b => b.addEventListener('click', () => view(b.dataset.view)));
// Celular: as telas que não cabem na barra de baixo ficam em "Mais".
const sheet = $('#nav-sheet');
$('#more-tab').onclick = () => sheet.showModal();
sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('button')) sheet.close(); });
$('#filter-toggle').onclick = () => {
  const open = $('#entry-filters').classList.toggle('open');
  $('#filter-toggle').setAttribute('aria-expanded', String(open));
};
$$('[data-new]').forEach(b => b.onclick = () => b.dataset.new === 'entry-planned' ? edit('entry', null, { status: 'planned', date: addDays(today(), 7) }) : edit(b.dataset.new));

// Menu Arquivo
$('#save-btn').onclick = () => path ? saveDisk().catch(() => {}) : openStorage();
$('#import-btn').onclick = () => $('#file-input').click();
const menu = $('#more-menu');
menu.addEventListener('click', e => { if (e.target.closest('.menu-list button')) menu.open = false; });
document.addEventListener('click', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
$('#settings-btn').onclick = openStorage;
$('#download-btn').onclick = download;
$('#statement-btn').onclick = () => openStatement();
$('#entries-import-btn').onclick = () => openStatement();
$('#cards-import-btn').onclick = () => doc.cards.length ? openStatement(selectedCardId) : edit('card');
$('#settings-close').onclick = () => closeForm($('#settings'));
$('#enable-save').onclick = () => activateSavePath($('#save-path').value.trim());
$('#disable-save').onclick = async () => {
  if (!await askConfirm('Parar de salvar no arquivo? Os dados continuam neste navegador, mas sem a proteção do arquivo.', { title: 'Parar de salvar no arquivo', confirm: 'Parar de salvar', danger: true })) return;
  path = '';
  fileEtag = null;
  saveError = '';
  clearTimeout(saveTimer);
  cache();
  $('#settings').close();
  fileStatus();
  notify('O MONEI não está mais salvando em arquivo.');
};

$('#undo-btn').onclick = () => {
  if (!undo.length) return;
  doc = JSON.parse(undo.pop());
  revision++;
  cache();
  render();
  if (path) saveDisk().catch(() => {});
  notify('Última alteração desfeita.');
};

$('#finish-btn').onclick = async () => {
  if (path) {
    try {
      await saveDisk();
      if (!dirty()) notify('Tudo salvo no arquivo. Pode fechar esta aba com segurança.');
    } catch {}
  } else {
    openStorage();
    notify('Antes de fechar, escolha um arquivo no PC para não perder nada.');
  }
};

$('#welcome-import').onclick = () => $('#file-input').click();
$('#file-input').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 25000000) throw Error('Arquivo maior que 25 MB.');
    const raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    const oldFormat = raw?.version === 1;
    const loaded = validate(raw);
    if (active && dirty() && !await askConfirm('Substituir o que está aberto agora pelo arquivo escolhido? O que não foi salvo será perdido.', { title: 'Abrir outro arquivo', confirm: 'Substituir', danger: true })) return;
    start(loaded);
    savedRevision = -1;
    fileStatus();
    notify(`Arquivo aberto: ${file.name}.${oldFormat ? ' Ele foi convertido para o formato novo; o arquivo original no seu PC não foi alterado.' : ''} Escolha onde salvar para gravar automaticamente.`);
  } catch (error) {
    notify('Não foi possível abrir: ' + error.message, true);
  } finally {
    e.target.value = '';
  }
};

async function newDocument() {
  if (active && !await askConfirm('Começar um arquivo vazio? O que está aberto agora só fica guardado se já estiver salvo em arquivo.', { title: 'Começar outro arquivo', confirm: 'Começar do zero', danger: true })) return;
  start(blank());
  view('overview');
  startOnboarding(0);
}
$('#welcome-new').onclick = $('#new-btn').onclick = newDocument;
$('#preferences-onboarding').onclick = () => startOnboarding(doc.accounts.length ? 1 : 0);

// Recuperação e arquivos encontrados
let recovery = null, recoveredPath = '', recoveredEtag = null, recoveredSavedAt = null;
try {
  const state = JSON.parse(localStorage.getItem(STATE));
  if (state) {
    recovery = validate(state.document);
    recoveredPath = state.path || '';
    recoveredEtag = state.etag || null;
    recoveredSavedAt = state.saved_at || null;
  } else {
    recovery = validate(JSON.parse(localStorage.getItem(KEY)));
  }
} catch {}

if (recovery) {
  $('#recover-btn').hidden = false;
  $('#recover-btn').textContent = recoveredPath ? `Continuar com ${fileNameOnly(recoveredPath)}` : 'Continuar de onde parei neste navegador';
  $('#recover-btn').onclick = resume;
}

function resume() {
  start(recovery, recoveredPath, recoveredEtag);
  lastSavedAt = recoveredSavedAt;
  if (recoveredPath) saveDisk().catch(() => {});
  fileStatus();
  if (!doc.accounts.length) startOnboarding(0);
}

// Quem já usa o MONEI entra direto onde parou. A tela de boas-vindas só aparece no primeiro uso
// ou quando o arquivo mudou (ou sumiu) fora deste navegador: aí a pessoa escolhe qual versão abrir.
async function openWhereLeft() {
  if (recovery?.accounts.length) {
    if (!recoveredPath) return resume();
    try {
      const response = await fetch('/api/file-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: recoveredPath }), signal: AbortSignal.timeout(8000) });
      const status = await response.json();
      if (response.ok && status.exists && status.etag === recoveredEtag) return resume();
      $('#welcome-note').textContent = response.ok && status.exists
        ? `O arquivo ${fileNameOnly(recoveredPath)} foi alterado fora deste navegador. Abra o arquivo para ver a versão mais nova.`
        : `Não encontrei o arquivo ${fileNameOnly(recoveredPath)} na pasta de sempre. A cópia deste navegador continua disponível.`;
      $('#welcome-note').hidden = false;
    } catch {}
  }
  $('#welcome').showModal();
}

fetch('/api/storage-info')
  .then(r => r.ok ? r.json() : null)
  .then(info => {
    if (!info || !info.recent_files?.length) return;
    const box = $('#welcome-recent');
    box.hidden = false;
    box.replaceChildren(el('small', 'Arquivos encontrados no seu PC:', 'note'));
    for (const f of info.recent_files.slice(0, 3)) {
      box.append(button('Abrir ' + f.name, () => openDiskFile(f.path).catch(err => notify(err.message, true)), 'quiet wide'));
    }
  })
  .catch(() => {});

// Filtros e meses
for (const id of ['overview-month', 'entries-month', 'report-month', 'card-month']) $('#' + id).value = today().slice(0, 7);
for (const selector of ['#overview-month', '#report-month', '#horizon', '#card-month', '#forecast-date', '#report-person']) $(selector).onchange = () => render();
for (const selector of ['#entries-month', '#category-filter', '#entries-account-filter', '#entries-type-filter', '#status-filter', '#person-filter']) {
  $(selector).onchange = () => { entriesPage = 0; renderEntries(); };
}
let searchTimer;
$('#search').oninput = () => {
  clearTimeout(searchTimer);
  entriesPage = 0;
  searchTimer = setTimeout(renderEntries, 140);
};
$('#report-search').oninput = () => renderReport();
for (const sel of ['#purchases-card-filter', '#purchases-month-filter', '#purchases-view-mode']) $(sel).onchange = () => renderCardPurchasesTable();
$('#purchases-search').oninput = () => renderCardPurchasesTable();

$$('[data-entries-period]').forEach(btn => {
  btn.onclick = () => {
    const mode = btn.dataset.entriesPeriod;
    $('#entries-month').value = mode === 'all' ? '' : mode === 'prev' ? shiftMonth(today().slice(0, 7), -1) : today().slice(0, 7);
    entriesPage = 0;
    renderEntries();
  };
});
$('#entries-clear-filters').onclick = () => {
  for (const id of ['category-filter', 'entries-account-filter', 'entries-type-filter', 'status-filter', 'person-filter', 'search']) $('#' + id).value = '';
  entriesPage = 0;
  renderEntries();
};

$$('[data-month-step]').forEach(btn => {
  btn.onclick = () => applyMonthStep($('#' + btn.dataset.monthTarget), Number(btn.dataset.monthStep));
});
$('#card-current-month').onclick = () => {
  $('#card-month').value = today().slice(0, 7);
  renderCards();
};

$('#budget-month').onchange = renderBudgets;
$('#copy-budgets-btn').onclick = copyPreviousBudgets;

// Relatórios e CSV
$('#print-btn').onclick = () => { view('reports'); window.print(); };
$('#csv-btn').onclick = () => {
  const r = report(doc, $('#report-month').value, $('#report-person').value);
  const cell = s => '"' + (/^[\s]*[=+@-]/.test(String(s)) ? "'" : '') + String(s).replaceAll('"', '""') + '"';
  const value = n => (n / 100).toFixed(2).replace('.', ',');
  const rows = [['Data', 'Descrição', 'Pessoa', 'Categoria', 'Tipo', 'Valor (R$)'], ...r.entries.map(e => [e.date, entryTitle(e), personName(doc, e.person_id), e.category || '', entryKind(e), value((e.type === 'income' ? 1 : -1) * e.amount_cents)])];
  downloadFile('\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n'), 'relatorio-' + $('#report-month').value + '.csv', 'text/csv;charset=utf-8');
};

// Ciclo de vida
window.addEventListener('beforeunload', e => {
  // Sem arquivo, tudo já está guardado no navegador: só avisa se houver algo que realmente se perderia.
  if ((active && dirty() && (path || !recoveryAvailable)) || formChanged($('#editor')) || formChanged($('#settings'))) {
    if (active) cache();
    e.preventDefault();
    e.returnValue = '';
  }
});
document.addEventListener('visibilitychange', () => {
  if (active && document.visibilityState === 'hidden') {
    cache();
    if (path && dirty()) saveDisk().catch(() => {});
  }
});

// Atalhos
$$('[data-quick]').forEach(b => b.onclick = () => {
  const action = b.dataset.quick;
  if (action === 'purchase') edit('purchase');
  else if (action === 'future') edit('entry', null, { type: 'expense', status: 'planned', date: addDays(today(), 7) });
  else edit('entry', null, { type: action });
});
$$('[data-preset]').forEach(b => b.onclick = () => {
  const name = b.dataset.preset;
  edit('account', null, { name, kind: name === 'Dinheiro vivo' ? 'cash' : name === 'Vale-refeição' ? 'benefit' : 'bank' });
});

// Preferências e tema
$$('button[data-density]').forEach(b => b.onclick = () => { uiPrefs.density = b.dataset.density; savePreferences(); });
$('#show-chart').onchange = e => { uiPrefs.showChart = e.target.checked; savePreferences(); };
$('#reduce-motion').onchange = e => { uiPrefs.reduceMotion = e.target.checked; savePreferences(); };
$('#privacy-default').onchange = e => { uiPrefs.privacyDefault = e.target.checked; savePreferences(); };
$('#preferences-save-location').onclick = openStorage;
$('#preferences-export').onclick = download;
$('#shortcuts-btn').onclick = () => $('#shortcuts').showModal();
$('#shortcuts-close').onclick = () => $('#shortcuts').close();
$('#privacy-toggle').onclick = () => setPrivacyMode(!isPrivate());

document.addEventListener('keydown', event => {
  const typing = event.target.closest('input,select,textarea,[contenteditable]');
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    $('#save-btn').click();
    return;
  }
  if (typing || document.querySelector('dialog[open]') || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key.toLowerCase() === 'n') { event.preventDefault(); edit('entry', null, { type: 'expense' }); }
  if (event.key === '/') { event.preventDefault(); view('entries'); $('#search').focus(); }
});

$$('[data-theme-select]').forEach(select => {
  for (const [id, name] of THEMES) select.append(new Option(name, id));
  select.onchange = () => chooseTheme(select.value);
});
let storedTheme = 'light';
try { storedTheme = localStorage.getItem(THEME_KEY) || 'light'; } catch {}
applyTheme(storedTheme);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (document.documentElement.dataset.themeChoice === 'system') applyTheme('system');
});

$('#forecast-date').value = today().slice(0, 4) + '-12-31';
if ($('#forecast-date').value <= today()) $('#forecast-date').value = addMonths(today(), 3);
$('#forecast-date').min = today();
if (uiPrefs.privacyDefault) setPrivacy(true), document.documentElement.classList.add('privacy'), privacyLabel(true), $('#privacy-toggle').setAttribute('aria-pressed', 'true');
render();
window.addEventListener('popstate', () => { const name = viewFromAddress(); if (name) view(name, false); });
view(viewFromAddress() || 'overview', false);
openWhereLeft();
