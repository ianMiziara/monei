for (const id of ['editor', 'settings']) {
  $('#' + id).addEventListener('cancel', event => {
    event.preventDefault();
    closeForm(event.currentTarget);
  });
}

$('#editor-form').onsubmit = e => {
  e.preventDefault();
  const p = Object.fromEntries(new FormData(e.currentTarget));
  try {
    const again = e.submitter?.dataset.another === 'true';
    const previousKind = editing.kind;
    change(() => {
      const { kind, id, original, defaults } = editing;
      const collection = { account: 'accounts', entry: 'entries', debt: 'debts', rule: 'rules', settle: 'entries', card: 'cards', person: 'people', budget: 'budgets' }[kind];
      let row = { ...original, id: id || crypto.randomUUID() };
      if (kind === 'budget') Object.assign(row, { month: p.month, category: p.category, limit_cents: cents(p.limit) });
      if (kind === 'person') Object.assign(row, { name: p.name.trim(), color: p.color });
      if (kind === 'account') Object.assign(row, { name: p.name.trim(), person_id: p.person_id, owner: personName(doc, p.person_id), kind: p.kind, balance_cents: cents(p.balance), balance_date: p.balance_date });
      if (kind === 'card') Object.assign(row, { name: p.name.trim(), person_id: p.person_id, owner: personName(doc, p.person_id), last_four: p.last_four.trim(), opening_debt_cents: cents(p.opening_debt), opening_month: p.opening_month, closing_day: Number(p.closing_day), due_day: Number(p.due_day), payment_account_id: p.payment_account_id || null });
      if (kind === 'purchase') {
        const group = id || crypto.randomUUID();
        const parts = purchaseParts({
          group_id: group,
          description: p.description.trim(),
          person_id: p.person_id,
          card_id: p.card_id,
          category: p.category,
          date: p.date,
          amount_cents: cents(p.amount),
          installments: Number(p.installments),
          first_month: p.first_month
        });
        doc.purchases = doc.purchases.filter(x => x.group_id !== group).concat(parts);
        selectedCardId = p.card_id;
        return;
      }
      if (kind === 'debt') {
        const principal = cents(p.principal);
        const paid = doc.entries.filter(e => e.debt_id === id && e.status === 'paid').reduce((s, e) => s + e.amount_cents, 0);
        if (principal < paid) throw Error('O valor não pode ser menor que os pagamentos já registrados.');
        Object.assign(row, { name: p.name.trim(), principal_cents: principal, monthly_cents: cents(p.monthly), due_date: p.due_date });
      }
      if (kind === 'rule') Object.assign(row, { name: p.name.trim(), person_id: p.person_id, type: p.type, amount_cents: cents(p.amount), category: p.category, account_id: p.account_id, start_date: p.start_date, end_date: p.end_date || null });
      if (kind === 'entry' || kind === 'settle') {
        const type = defaults.source === 'invoice' || original?.type === 'card_payment' ? 'card_payment' : kind === 'settle' ? defaults.type : p.type;
        Object.assign(row, {
          description: p.description.trim(),
          person_id: p.person_id,
          amount_cents: cents(p.amount),
          type,
          category: type === 'transfer' ? '' : type === 'card_payment' ? 'Fatura de cartão' : p.category,
          account_id: p.account_id,
          destination_id: type === 'transfer' ? p.destination_id : null,
          date: p.date,
          status: kind === 'settle' || type === 'card_payment' ? 'paid' : p.status
        });
        if (kind === 'settle') {
          if (defaults.source === 'entry') row = { ...doc.entries.find(x => x.id === defaults.source_id), ...row, id: defaults.source_id };
          if (defaults.source === 'rule') {
            if (doc.entries.some(e => e.rule_id === defaults.source_id && e.scheduled_date === defaults.scheduled_date)) throw Error('Esta ocorrência já foi registrada.');
            row.rule_id = defaults.source_id;
            row.scheduled_date = defaults.scheduled_date;
          }
          if (defaults.source === 'debt') row.debt_id = defaults.source_id;
          if (defaults.source === 'invoice') {
            row.card_id = defaults.card_id || defaults.source_id;
            row.invoice_month = defaults.invoice_month;
          }
        }
        if (row.debt_id && (row.type !== 'expense' || row.status !== 'paid')) throw Error('Pagamento de dívida deve ser uma despesa realizada.');
      }
      const index = doc[collection].findIndex(x => x.id === row.id);
      if (index >= 0) doc[collection][index] = row;
      else doc[collection].push(row);
    });
    $('#editor').close();
    notify('Registrado.');
    if (again && (previousKind === 'entry' || previousKind === 'purchase')) {
      edit(previousKind, null, previousKind === 'purchase' ? { card_id: p.card_id, category: p.category } : { type: p.type, status: p.status, category: p.category, account_id: p.account_id });
    }
  } catch (error) {
    $('#form-error').textContent = error.message;
  }
};

