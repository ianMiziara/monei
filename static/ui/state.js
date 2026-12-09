const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const KEY = 'pfa-json-recovery-v1';
const PATH = 'pfa-json-path-v1';
const STATE = KEY + '-state';
const THEME_KEY = 'pfa-theme';

let fileEtag = null;
let saveTask = null;
let saveError = '';
let entriesPage = 0;
let selectedCardId = '';
let purchaseViewMode = 'grouped';
let doc = blank();
let path = '';
let revision = 0;
let savedRevision = -1;
let undo = [];
let editing = null;
let saveTimer = null;
let saving = false;
let active = false;
let documentEpoch = 0;
let recoveryAvailable = true;

const THEMES = [
  ['light', 'Jardim', 'Claro e verde'],
  ['dark', 'Floresta', 'Escuro e verde'],
  ['navy', 'Oceano', 'Azul profundo'],
  ['plum', 'Ameixa', 'Escuro e violeta'],
  ['sand', 'Areia', 'Claro e quente'],
  ['rose', 'Rosa', 'Claro e rosado'],
  ['lavender', 'Lavanda', 'Claro e lilás'],
  ['sunset', 'Pôr do sol', 'Claro e terracota'],
  ['graphite', 'Grafite', 'Escuro e neutro'],
  ['midnight', 'Meia-noite', 'Escuro e índigo'],
  ['system', 'Automático', 'Acompanha o sistema']
];

let uiPrefs = { density: 'compact', showChart: true, reduceMotion: false };
try {
  Object.assign(uiPrefs, JSON.parse(localStorage.getItem('monei-ui-preferences') || '{}'));
} catch {}

const titles = {
  overview: 'Visão geral',
  accounts: 'Saldos e contas',
  entries: 'Meus lançamentos',
  debts: 'Outras dívidas',
  cards: 'Cartões e faturas',
  people: 'Pessoas da casa',
  preferences: 'Configurações',
  future: 'Planejar o futuro',
  reports: 'Relatórios'
};

const dateText = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR');
const monthText = s => new Date(s + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
const monthLongText = s => new Date(s + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function button(text, fn, cls = 'text-btn') {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
}

let notificationTimer;
function notify(text, error = false) {
  clearTimeout(notificationTimer);
  $('#message').textContent = text;
  $('#message').className = error ? 'error' : '';
  notificationTimer = setTimeout(() => {
    $('#message').textContent = '';
  }, error ? 8000 : 3500);
}

function empty(container, title, text) {
  container.replaceChildren();
  const box = el('div', undefined, 'empty');
  box.append(el('b', title), el('span', text));
  container.append(box);
}

function cache() {
  try {
    localStorage.setItem(STATE, JSON.stringify({ document: doc, path, etag: fileEtag }));
    recoveryAvailable = true;
    return true;
  } catch {
    recoveryAvailable = false;
    notify('A recuperação no navegador não pôde ser atualizada. Salve seu JSON agora.', true);
    return false;
  }
}

function dirty() {
  return revision !== savedRevision;
}

function fileNameOnly(fullPath) {
  return fullPath ? fullPath.split(/[\\/]/).pop() : '';
}

function fileStatus() {
  const conflictBtn = $('#conflict-copy');
  if (conflictBtn) conflictBtn.hidden = !saveError;
  const status = $('#file-status');
  const pill = $('#save-state-pill');
  const shortName = fileNameOnly(path);

  if (saveError) {
    status.textContent = 'Gravação pendente: ' + saveError;
    if (pill) { pill.textContent = '⚠ Erro ao salvar'; pill.className = 'status-pill warn'; }
  } else if (!recoveryAvailable && !path) {
    status.textContent = 'Recuperação indisponível · salve uma cópia agora';
    if (pill) { pill.textContent = '⚠ Sem backup local'; pill.className = 'status-pill warn'; }
  } else if (saving) {
    status.textContent = 'Salvando no arquivo…';
    if (pill) { pill.textContent = 'Salvando…'; pill.className = 'status-pill'; }
  } else if (path) {
    status.textContent = `${dirty() ? 'Alterações pendentes' : 'Salvo automaticamente'} · ${path}`;
    if (pill) {
      pill.textContent = dirty() ? '● Pendente · ' + shortName : '✓ Salvo · ' + shortName;
      pill.className = 'status-pill' + (dirty() ? '' : ' ok');
    }
  } else {
    status.textContent = dirty()
      ? 'Salvo apenas neste navegador · clique em "Arquivo / Pasta" para escolher onde guardar no PC'
      : 'Cópia exportada · recuperação ativa neste navegador';
    if (pill) {
      pill.textContent = dirty() ? 'Só no navegador' : 'Cópia salva';
      pill.className = 'status-pill';
    }
  }
  $('#save-btn').textContent = path ? '✓ Salvar agora' : '↓ Salvar cópia';
  $('#undo-btn').disabled = !undo.length;
}

function change(fn) {
  const before = JSON.stringify(doc);
  try {
    fn();
    validate(doc);
  } catch (e) {
    doc = JSON.parse(before);
    throw e;
  }
  undo.push(before);
  if (undo.length > 30) undo.shift();
  revision++;
  doc.updated_at = new Date().toISOString();
  cache();
  render();
  fileStatus();
  if (path) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveDisk().catch(() => {}), 600);
  }
}

