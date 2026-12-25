function metric(title, value, note, compareNote = '', signed = false) {
  const box = el('div', undefined, 'metric');
  box.append(
    el('span', title, 'label'),
    el('strong', signed ? signedMoney(value) : money(value), value < 0 && !signed ? 'negative' : ''),
    el('small', note)
  );
  if (compareNote) box.append(el('small', compareNote));
  return box;
}

const COMPACT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
function compactMoney(n) {
  return isPrivate() ? '••••' : (n < 0 ? '−' : '') + COMPACT.format(Math.abs(n) / 100);
}

// Sem o "R$": o eixo já diz que é dinheiro, e o rótulo cabe na barra do celular.
function compactNumber(n) {
  return compactMoney(n).replace(/R\$\s*/, '');
}

function hiddenChart(container) {
  container.replaceChildren(el('p', 'Gráfico escondido junto com os valores.', 'note chart-hidden'));
}

function drawCategories(container, data) {
  if (!data.categories.length) {
    empty(container, 'Nenhum gasto neste mês', 'Lance seus gastos e veja aqui quanto vai para cada categoria.');
    return;
  }
  container.replaceChildren();
  const max = data.categories[0][1];
  for (const [name, value] of data.categories) {
    const row = el('div', undefined, 'category');
    const label = el('span', undefined, 'name');
    label.append(categoryBadge(name, 'expense'), el('span', name));
    const track = el('div', undefined, 'bar-space');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = isPrivate() ? '0%' : Math.max(1, value / max * 100) + '%';
    track.append(fill);
    const amount = el('b', money(value), 'value');
    if (!isPrivate()) amount.append(el('small', Math.round(value / data.expense * 100) + '%'));
    row.append(label, track, amount);
    container.append(row);
  }
}

function niceStep(range) {
  const raw = range / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const m = raw / power;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * power;
}

// Gráfico de barras com eixo: barras proporcionais a partir do zero, negativas para baixo.
function barChart(container, rows, { valueFn = r => r.balance, labelFn = r => monthText(r.month) } = {}) {
  if (isPrivate()) return hiddenChart(container);
  const values = rows.map(valueFn);
  let hi = Math.max(0, ...values), lo = Math.min(0, ...values);
  if (hi === lo) hi = 100;
  const step = niceStep(hi - lo);
  const top = Math.ceil(hi / step) * step, bottom = Math.floor(lo / step) * step, range = top - bottom;
  const pos = v => (top - v) / range * 100;
  const chartBox = el('div', undefined, 'axis-chart' + (rows.length > 6 ? ' many' : ''));
  chartBox.setAttribute('role', 'img');
  chartBox.setAttribute('aria-label', 'Gráfico: ' + rows.map(r => `${labelFn(r)} ${money(valueFn(r))}`).join('; '));
  const axis = el('div', undefined, 'axis-y');
  const plot = el('div', undefined, 'axis-plot');
  for (let v = bottom; v <= top + 1; v += step) {
    const tick = el('span', compactNumber(v), 'axis-tick');
    tick.style.top = pos(v) + '%';
    axis.append(tick);
    const line = el('div', undefined, 'axis-line' + (v === 0 ? ' zero' : ''));
    line.style.top = pos(v) + '%';
    plot.append(line);
  }
  const cols = el('div', undefined, 'axis-cols');
  for (const r of rows) {
    const v = valueFn(r);
    const col = el('div', undefined, 'axis-col');
    const bar = el('div', undefined, 'axis-bar' + (v < 0 ? ' bad' : ''));
    bar.style.top = pos(Math.max(v, 0)) + '%';
    bar.style.height = Math.max(0.6, Math.abs(v) / range * 100) + '%';
    const value = el('span', compactNumber(v), 'axis-value' + (v < 0 ? ' negative' : ''));
    value.style.top = v < 0 ? `calc(${pos(v)}% + 4px)` : `calc(${pos(v)}% - 20px)`;
    col.append(bar, value);
    cols.append(col);
  }
  plot.append(cols);
  const labels = el('div', undefined, 'axis-labels' + (rows.length > 6 ? ' many' : ''));
  for (const r of rows) labels.append(el('span', labelFn(r)));
  chartBox.append(axis, plot);
  container.append(chartBox, labels);
}

