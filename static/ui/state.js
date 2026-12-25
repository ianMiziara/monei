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
let lastSavedAt = null;
let lastBackupDir = '';
let lastDownloadAt = null;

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
  ['system', 'Automático', 'Segue o sistema']
];

let uiPrefs = { density: 'compact', showChart: true, reduceMotion: false, privacyDefault: false };
try {
  Object.assign(uiPrefs, JSON.parse(localStorage.getItem('monei-ui-preferences') || '{}'));
} catch {}

const titles = {
  overview: 'Início',
  accounts: 'Contas',
  entries: 'Lançamentos',
  debts: 'Dívidas',
  cards: 'Cartões',
  people: 'Pessoas',
  categories: 'Categorias',
  preferences: 'Configurações',
  future: 'Planejar',
  reports: 'Relatórios'
};

// Endereço de cada tela: F5, voltar e avançar do navegador mantêm a pessoa onde ela estava.
const SLUGS = {
  overview: 'inicio', entries: 'lancamentos', cards: 'cartoes', accounts: 'contas', future: 'planejar',
  debts: 'dividas', reports: 'relatorios', people: 'pessoas', categories: 'categorias', preferences: 'configuracoes'
};
const viewFromAddress = () => Object.keys(SLUGS).find(name => '#/' + SLUGS[name] === location.hash);

const dateText = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR');
const shortDate = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const monthText = s => new Date(s + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') + '/' + s.slice(2, 4);
const monthLongText = s => new Date(s + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const dayMonth = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '').replace(' de ', ' ');
const dayMonthLong = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
const timeText = iso => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? 'às ' + time : 'em ' + d.toLocaleDateString('pt-BR') + ' às ' + time;
};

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

// Menu "…" de uma linha. items: [texto, ação, classe]; itens vazios são ignorados.
// Um só menu para a tela inteira, aberto na camada de cima: nenhuma tabela ou painel consegue cortá-lo.
let menuTrigger = null;
let menuScroll = 0;
function moreMenu(name, items) {
  const trigger = button('•••', () => {
    const menu = $('#row-menu');
    if (menu.matches(':popover-open')) {
      menu.hidePopover();
      return;
    }
    menu.replaceChildren(...items.filter(Boolean).map(([text, fn, cls = '']) => button(text, () => { menu.hidePopover(); fn(); }, cls)));
    menu.showPopover();
    menuTrigger = trigger;
    menuScroll = scrollY;
    trigger.setAttribute('aria-expanded', 'true');
    const at = trigger.getBoundingClientRect(), box = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, at.right - box.width) + 'px';
    menu.style.top = (at.bottom + box.height + 12 > innerHeight ? Math.max(8, at.top - box.height - 4) : at.bottom + 4) + 'px';
    [...menu.children].find(b => b.getClientRects().length)?.focus();
  }, 'more-btn');
  trigger.setAttribute('aria-label', 'Mais ações: ' + name);
  trigger.setAttribute('aria-haspopup', 'true');
  return trigger;
}
$('#row-menu').addEventListener('toggle', e => { if (e.newState === 'closed') menuTrigger?.setAttribute('aria-expanded', 'false'); });
window.addEventListener('scroll', () => { if ($('#row-menu').matches(':popover-open') && Math.abs(scrollY - menuScroll) > 40) $('#row-menu').hidePopover(); }, { passive: true });

function cell(text, cls = '') {
  return el('td', text, cls);
}

let notificationTimer;
function notify(text, error = false) {
  clearTimeout(notificationTimer);
  $('#message').textContent = text;
  $('#message').className = error ? 'error' : '';
  notificationTimer = setTimeout(() => {
    $('#message').textContent = '';
  }, error ? 8000 : 4000);
}

function empty(container, title, text) {
  container.replaceChildren();
  const box = el('div', undefined, 'empty');
  box.append(el('b', title), el('span', text));
  container.append(box);
}

function cache() {
  try {
    localStorage.setItem(STATE, JSON.stringify({ document: doc, path, etag: fileEtag, saved_at: lastSavedAt }));
    recoveryAvailable = true;
    return true;
  } catch {
    recoveryAvailable = false;
    return false;
  }
}

function dirty() {
  return revision !== savedRevision;
}

function fileNameOnly(fullPath) {
  return fullPath ? fullPath.split(/[\\/]/).pop() : '';
}

function folderOnly(fullPath) {
  return fullPath ? fullPath.replace(/[\\/][^\\/]*$/, '') : '';
}