$('#editor-close').onclick = $('#editor-cancel').onclick = () => closeForm($('#editor'));
$$('[data-view]').forEach(b => b.onclick = () => view(b.dataset.view));
$$('[data-new]').forEach(b => b.onclick = () => b.dataset.new === 'entry-planned' ? edit('entry', null, { status: 'planned' }) : edit(b.dataset.new));

$('#save-btn').onclick = () => path ? saveDisk().catch(() => {}) : download();
$('#download-btn').onclick = download;
$('#settings-btn').onclick = () => {
  $('#save-path').value = path;
  $('#settings-error').textContent = '';
  rememberForm($('#settings'));
  $('#settings').showModal();
  loadStorageModal();
};
$('#settings-close').onclick = () => closeForm($('#settings'));
$('#enable-save').onclick = () => activateSavePath($('#save-path').value.trim());
$('#disable-save').onclick = () => {
  path = '';
  fileEtag = null;
  saveError = '';
  clearTimeout(saveTimer);
  cache();
  $('#settings').close();
  fileStatus();
  notify('Salvamento automático desativado.');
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
      if (!dirty()) notify('Tudo salvo no arquivo. Agora você pode fechar esta aba com segurança.');
    } catch {}
  } else {
    download();
    notify('Confira o download do JSON antes de fechar. Ao voltar, importe esse arquivo.');
  }
};

const importClick = () => $('#file-input').click();
$('#import-btn').onclick = $('#welcome-import').onclick = importClick;
$('#file-input').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 25000000) throw Error('Arquivo maior que 25 MB.');
    const loaded = validate(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
    if (active && dirty() && !await askConfirm('Substituir o documento atual pelo JSON importado? Salve o atual antes se quiser preservá-lo.')) return;
    start(loaded);
    savedRevision = revision;
    fileStatus();
    notify('JSON importado: ' + file.name + '. Use "Arquivo / Pasta" para ativar gravação automática.');
  } catch (error) {
    notify('Não foi possível importar: ' + error.message, true);
    if ($('#welcome').open) alert(error.message);
  } finally {
    e.target.value = '';
  }
};

async function newDocument() {
  if (active && !await askConfirm('Começar um arquivo vazio? Exporte o atual primeiro para preservá-lo.')) return;
  start(blank());
  view('accounts');
  notify('Comece adicionando o saldo das suas contas.');
}
$('#welcome-new').onclick = $('#new-btn').onclick = newDocument;

// Recovery & welcome quick files
let recovery = null, recoveredPath = '', recoveredEtag = null;
try {
  const state = JSON.parse(localStorage.getItem(STATE));
  if (state) {
    recovery = validate(state.document);
    recoveredPath = state.path || '';
    recoveredEtag = state.etag || null;
  } else {
    recovery = validate(JSON.parse(localStorage.getItem(KEY)));
  }
} catch {}