function chart(container, rows, table = false) {
  container.replaceChildren();
  barChart(container, rows);
  if (!table) return;
  const t = el('table', undefined, 'stack projection-table');
  const head = el('thead'), headRow = el('tr'), body = el('tbody');
  for (const [text, cls] of [['Mês'], ['Entradas previstas', 'num'], ['Saídas previstas', 'num'], ['Livre no fim do mês', 'num']]) headRow.append(el('th', text, cls));
  head.append(headRow);
  for (const r of rows) {
    const tr = el('tr');
    tr.append(
      cell(monthLongText(r.month), 'c-main'),
      cell(signedMoney(r.income), 'num c-hide amount-pos'),
      cell(signedMoney(-r.expense), 'num c-hide'),
      cell(money(r.balance), 'num c-val strong' + (r.balance < 0 ? ' negative' : '')),
      cell(`entram ${money(r.income)}, saem ${money(r.expense)}`, 'c-wide phone-only')
    );
    body.append(tr);
  }
  t.append(head, body);
  container.append(t);
}

function eventSign(e) {
  return e.type === 'income' ? 1 : e.type === 'transfer' ? 0 : -1;
}

function eventAmount(e) {
  const s = eventSign(e);
  return s === 0 ? money(e.amount_cents) : signedMoney(s * e.amount_cents);
}

// Lista de compromissos: data, o que é, valor e o que fazer. Mostra os primeiros e abre o resto sob demanda.
const openLists = new Set();
function upcoming(container, events, { limit = 8, emptyTitle, emptyText } = {}) {
  if (!events.length) {
    empty(container, emptyTitle, emptyText);
    return;
  }
  container.replaceChildren();
  for (const e of openLists.has(container.id) ? events : events.slice(0, limit)) {
    const when = e.original_date || e.date;
    const late = when < today();
    const kind = e.source === 'invoice' ? 'fatura de ' + monthText(e.month) : e.source === 'debt' ? 'parcela' + (e.debt_month ? ' de ' + monthText(e.debt_month) : ' de dívida') : e.source === 'rule' || e.rule_id ? 'todo mês' : e.type === 'transfer' ? 'transferência' : (e.category || 'só esta vez');
    const name = eventLabel(e);
    const row = el('div', undefined, 'agenda-row');
    const detail = el('div', undefined, 'detail');
    detail.append(el('b', name), el('small', late ? `atrasado desde ${dayMonth(when)}, ${kind}` : kind, late ? 'late' : ''));
    const waiting = e.source !== 'entry' || e.status === 'planned';
    const verb = e.type === 'income' ? 'Recebi' : e.type === 'transfer' ? 'Transferi' : 'Paguei';
    row.append(
      el('span', late ? 'hoje' : dayMonth(e.date), 'when'),
      detail,
      el('strong', eventAmount(e), eventSign(e) > 0 ? 'amount-pos' : eventSign(e) < 0 ? '' : 'amount-neutral'),
      waiting ? button(verb, () => settle(e), 'quiet small') : el('span', undefined, 'small'),
      moreMenu(name, [
        waiting && [verb, () => settle(e), 'only-narrow'],
        e.source === 'invoice' && ['Ver fatura', () => openInvoice(e.card_id, e.invoice_month)],
        e.source === 'debt' && ['Ver dívida', () => view('debts')],
        e.source === 'rule' && ['Editar', () => editOccurrence(e)],
        e.source === 'rule' && ['Excluir', () => removeOccurrence(e), 'danger-text'],
        e.source === 'entry' && ['Editar', () => e.rule_id ? editOccurrence(e) : edit('entry', e.id)],
        e.source === 'entry' && ['Excluir', () => e.rule_id ? removeOccurrence(e) : remove('entries', e.id), 'danger-text']
      ])
    );
    container.append(row);
  }
  if (events.length > limit) {
    const open = openLists.has(container.id);
    container.append(button(open ? 'Mostrar menos' : `Mostrar mais ${events.length - limit}`, () => {
      openLists[open ? 'delete' : 'add'](container.id);
      upcoming(container, events, { limit });
    }, 'text-btn show-all'));
  }
}