// O estado do arquivo fica sempre à vista no menu lateral (no celular, no topo).
// A faixa grande só aparece quando a pessoa precisa agir: sem arquivo escolhido ou falha ao salvar.
function fileStatus() {
  const banner = $('#data-banner');
  const name = fileNameOnly(path);
  const state = saveError ? 'error' : !path ? 'warn' : saving || dirty() ? 'busy' : 'ok';
  const when = lastSavedAt ? ' ' + timeText(lastSavedAt) : '';
  const [title, detail, short] = {
    error: ['Falha ao salvar', name, 'Não salvou'],
    warn: ['Só neste navegador', 'Escolha um arquivo para guardar', 'Sem arquivo'],
    busy: ['Salvando…', name, 'Salvando…'],
    ok: ['Salvo' + when, name, 'Salvo' + (when.startsWith(' às') ? when : '')]
  }[state];
  for (const box of $$('[data-save-state]')) {
    box.className = 'save-state ' + state;
    box.title = path;
    box.replaceChildren(el('b', title), document.createTextNode(detail));
  }
  $('[data-save-short]').textContent = short;
  document.documentElement.dataset.saved = state;

  banner.className = 'data-banner ' + state;
  banner.replaceChildren();
  if (state === 'error' || state === 'warn') {
    const text = el('div');
    const actions = el('div', undefined, 'banner-actions');
    if (saveError) {
      text.append(el('b', `Não foi possível salvar no arquivo ${name}.`), el('small', saveError + ' Por enquanto suas alterações estão só neste navegador.'));
      actions.append(button('Tentar de novo', () => saveDisk().catch(() => {}), 'primary'), button('Baixar uma cópia', download, 'quiet'));
    } else {
      text.append(
        el('b', 'Seus dados estão só neste navegador. Se limpar o navegador, perde tudo.'),
        el('small', (lastDownloadAt ? `Última cópia baixada ${timeText(lastDownloadAt)} (não atualiza sozinha). ` : '') +
          (recoveryAvailable ? 'Salve num arquivo do seu PC para guardar de verdade.' : 'O navegador também não conseguiu guardar. Salve num arquivo agora.'))
      );
      actions.append(button('Salvar em arquivo', openStorage, 'primary'));
    }
    banner.append(text, actions);
  }
  $('#save-btn').textContent = path ? 'Salvar agora' : 'Salvar em arquivo';
  $('#undo-btn').disabled = !undo.length;
  $('#preferences-file-note').textContent = path ? `Salvando em ${path}. A cada salvamento, uma cópia datada fica em ${lastBackupDir ? fileNameOnly(lastBackupDir) : 'MONEI-backups'}, na mesma pasta.` : 'Ainda não há arquivo escolhido: os dados estão só neste navegador.';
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
    openStorage();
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
      lastSavedAt = new Date().toISOString();
      lastBackupDir = result.backup_dir || '';
      cache();
    }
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
  if (active && dirty() && !await askConfirm('Substituir o que está aberto agora pelo arquivo selecionado?')) return false;
  const oldFormat = result.document.version === 1;
  start(result.document, result.path, result.etag);
  lastSavedAt = new Date().toISOString();
  if (oldFormat) {
    // Grava no formato novo; o servidor guarda antes uma cópia do arquivo no formato antigo.
    revision++;
    saveDisk().then(() => notify('Arquivo atualizado para o formato novo. O original ficou guardado como ' + fileNameOnly(result.path).replace(/\.json$/i, '') + '.formato-antigo-v1.json.')).catch(() => {});
  } else {
    savedRevision = revision;
    notify('Arquivo aberto: ' + fileNameOnly(result.path) + '. Cada alteração é salva nele automaticamente.');
  }
  fileStatus();
  return true;
}

function dialogButtons(container, options) {
  container.replaceChildren();
  for (const option of options) {
    const b = el('button', option.label, option.cls || 'quiet');
    b.value = option.value;
    container.append(b);
  }
}

// Confirmação. Com danger:true, o botão de confirmar fica vermelho (excluir, substituir…).
function askConfirm(message, { title = 'Confirmar', cancel = 'Cancelar', confirm = 'Confirmar', danger = false } = {}) {
  return askChoice(title, message, [
    { value: 'cancel', label: cancel, cls: 'quiet' },
    { value: 'confirm', label: confirm, cls: danger ? 'danger' : 'primary' }
  ]).then(v => v === 'confirm');
}