if (recovery) {
  $('#recover-btn').hidden = false;
  $('#recover-btn').onclick = () => {
    start(recovery, recoveredPath, recoveredEtag);
    notify('Recuperação carregada. Confira os dados e salve seu JSON.');
  };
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

// Month defaults & filter listeners
for (const id of ['overview-month', 'entries-month', 'report-month', 'card-month']) {
  $('#' + id).value = today().slice(0, 7);
}
for (const selector of ['#overview-month', '#report-month', '#horizon', '#card-month', '#forecast-date', '#report-person']) {
  $(selector).onchange = () => { render(); };
}
for (const selector of ['#entries-month', '#category-filter', '#entries-account-filter', '#entries-type-filter', '#status-filter', '#person-filter']) {
  $(selector).onchange = () => { entriesPage = 0; renderEntries(); };
}
let searchTimer;
$('#search').oninput = () => {
  clearTimeout(searchTimer);
  entriesPage = 0;
  searchTimer = setTimeout(renderEntries, 140);
};
if ($('#report-search')) {
  $('#report-search').oninput = () => renderReport();
}
for (const sel of ['#purchases-card-filter', '#purchases-month-filter', '#purchases-view-mode']) {
  $(sel).onchange = () => renderCardPurchasesTable();
}
$('#purchases-search').oninput = () => renderCardPurchasesTable();

// Entries quick period pills & clear filters
$$('[data-entries-period]').forEach(btn => {
  btn.onclick = () => {
    const mode = btn.dataset.entriesPeriod;
    $('#entries-month').value = mode === 'all' ? '' : mode === 'prev' ? shiftMonth(today().slice(0, 7), -1) : today().slice(0, 7);
    entriesPage = 0;
    renderEntries();
  };
});
$('#entries-clear-filters').onclick = () => {
  $('#entries-month').value = '';
  $('#category-filter').value = '';
  $('#entries-account-filter').value = '';
  $('#entries-type-filter').value = '';
  $('#status-filter').value = '';
  $('#person-filter').value = '';
  $('#search').value = '';
  entriesPage = 0;
  renderEntries();
};

// Month stepper arrows (◀ ▶)
$$('[data-month-step]').forEach(btn => {
  btn.onclick = () => applyMonthStep($('#' + btn.dataset.monthTarget), Number(btn.dataset.monthStep));
});
$('#card-current-month').onclick = () => {
  $('#card-month').value = today().slice(0, 7);
  renderCards();
};

// Budgets
$('#budget-month').onchange = renderBudgets;
$('#copy-budgets-btn').onclick = copyPreviousBudgets;

// Reports & CSV
$('#print-btn').onclick = () => { view('reports'); window.print(); };
$('#csv-btn').onclick = () => {
  const r = report(doc, $('#report-month').value, $('#report-person').value);
  const cell = s => '"' + (/^[\s]*[=+@-]/.test(String(s)) ? "'" : '') + String(s).replaceAll('"', '""') + '"';
  const rows = [['Data', 'Descrição', 'Pessoa', 'Categoria', 'Tipo', 'Valor em centavos'], ...r.entries.map(e => [e.date, e.description, personName(doc, e.person_id), e.category || '', e.type, e.amount_cents])];
  downloadFile('\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n'), 'relatorio-' + $('#report-month').value + '.csv', 'text/csv;charset=utf-8');
};

// Lifecycle
window.addEventListener('beforeunload', e => {
  if ((active && dirty()) || formChanged($('#editor')) || formChanged($('#settings'))) {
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

// Quick actions & presets
$$('[data-quick]').forEach(b => b.onclick = () => {
  const action = b.dataset.quick;
  if (action === 'purchase') edit('purchase');
  else if (action === 'future') { view('future'); edit('entry', null, { type: 'expense', status: 'planned', category: 'Viagem' }); }
  else edit('entry', null, { type: action, category: action === 'income' ? 'Salário' : 'Outros' });
});
$$('[data-preset]').forEach(b => b.onclick = () => {
  const name = b.dataset.preset;
  edit('account', null, { name, kind: name === 'Dinheiro vivo' ? 'cash' : name === 'Vale-refeição' ? 'benefit' : 'bank' });
});

// Preferences & Theme
$$('button[data-density]').forEach(b => b.onclick = () => { uiPrefs.density = b.dataset.density; savePreferences(); });
$('#show-chart').onchange = e => { uiPrefs.showChart = e.target.checked; savePreferences(); };
$('#reduce-motion').onchange = e => { uiPrefs.reduceMotion = e.target.checked; savePreferences(); };
$('#preferences-save-location').onclick = () => $('#settings-btn').click();
$('#preferences-export').onclick = () => $('#save-btn').click();
$('#preferences-import').onclick = () => $('#import-btn').click();
$('#shortcuts-btn').onclick = () => $('#shortcuts').showModal();
$('#shortcuts-close').onclick = () => $('#shortcuts').close();
$('#privacy-toggle').onclick = () => {
  const hidden = document.documentElement.classList.toggle('privacy');
  $('#privacy-toggle').textContent = hidden ? 'Mostrar valores' : 'Ocultar valores';
  $('#privacy-toggle').setAttribute('aria-pressed', String(hidden));
};
$('#conflict-copy').onclick = download;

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

$('#forecast-date').value = today().slice(0, 4) + '-12-30';
if ($('#forecast-date').value < today()) $('#forecast-date').value = addMonths(today(), 3);
$('#forecast-date').min = today();
render();
$('#welcome').showModal();