// O valor de hoje e a resposta que importa: dá para chegar até o fim dos próximos 30 dias?
// O saldo final pode ser bom e ainda assim faltar no meio do caminho, por isso o dia mais apertado aparece.
function renderOutlook() {
  const end = addDays(today(), 30);
  const outlook = dayProjection(doc, end);
  const { low } = outlook;
  const text = el('p', undefined, 'outlook-text' + (low.balance < 0 ? ' short' : ''));
  const when = low.date === today() ? 'hoje' : dayMonthLong(low.date);
  const lowText = el('b', `${when}, com `);
  lowText.append(el('span', money(low.balance), 'value'));
  if (!doc.accounts.length) text.append('Cadastre sua primeira conta para ver a linha do mês.');
  else if (low.balance < 0) text.append('Vai faltar dinheiro. O pior dia é ', lowText, '. Adie um pagamento ou garanta uma entrada antes disso.');
  else if (!outlook.events.length) text.append(`Nada previsto até ${dayMonthLong(end)}. Cadastre as contas do mês para ver se o dinheiro chega.`);
  else text.append(`Dá para pagar tudo até ${dayMonthLong(end)}. O dia mais apertado é `, lowText, '.');
  const root = $('#cash-outlook');
  root.replaceChildren(el('div', money(outlook.opening), 'outlook-amount' + (outlook.opening < 0 ? ' negative' : '')), text);
  const reserved = goalsReserved(doc);
  if (reserved) root.append(el('p', reserved > outlook.opening
    ? `Você separou ${money(reserved)} para metas, mais do que tem livre hoje.`
    : `${money(reserved)} desse dinheiro estão guardados em metas.` + (reserved > low.balance ? ' No dia mais apertado sobra menos que isso.' : ''), 'outlook-extra'));
  renderDayLine(outlook, today(), end);
  $('#agenda-totals').textContent = outlook.events.length ? `entram ${money(outlook.income)}, saem ${money(outlook.expense)}` : '';
  upcoming($('#overview-agenda'), scheduled(doc, today(), end), { emptyTitle: 'Nada previsto para os próximos 30 dias', emptyText: 'Contas que se repetem, faturas, parcelas e gastos com data futura aparecem aqui.' });
}

function renderOverviewAccounts() {
  const root = $('#overview-accounts');
  root.replaceChildren();
  if (!doc.accounts.length) {
    empty(root, 'Cadastre seus saldos', 'Banco, dinheiro vivo e vale-refeição.');
    return;
  }
  for (const a of [...doc.accounts].sort((x, y) => (x.kind === 'benefit') - (y.kind === 'benefit'))) {
    const row = el('div', undefined, 'report-line');
    const label = el('span', a.name);
    const notes = [doc.people.length > 1 && a.owner, a.kind === 'benefit' && 'à parte, só comida'].filter(Boolean).join(', ');
    if (notes) label.append(el('small', notes));
    const value = balance(doc, a);
    row.append(label, el('b', money(value), value < 0 ? 'negative' : ''));
    root.append(row);
  }
  const due = invoices(doc).filter(i => i.remaining && i.month <= today().slice(0, 7)).reduce((n, i) => n + i.remaining, 0);
  if (due) {
    const row = el('div', undefined, 'report-line');
    const label = el('span', 'Faturas a pagar');
    label.append(el('small', 'até este mês'));
    row.append(label, el('b', signedMoney(-due)));
    root.append(row);
  }
}