function askChoice(title, message, options) {
  return new Promise(resolve => {
    const dialog = $('#confirmation');
    $('#confirmation-title').textContent = title;
    $('#confirmation-text').textContent = message;
    dialogButtons($('#confirmation-actions'), options);
    dialog.returnValue = 'cancel';
    dialog.onclose = () => resolve(dialog.returnValue && dialog.returnValue !== 'cancel' ? dialog.returnValue : null);
    dialog.showModal();
    $('#confirmation-actions button')?.focus();
  });
}

// "Alterações não salvas" só aparece quando a pessoa realmente digitou ou escolheu algo.
function rememberForm(dialog) {
  dialog.dataset.touched = '';
}
for (const type of ['input', 'change']) {
  document.addEventListener(type, event => {
    const dialog = event.target.closest?.('dialog');
    if (dialog && event.isTrusted && event.target.matches('input,select,textarea')) dialog.dataset.touched = '1';
  }, true);
}
function formChanged(dialog) {
  return Boolean(dialog?.open && dialog.dataset.touched === '1');
}

let discardPending = false;
async function closeForm(dialog, after) {
  if (discardPending) return;
  const focus = document.activeElement;
  discardPending = true;
  try {
    if (formChanged(dialog) && !await askConfirm('Você digitou informações que ainda não foram salvas. Deseja descartá-las?', {
      title: 'Descartar o que foi digitado?',
      cancel: 'Continuar preenchendo',
      confirm: 'Descartar',
      danger: true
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
  lastDownloadAt = new Date().toISOString();
  fileStatus();
  notify('Cópia baixada. Ela não se atualiza sozinha: para salvar sempre, escolha um arquivo no PC.');
}

function view(name, remember = true) {
  const changed = $('#' + name).hidden;
  $$('.view').forEach(e => e.hidden = e.id !== name);
  document.body.dataset.view = name;
  $('#more-tab').classList.toggle('selected', !['overview', 'entries', 'cards'].includes(name));
  $$('nav [data-view]').forEach(e => {
    e.classList.toggle('selected', e.dataset.view === name);
    e.setAttribute('aria-current', e.dataset.view === name ? 'page' : 'false');
  });
  $('#page-title').textContent = name === 'overview' ? 'Dinheiro livre hoje, ' + dayMonthLong(today()) : titles[name];
  $('#page-title').focus({ preventScroll: true });
  if (changed) window.scrollTo(0, 0);
  if (remember && viewFromAddress() !== name) history.pushState(null, '', '#/' + SLUGS[name]);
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
  lastSavedAt = null;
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
  return a ? a.name + (doc.people.length > 1 ? ' (' + a.owner + ')' : '') : c ? c.name : 'Escolha uma conta ao pagar';
}

function applyMonthStep(input, delta) {
  const current = input.value || today().slice(0, 7);
  input.value = shiftMonth(current, delta);
  input.dispatchEvent(new Event('change'));
}

function privacyLabel(hidden) {
  $('#privacy-toggle').firstChild.textContent = hidden ? 'Mostrar' : 'Ocultar';
}

function setPrivacyMode(hidden) {
  setPrivacy(hidden);
  document.documentElement.classList.toggle('privacy', hidden);
  privacyLabel(hidden);
  $('#privacy-toggle').setAttribute('aria-pressed', String(hidden));
  render();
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
  $('#privacy-default').checked = uiPrefs.privacyDefault;
  $$('button[data-density]').forEach(b => b.classList.toggle('selected', b.dataset.density === document.documentElement.dataset.density));
}

function savePreferences() {
  applyPreferences();
  try {
    localStorage.setItem('monei-ui-preferences', JSON.stringify(uiPrefs));
  } catch {}
  render();
}

// Ícone colorido da categoria, igual em todas as telas.
function categoryBadge(name, type) {
  const info = categoryInfo(doc, name, type);
  const badge = el('span', info?.icon || '•', 'cat-badge');
  badge.style.setProperty('--cat-color', info?.color || '#a0aec0');
  badge.setAttribute('aria-hidden', 'true');
  return badge;
}

function categoryOptions(type, current) {
  const list = categoriesOf(doc, type).map(c => [c.name, `${c.icon || '•'} ${c.name}`]);
  if (current && !list.some(([n]) => n === current)) list.push([current, current]);
  return list;
}

function tagsText(tags) {
  return (tags || []).map(t => '#' + t).join(' ');
}

function parseTags(text) {
  return [...new Set(String(text || '').split(/[,#]/).map(t => t.trim()).filter(Boolean).map(t => t.slice(0, 40)))].slice(0, 20);
}