async function saveDisk() {
  if (saveTask) {
    await saveTask;
    if (path && dirty()) return saveDisk();
    return;
  }
  if (!path) {
    download();
    return;
  }
  const target = path;
  const epoch = documentEpoch;
  const rev = revision;
  const snap = JSON.parse(JSON.stringify(doc));
  saving = true;
  fileStatus();
  saveTask = (async () => {
    const response = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: target, document: snap, expected_etag: fileEtag }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.detail || 'Não foi possível salvar.');
    if (target === path && epoch === documentEpoch) {
      savedRevision = rev;
      fileEtag = result.etag;
      saveError = '';
      cache();
    }
    notify('JSON salvo no seu computador.');
  })();
  try {
    await saveTask;
  } catch (e) {
    saveError = e.message;
    notify('Falha ao salvar: ' + e.message, true);
    throw e;
  } finally {
    saveTask = null;
    saving = false;
    fileStatus();
  }
  if (epoch === documentEpoch && path && dirty()) return saveDisk();
}

async function openDiskFile(targetPath) {
  const response = await fetch('/api/open-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: targetPath }),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.detail || 'Não foi possível abrir o arquivo.');
  if (active && dirty() && !await askConfirm('Substituir o documento atual pelo arquivo selecionado?')) return false;
  start(result.document, result.path, result.etag);
  savedRevision = revision;
  fileStatus();
  notify('Arquivo aberto e vinculado para salvamento automático: ' + fileNameOnly(result.path));
  return true;
}

function askConfirm(message, { title = 'Confirmar alteração', cancel = 'Cancelar', confirm = 'Confirmar' } = {}) {
  return new Promise(resolve => {
    const dialog = $('#confirmation');
    $('#confirmation-title').textContent = title;
    $('#confirmation-text').textContent = message;
    dialog.querySelector('[value=cancel]').textContent = cancel;
    dialog.querySelector('[value=confirm]').textContent = confirm;
    dialog.returnValue = 'cancel';
    dialog.onclose = () => resolve(dialog.returnValue === 'confirm');
    dialog.showModal();
  });
}

const formBaselines = new WeakMap();
let discardPending = false;

function formSnapshot(dialog) {
  return JSON.stringify([...dialog.querySelectorAll('input,select,textarea')].map(e => [
    e.name || e.id,
    e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value
  ]));
}

function rememberForm(dialog) {
  formBaselines.set(dialog, formSnapshot(dialog));
}

function formChanged(dialog) {
  return dialog.open && formBaselines.has(dialog) && formSnapshot(dialog) !== formBaselines.get(dialog);
}

async function closeForm(dialog, after) {
  if (discardPending) return;
  const focus = document.activeElement;
  discardPending = true;
  try {
    if (formChanged(dialog) && !await askConfirm('Você tem alterações que ainda não foram salvas. Deseja descartá-las?', {
      title: 'Descartar alterações?',
      cancel: 'Continuar preenchendo',
      confirm: 'Descartar alterações'
    })) {
      if (focus?.isConnected) focus.focus();
      return;
    }
    dialog.close();
    if (after) after();
  } finally {
    discardPending = false;
  }
}

function downloadFile(content, name, type) {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function download() {
  downloadFile(JSON.stringify(doc, null, 2), `monei-financas-${today()}.json`, 'application/json');
  if (!path) savedRevision = revision;
  fileStatus();
  notify('Download solicitado. Confira o JSON na pasta de downloads.');
}

function view(name) {
  $$('.view').forEach(e => e.hidden = e.id !== name);
  $$('nav [data-view]').forEach(e => {
    e.classList.toggle('selected', e.dataset.view === name);
    e.setAttribute('aria-current', e.dataset.view === name ? 'page' : 'false');
  });
  $('#page-title').textContent = titles[name];
  $('#page-title').focus({ preventScroll: true });
}

function start(data, newPath = '', etag = null) {
  fileEtag = etag;
  saveError = '';
  const checked = validate(data);
  clearTimeout(saveTimer);
  documentEpoch++;
  doc = checked;
  path = newPath;
  revision = 0;
  savedRevision = -1;
  undo = [];
  active = true;
  if (!doc.cards.some(c => c.id === selectedCardId)) {
    selectedCardId = doc.cards[0]?.id || '';
  }
  cache();
  try { localStorage.setItem(PATH, path); } catch {}
  $('#welcome').close();
  render();
  fileStatus();
}

function accountName(id) {
  const a = doc.accounts.find(a => a.id === id);
  const c = doc.cards.find(c => c.id === id);
  return a ? a.name + ' · ' + a.owner : c ? cardLabel(doc, c) : 'Escolha uma conta ao pagar';
}

function applyMonthStep(input, delta) {
  const current = input.value || today().slice(0, 7);
  input.value = shiftMonth(current, delta);
  input.dispatchEvent(new Event('change'));
}

function markSensitive() {
  for (const e of document.querySelectorAll('main strong,main b,main td,main p,main small,main span,main .amount')) {
    e.toggleAttribute('data-sensitive', e.childElementCount === 0 && e.textContent.includes('R$'));
  }
}

function applyTheme(theme) {
  const allowed = THEMES.some(t => t[0] === theme);
  if (!allowed) theme = 'light';
  const resolved = theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.mode = ['dark', 'navy', 'plum', 'graphite', 'midnight'].includes(resolved) ? 'dark' : 'light';
  document.documentElement.style.colorScheme = document.documentElement.dataset.mode;
  document.documentElement.dataset.themeChoice = theme;
  $$('[data-theme-select]').forEach(select => select.value = theme);
  $$('button[data-theme-choice]').forEach(b => b.classList.toggle('selected', b.dataset.themeChoice === theme));
}

function chooseTheme(theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    notify('Preferência válida nesta sessão.');
  }
}

function applyPreferences() {
  document.documentElement.dataset.density = uiPrefs.density === 'comfortable' ? 'comfortable' : 'compact';
  document.documentElement.dataset.motion = uiPrefs.reduceMotion ? 'reduced' : 'normal';
  $('#show-chart').checked = uiPrefs.showChart;
  $('#reduce-motion').checked = uiPrefs.reduceMotion;
  $$('button[data-density]').forEach(b => b.classList.toggle('selected', b.dataset.density === document.documentElement.dataset.density));
}

function savePreferences() {
  applyPreferences();
  try {
    localStorage.setItem('monei-ui-preferences', JSON.stringify(uiPrefs));
  } catch {}
  render();
}