const moreOrLess = pct => `${Math.abs(pct)}% ${pct > 0 ? 'a mais' : 'a menos'}`;

function renderSpending() {
  const month = $('#overview-month').value;
  const before = shiftMonth(month, -1);
  const r = report(doc, month);
  const last = report(doc, before).expense;
  const pct = last ? Math.round((r.expense - last) / last * 100) : 0;
  const text = !last || isPrivate() ? '' : pct ? `${moreOrLess(pct)} que em ${monthText(before)}` : `igual a ${monthText(before)}`;
  $('#overview-spent').replaceChildren(el('b', money(r.expense)), el('span', text, 'note-inline'));
  drawCategories($('#category-chart'), r);
  $('#overview-people-panel').hidden = doc.people.length < 2;
  personSpending($('#overview-people'), r.byPerson);
}

function renderOverviewGoals() {
  const root = $('#overview-goals');
  $('#overview-goals-panel').hidden = !doc.goals.length;
  root.replaceChildren();
  for (const g of doc.goals) {
    const info = goalInfo(g);
    const row = el('div', undefined, 'mini-budget');
    const line = el('div');
    line.append(el('span', g.name), el('b', `${money(info.saved)} de ${money(g.target_cents)}`));
    row.append(line, meter(info.pct, 'goal', 'Progresso da meta'));
    root.append(row);
  }
}

function render() {
  for (const id of ['overview-month', 'report-month', 'card-month']) {
    if (!$('#' + id).value) $('#' + id).value = today().slice(0, 7);
  }
  renderOutlook();
  renderOverviewAccounts();
  renderSpending();
  renderOverviewGoals();
  $('#overview-projection').closest('article').hidden = !uiPrefs.showChart;
  chart($('#overview-projection'), projection(doc));
  chart($('#future-projection'), projection(doc, Number($('#horizon').value)), true);
  upcoming($('#future-list'), scheduled(doc, today(), addMonths(today(), 6)), { limit: 6, emptyTitle: 'Agenda vazia', emptyText: 'Cadastre gastos futuros, contas que se repetem ou dívidas.' });
  renderForecast();
  renderGoals();
  renderBudgets();
  renderPeopleFilters();
  renderAccounts();
  renderEntries();
  renderDebts();
  renderRules();
  renderCards();
  renderReport();
  renderPeople();
  renderCategories();
  renderPreferences();
  fileStatus();
}

function renderForecast() {
  const day = $('#forecast-date').value >= today() ? $('#forecast-date').value : today();
  const forecast = dayProjection(doc, day);
  $('#day-summary').replaceChildren(...[
    ['Dinheiro livre hoje', forecast.opening],
    ['Entradas previstas', forecast.income, true],
    ['Saídas previstas', -forecast.expense, true],
    ['Vai sobrar em ' + dateText(day), forecast.balance],
    ['Dia mais apertado: ' + dateText(forecast.low.date), forecast.low.balance]
  ].map(([label, value, signed]) => {
    const row = el('div');
    row.append(el('span', label), el('b', signed ? signedMoney(value) : money(value), value < 0 && !signed ? 'negative' : ''));
    return row;
  }));
}

function renderAccounts() {
  const root = $('#account-list');
  root.replaceChildren();
  if (!doc.accounts.length) {
    empty(root, 'Onde você tem dinheiro hoje?', 'Use um dos atalhos abaixo e informe o saldo real.');
    return;
  }
  for (const a of doc.accounts) {
    const row = el('div', undefined, 'item account-row');
    const value = balance(doc, a);
    const detail = el('div', undefined, 'detail');
    detail.append(
      el('b', a.name),
      el('small', [doc.people.length > 1 && a.owner, { bank: 'conta bancária', cash: 'dinheiro em espécie', benefit: 'vale-refeição, à parte' }[a.kind], `começou com ${money(a.balance_cents)} em ${dateText(a.balance_date)}`].filter(Boolean).join(', '))
    );
    const actions = el('div', undefined, 'item-actions');
    const statement = () => {
      $('#entries-account-filter').value = a.id;
      $('#entries-month').value = '';
      view('entries');
      renderEntries();
    };
    actions.append(button('Ver extrato', statement, 'text-btn wide-only'), moreMenu(a.name, [
      ['Ver extrato', statement, 'only-narrow'],
      ['Lançar saída', () => edit('entry', null, { type: 'expense', account_id: a.id })],
      ['Lançar entrada', () => edit('entry', null, { type: 'income', account_id: a.id })],
      ['Editar', () => edit('account', a.id)],
      ['Excluir', () => remove('accounts', a.id), 'danger-text']
    ]));
    row.append(detail, el('strong', money(value), 'big' + (value < 0 ? ' negative' : '')), actions);
    root.append(row);
  }
  const f = funds(doc);
  const total = el('div', undefined, 'item total-row');
  total.append(el('b', 'Dinheiro livre, sem o vale-refeição', 'detail'), el('strong', money(f.cash), 'big' + (f.cash < 0 ? ' negative' : '')));
  root.append(total);
}

function entrySign(e) {
  return e.type === 'income' ? 1 : e.type === 'transfer' ? 0 : -1;
}

// Período: um mês, ou "Todos os meses" = todo o histórico, todas as parcelas de cartão, e recorrências/dívidas previstas até o fim do mês+2.
function entriesRange(monthVal) {
  if (monthVal) return [monthVal + '-01', monthDate(monthVal, 31), monthDate(monthVal, 31)];
  return ['1900-01-01', '9999-12-31', monthDate(shiftMonth(today().slice(0, 7), 2), 31)];
}

function openInvoice(cardId, month) {
  selectedCardId = cardId;
  $('#card-month').value = month;
  view('cards');
  renderCards();
}

const KIND_LABEL = { rule: 'todo mês', card: 'cartão', debt: 'dívida', invoice_payment: 'pagamento de fatura' };

function renderEntries() {
  const catFilter = $('#category-filter');
  const selectedCat = catFilter.value;
  catFilter.replaceChildren(new Option('Todas', ''));
  for (const [type, label] of [['expense', 'Saídas'], ['income', 'Entradas']]) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const c of categoriesOf(doc, type)) group.append(new Option(`${c.icon || '•'} ${c.name}`, type + ':' + c.name));
    catFilter.append(group);
  }
  catFilter.value = selectedCat;

  const accFilter = $('#entries-account-filter');
  const selectedAcc = accFilter.value;
  accFilter.replaceChildren(new Option('Todas', ''));
  const accGroup = document.createElement('optgroup');
  accGroup.label = 'Contas';
  for (const a of doc.accounts) accGroup.append(new Option(a.name + (doc.people.length > 1 ? ` (${a.owner})` : ''), a.id));
  accFilter.append(accGroup);
  if (doc.cards.length) {
    const cardGroup = document.createElement('optgroup');
    cardGroup.label = 'Cartões';
    for (const c of doc.cards) cardGroup.append(new Option(c.name, c.id));
    accFilter.append(cardGroup);
  }
  accFilter.value = selectedAcc;

  const monthVal = $('#entries-month').value;
  const typeVal = $('#entries-type-filter').value;
  const statusVal = $('#status-filter').value;
  const personVal = $('#person-filter').value;
  const query = $('#search').value.trim();
  const [catType, catName] = selectedCat ? [selectedCat.slice(0, selectedCat.indexOf(':')), selectedCat.slice(selectedCat.indexOf(':') + 1)] : ['', ''];

  const currentM = today().slice(0, 7);
  const prevM = shiftMonth(currentM, -1);
  $$('[data-entries-period]').forEach(btn => {
    const mode = btn.dataset.entriesPeriod;
    btn.classList.toggle('selected', (mode === 'all' && !monthVal) || (mode === 'current' && monthVal === currentM) || (mode === 'prev' && monthVal === prevM));
  });

  // Tudo do período: avulsos, recorrências, parcelas de cartão e previstos. Os filtros valem para todos.
  const [from, to, repeatTo] = entriesRange(monthVal);
  const entries = ledger(doc, from, to, today(), repeatTo).filter(e =>
    (!personVal || e.person_id === personVal || e.split_people?.includes(personVal)) &&
    (!selectedCat || (e.type === catType && (e.category || '') === catName)) &&
    (!selectedAcc || e.account_id === selectedAcc || e.destination_id === selectedAcc || e.card_id === selectedAcc) &&
    (!typeVal || e.type === typeVal) &&
    (!statusVal || (statusVal === 'paid' ? e.done : !e.done)) &&
    ledgerMatches(e, query)
  );

  // Totais do que está listado: "já aconteceu" separado de "com previstos".
  const all = ledgerTotals(entries);
  const totals = $('#entries-summary');
  totals.replaceChildren(el('span', '', 'head corner'), ...['Entradas', 'Saídas', 'Saldo'].map(t => el('span', t, 'head num')));
  for (const [label, note, t] of [
    ['Já aconteceu', 'compra no cartão conta no mês da fatura', ledgerTotals(entries.filter(e => e.done))],
    ['Com os previstos', 'inclui o que ainda vai acontecer', all]
  ]) {
    const head = el('div', undefined, 'total-label');
    head.append(el('b', label), el('small', note));
    totals.append(el('i', undefined, 'rule'), head, ...[[t.income, 'amount-pos'], [-t.expense, ''], [t.result, t.result < 0 ? 'negative' : '']].map(([value, tone]) => el('strong', signedMoney(value), 'num ' + (value ? tone : 'amount-neutral'))));
  }
  const notes = ['Transferências entre suas contas não entram nos totais.'];
  if (!monthVal) notes.unshift(`Contas que se repetem previstas até ${monthText(repeatTo.slice(0, 7))}.`);
  if (all.invoicePayments) notes.push(`Faturas pagas neste período: ${money(all.invoicePayments)}. Não somam em Saídas porque as compras já contam pelas parcelas.`);
  $('#entries-note').textContent = notes.join(' ');

  const active = [selectedCat, selectedAcc, typeVal, statusVal, personVal].filter(Boolean).length;
  $('#filter-toggle').textContent = active ? `Filtros (${active})` : 'Filtros';
  $('#entries-clear-filters').hidden = !(selectedCat || selectedAcc || typeVal || statusVal || personVal || query);

  const root = $('#entry-rows');
  root.replaceChildren();
  const pageCount = Math.max(1, Math.ceil(entries.length / 50));
  entriesPage = Math.min(entriesPage, pageCount - 1);

  for (const e of entries.slice(entriesPage * 50, (entriesPage + 1) * 50)) {
    const tr = el('tr');
    tr.dataset.kind = e.kind;
    const name = e.type === 'card_payment' ? `Fatura ${doc.cards.find(c => c.id === e.card_id)?.name || ''} de ${monthText(e.invoice_month)}` : e.description;
    const account = e.kind === 'debt' ? '' : accountName(e.kind === 'card' ? e.card_id : e.account_id) + (e.type === 'transfer' ? ' para ' + accountName(e.destination_id) : '');
    const title = el('b', name);
    if (KIND_LABEL[e.kind]) title.append(el('span', KIND_LABEL[e.kind] + (e.kind === 'card' && e.installments > 1 ? ` ${e.installment}/${e.installments}` : ''), 'kind-badge'));
    const meta = el('small', [
      e.type === 'transfer' ? 'transferência entre contas' : e.type === 'card_payment' ? 'não é gasto novo: as compras já contam' : (e.category || 'Outros'),
      e.kind === 'card' && `compra em ${dateText(e.purchase_date)}`,
      doc.people.length > 1 && e.type !== 'transfer' && (e.person_id || e.split_people?.length) && (e.split_people?.length > 1 ? 'dividido entre ' + e.split_people.map(id => personName(doc, id)).join(' e ') : personName(doc, e.person_id)),
      e.debt_id && e.kind !== 'debt' && 'pagamento de dívida',
      tagsText(e.tags)
    ].filter(Boolean).join(', '));
    if (account) meta.append(el('span', ', ' + account, 'acc-inline'));
    const words = el('div');
    words.append(title, meta);
    if (e.note) words.append(el('small', '“' + e.note + '”', 'entry-note'));
    const description = el('div', undefined, 'entry-main');
    description.append(e.type === 'income' || e.type === 'expense' ? categoryBadge(e.category, e.type) : el('span', '⇄', 'cat-badge'), words);
    const main = cell(undefined, 'c-main');
    main.append(description);

    const sign = entrySign(e);
    const late = !e.done && e.date < today();
    const status = cell(undefined, 'c-status' + (e.done ? '' : ' is-planned'));
    status.append(e.done ? document.createTextNode(e.kind === 'card' ? 'Compra feita' : 'Já aconteceu') : el('span', late ? 'Atrasado' : 'Previsto', 'pill ' + (late ? 'level-over' : 'planned')));

    // Uma ação à vista (a que resolve a linha); o resto fica no menu "…".
    const actions = el('div', undefined, 'actions');
    const settleRow = () => settle(e.virtual ? e : { ...e, source: 'entry', source_id: e.id });
    const remover = e.rule_id ? () => removeOccurrence(e) : () => remove('entries', e.id);
    const editor = e.rule_id ? () => editOccurrence(e) : () => edit('entry', e.id);
    const waiting = e.kind !== 'card' && (e.virtual || e.status === 'planned');
    const invoice = () => openInvoice(e.card_id, e.invoice_month);
    if (e.kind === 'card') actions.append(button('Ver fatura', invoice));
    else if (waiting) actions.append(button('Confirmar', settleRow));
    actions.append(moreMenu(name, [
      waiting && ['Confirmar', settleRow, 'only-narrow'],
      // Parcela de cartão não se edita aqui (quebraria a fatura): leva para a fatura ou para a compra inteira.
      e.kind === 'card' && ['Ver fatura', invoice, 'only-narrow'],
      e.kind === 'card' && ['Editar compra', () => edit('purchase', e.group_id)],
      e.virtual && e.kind === 'debt' && ['Ver dívida', () => view('debts')],
      !e.virtual && e.type !== 'card_payment' && !e.debt_id && ['Duplicar', () => edit('entry', null, { ...e, id: null, rule_id: undefined, scheduled_date: undefined, date: today(), status: 'paid' })],
      (!e.virtual || e.kind === 'rule') && ['Editar', editor],
      (!e.virtual || e.kind === 'rule') && ['Excluir', remover, 'danger-text']
    ]));
    const act = cell(undefined, 'c-act');
    act.append(actions);
    tr.append(
      cell(dateText(e.date), 'c-date'), main, cell(account || '—', 'c-acc'),
      cell(sign === 0 ? money(e.amount_cents) : signedMoney(sign * e.amount_cents), 'num c-val strong ' + (e.type === 'card_payment' || sign === 0 ? 'amount-neutral' : sign > 0 ? 'amount-pos' : '')),
      status, act
    );
    root.append(tr);
  }

  const pager = $('#entry-pagination');
  pager.replaceChildren();
  const previous = button('Anterior', () => { entriesPage--; renderEntries(); }, 'quiet');
  const next = button('Próxima', () => { entriesPage++; renderEntries(); }, 'quiet');
  previous.disabled = entriesPage === 0;
  next.disabled = entriesPage >= pageCount - 1;
  pager.append(previous, el('span', entries.length + ' lançamentos, página ' + (entriesPage + 1) + ' de ' + pageCount), next);
  pager.hidden = entries.length <= 50;

  $('#entry-empty').replaceChildren();
  if (!entries.length) empty($('#entry-empty'), 'Nenhum lançamento neste filtro', 'Limpe os filtros ou toque em “Todos” para ver todo o histórico.');
}
