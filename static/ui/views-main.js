function metric(title, value, note, hero = false, compareNote = '', signed = false) {
  const card = el('div', undefined, 'metric' + (hero ? ' hero' : ''));
  const shown = typeof value === 'string' ? value : signed ? signedMoney(value) : money(value);
  card.append(
    el('span', title, 'label'),
    el('strong', shown, typeof value === 'number' && !hero && value < 0 ? 'negative' : ''),
    el('small', compareNote ? `${note} · ${compareNote}` : note)
  );
  return card;
}

const COMPACT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
function compactMoney(n) {
  return isPrivate() ? '••••' : (n < 0 ? '−' : '') + COMPACT.format(Math.abs(n) / 100);
}

function hiddenChart(container) {
  container.replaceChildren(el('p', 'Gráfico oculto enquanto os valores estão ocultos. Clique em “Mostrar valores” no topo para ver.', 'note chart-hidden'));
}

function drawCategories(container, data, type = 'expense') {
  const rows = type === 'income' ? data.incomeCategories : data.categories;
  const totalValue = type === 'income' ? data.income : data.expense;
  if (!rows.length) {
    empty(container, type === 'income' ? 'Nenhuma entrada neste mês' : 'Nenhum gasto neste mês', 'Lance seus gastos e veja aqui quanto vai para cada categoria.');
    return;
  }
  container.replaceChildren();
  const max = rows[0][1];
  for (const [name, value] of rows) {
    const info = categoryInfo(doc, name, type);
    const row = el('div', undefined, 'category');
    const top = el('div', undefined, 'category-top');
    const label = el('span');
    label.append(categoryBadge(name, type), document.createTextNode(' ' + name));
    top.append(label, el('b', money(value)));
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = isPrivate() ? '0%' : (value / max * 100) + '%';
    if (info?.color) fill.style.background = info.color;
    track.append(fill);
    row.append(top, track, el('small', isPrivate() ? '' : Math.round(value / totalValue * 100) + '% do total'));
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
  const chartBox = el('div', undefined, 'axis-chart');
  chartBox.setAttribute('role', 'img');
  chartBox.setAttribute('aria-label', 'Gráfico: ' + rows.map(r => `${labelFn(r)} ${money(valueFn(r))}`).join('; '));
  const axis = el('div', undefined, 'axis-y');
  const plot = el('div', undefined, 'axis-plot');
  for (let v = bottom; v <= top + 1; v += step) {
    const tick = el('span', compactMoney(v), 'axis-tick');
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
    const value = el('span', compactMoney(v), 'axis-value' + (v < 0 ? ' negative' : ''));
    value.style.top = v < 0 ? `calc(${pos(v)}% + 4px)` : `calc(${pos(v)}% - 20px)`;
    col.append(bar, value);
    cols.append(col);
  }
  plot.append(cols);
  const labels = el('div', undefined, 'axis-labels');
  for (const r of rows) labels.append(el('span', labelFn(r)));
  chartBox.append(axis, plot);
  container.append(chartBox, labels);
}

function chart(container, rows, table = false) {
  container.replaceChildren();
  barChart(container, rows);
  if (table) {
    const wrap = el('div', undefined, 'table-wrap projection-table');
    const t = el('table');
    const head = el('tr');
    for (const s of ['Mês', 'Entradas previstas', 'Saídas previstas', 'Dinheiro livre no fim do mês']) head.append(el('th', s));
    t.append(head);
    for (const r of rows) {
      const tr = el('tr');
      tr.append(el('td', monthLongText(r.month)), el('td', signedMoney(r.income), 'amount-pos'), el('td', signedMoney(-r.expense), 'amount-neg'), el('td', money(r.balance), r.balance < 0 ? 'negative' : ''));
      t.append(tr);
    }
    wrap.append(t);
    container.append(wrap);
  }
}

function eventSign(e) {
  return e.type === 'income' ? 1 : e.type === 'transfer' ? 0 : -1;
}

function eventAmount(e) {
  const s = eventSign(e);
  return s === 0 ? '⇄ ' + money(e.amount_cents) : signedMoney(s * e.amount_cents);
}

// Lista de compromissos: sempre mostra data, valor e o que fazer.
function upcoming(container, events, { limit = 5, emptyTitle = 'Nada previsto por aqui', emptyText = 'Cadastre gastos futuros, contas que se repetem ou dívidas.' } = {}) {
  if (!events.length) {
    empty(container, emptyTitle, emptyText);
    return;
  }
  container.replaceChildren();
  for (const e of events.slice(0, limit)) {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    const when = e.original_date || e.date;
    const late = when < today();
    const kindText = e.source === 'invoice' ? 'Fatura de cartão' : e.source === 'debt' ? 'Parcela de dívida' + (e.debt_month ? ' de ' + monthText(e.debt_month) : '') : e.source === 'rule' || e.rule_id ? 'Repete todo mês' : e.type === 'transfer' ? 'Transferência' : (e.category || '');
    detail.append(
      el('b', e.source === 'invoice' ? `Fatura ${doc.cards.find(c => c.id === e.card_id)?.name || ''} · ${monthText(e.month)}` : e.description),
      el('small', `${late ? 'Atrasado desde ' + dateText(when) : dateText(when)} · ${kindText}`, late ? 'late' : '')
    );
    const actions = el('div', undefined, 'item-actions');
    if (e.source === 'invoice') {
      actions.append(button('Ver fatura', () => {
        selectedCardId = e.card_id;
        $('#card-month').value = e.invoice_month;
        view('cards');
        renderCards();
      }));
    }
    if (e.source === 'rule') {
      actions.append(button('Editar', () => editOccurrence(e)), button('Excluir', () => removeOccurrence(e)));
    } else if (e.source === 'entry') {
      actions.append(button('Editar', () => e.rule_id ? editOccurrence(e) : edit('entry', e.id)));
    }
    if (e.source !== 'entry' || e.status === 'planned') actions.append(button(e.type === 'income' ? 'Receber' : 'Pagar', () => settle(e), 'text-btn strong'));
    const icon = e.source === 'invoice' && e.card_id ? '▰' : e.type === 'income' ? '↙' : '↗';
    const amount = el('strong', eventAmount(e), 'event-amount ' + (eventSign(e) > 0 ? 'amount-pos' : eventSign(e) < 0 ? 'amount-neg' : 'amount-neutral'));
    row.append(el('div', icon, 'icon'), detail, amount, actions);
    container.append(row);
  }
  if (events.length > limit) container.append(el('p', `+ ${events.length - limit} outro(s) no período.`, 'note'));
}

function renderOutlook() {
  const end = addDays(today(), 30);
  const outlook = dayProjection(doc, end);
  const root = $('#cash-outlook');
  root.replaceChildren();
  const detail = el('div');
  detail.append(
    el('span', 'PRÓXIMOS 30 DIAS', 'eyebrow'),
    el('h2', outlook.balance < 0 ? 'Há compromissos acima do seu dinheiro livre.' : 'Dá para pagar o que está previsto.'),
    el('p', `De hoje até ${dateText(end)}: ${signedMoney(outlook.income)} de entradas e ${signedMoney(-outlook.expense)} de saídas previstas (faturas, contas que se repetem, dívidas e previstos). VR não entra.`)
  );
  const value = el('div', undefined, 'outlook-value');
  value.append(
    el('small', `Dinheiro livre previsto em ${shortDate(end)}`),
    el('strong', money(outlook.balance), outlook.balance < 0 ? 'negative' : ''),
    button('Ver planejamento →', () => view('future'))
  );
  root.append(detail, value);
}

function render() {
  for (const id of ['overview-month', 'report-month', 'card-month']) {
    if (!$('#' + id).value) $('#' + id).value = today().slice(0, 7);
  }
  const month = $('#overview-month').value;
  const prevMonth = shiftMonth(month, -1);
  const r = report(doc, month);
  const prevR = report(doc, prevMonth);
  const f = funds(doc);
  const unpaid = invoices(doc).filter(i => i.remaining);
  const due = unpaid.filter(i => i.month <= today().slice(0, 7)).reduce((n, i) => n + i.remaining, 0);
  const reserved = goalsReserved(doc);

  let diffText = '';
  if (prevR.expense > 0) {
    const pct = (r.expense - prevR.expense) / prevR.expense * 100;
    diffText = Math.round(pct) === 0 ? 'igual ao mês anterior' : `${percentText(pct)} vs ${monthText(prevMonth)}`;
  }

  renderOutlook();
  $('#metrics').replaceChildren(
    metric('Dinheiro livre hoje', f.cash, reserved ? `Bancos + dinheiro vivo, sem VR · ${money(reserved)} guardados em metas` : 'Bancos + dinheiro vivo, sem VR', true),
    metric('Vale-refeição (VR)', f.benefit, 'Separado: só para alimentação'),
    metric('Faturas em aberto até este mês', due, 'Cartões ainda não pagos'),
    metric('Gastos em ' + monthText(month), r.expense, 'Débito, Pix, dinheiro e parcelas do cartão', false, diffText)
  );

  drawCategories($('#category-chart'), r);
  const end30 = addDays(today(), 30);
  const events30 = scheduled(doc, today(), end30);
  upcoming($('#overview-invoices'), events30.filter(e => e.source === 'invoice'), { limit: 4, emptyTitle: 'Nenhuma fatura vencendo', emptyText: 'Nenhuma fatura em aberto vence nos próximos 30 dias.' });
  upcoming($('#overview-rules'), events30.filter(e => e.source === 'rule' || (e.source === 'entry' && e.rule_id)), { limit: 4, emptyTitle: 'Nenhuma conta que se repete', emptyText: 'Aluguel, internet e salário aparecem aqui. Cadastre em Planejar.' });
  upcoming($('#overview-debts'), events30.filter(e => e.source === 'debt' || (e.source === 'entry' && e.debt_id)), { limit: 4, emptyTitle: 'Nenhuma parcela de dívida', emptyText: 'Nada de empréstimos ou acordos vencendo nos próximos 30 dias.' });
  upcoming($('#overview-planned'), events30.filter(e => e.source === 'entry' && !e.rule_id && !e.debt_id), { limit: 4, emptyTitle: 'Nenhum outro previsto', emptyText: 'Gastos ou entradas avulsas com data futura aparecem aqui.' });

  chart($('#overview-projection'), projection(doc));
  chart($('#future-projection'), projection(doc, Number($('#horizon').value)), true);
  upcoming($('#future-list'), scheduled(doc, today(), addMonths(today(), 6)), { limit: 40, emptyText: 'Cadastre gastos futuros, contas que se repetem ou dívidas para ver a agenda.' });

  const accountRoot = $('#overview-accounts');
  accountRoot.replaceChildren();
  for (const a of doc.accounts) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', a.name + (doc.people.length > 1 ? ' · ' + a.owner : '') + (a.kind === 'benefit' ? ' · VR' : a.kind === 'cash' ? ' · dinheiro vivo' : '')), el('b', money(balance(doc, a)), balance(doc, a) < 0 ? 'negative' : ''));
    accountRoot.append(row);
  }
  if (!doc.accounts.length) empty(accountRoot, 'Cadastre seus saldos', 'Itaú, Nubank, PicPay, dinheiro vivo e VR.');

  const day = $('#forecast-date').value >= today() ? $('#forecast-date').value : today();
  const forecast = dayProjection(doc, day);
  const result = $('#day-summary');
  result.replaceChildren();
  for (const [label, value, signedValue] of [
    ['Dinheiro livre hoje', forecast.opening, false],
    ['Entradas previstas', forecast.income, true],
    ['Saídas previstas', -forecast.expense, true],
    ['Dinheiro livre em ' + dateText(day), forecast.balance, false]
  ]) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', label), el('b', signedValue ? signedMoney(value) : money(value), value < 0 ? 'negative' : ''));
    result.append(row);
  }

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

  $('#overview-people-panel').hidden = doc.people.length < 2;
  personSpending($('#overview-people'), r.byPerson);
  $('#overview-projection').closest('article').hidden = !uiPrefs.showChart;
  fileStatus();
}

function renderAccounts() {
  const root = $('#account-cards');
  root.replaceChildren();
  if (!doc.accounts.length) {
    empty(root, 'Onde você tem dinheiro hoje?', 'Use um dos atalhos acima e informe o saldo real.');
    return;
  }
  for (const a of doc.accounts) {
    const card = el('article', undefined, 'account-card');
    const value = balance(doc, a);
    card.append(
      el('h3', a.name),
      el('p', (doc.people.length > 1 ? a.owner + ' · ' : '') + ({ bank: 'Conta bancária', cash: 'Dinheiro em espécie', benefit: 'Vale-refeição (separado)' }[a.kind])),
      el('div', money(value), 'amount' + (value < 0 ? ' negative' : '')),
      el('p', `Ponto de partida: ${money(a.balance_cents)} em ${dateText(a.balance_date)}`)
    );
    const actions = el('div', undefined, 'actions');
    actions.append(
      button('− Saída', () => edit('entry', null, { type: 'expense', account_id: a.id })),
      button('+ Entrada', () => edit('entry', null, { type: 'income', account_id: a.id })),
      button('Ver extrato', () => {
        $('#entries-account-filter').value = a.id;
        $('#entries-month').value = '';
        view('entries');
        renderEntries();
      }),
      button('Editar', () => edit('account', a.id)),
      button('Excluir', () => remove('accounts', a.id), 'text-btn danger-text')
    );
    card.append(actions);
    root.append(card);
  }
}

function entrySign(e) {
  return e.type === 'income' ? 1 : e.type === 'transfer' ? 0 : -1;
}

function renderEntries() {
  const catFilter = $('#category-filter');
  const selectedCat = catFilter.value;
  catFilter.replaceChildren(new Option('Todas as categorias', ''));
  for (const [type, label] of [['expense', 'Saídas'], ['income', 'Entradas']]) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const c of categoriesOf(doc, type)) group.append(new Option(`${c.icon || '•'} ${c.name}`, type + ':' + c.name));
    catFilter.append(group);
  }
  catFilter.value = selectedCat;

  const accFilter = $('#entries-account-filter');
  const selectedAcc = accFilter.value;
  accFilter.replaceChildren(new Option('Todas as contas', ''));
  for (const a of doc.accounts) accFilter.append(new Option(a.name + (doc.people.length > 1 ? ` (${a.owner})` : ''), a.id));
  accFilter.value = selectedAcc;

  const monthVal = $('#entries-month').value;
  const typeVal = $('#entries-type-filter').value;
  const statusVal = $('#status-filter').value;
  const personVal = $('#person-filter').value;
  const query = $('#search').value.trim().toLocaleLowerCase('pt-BR');
  const [catType, catName] = selectedCat ? [selectedCat.slice(0, selectedCat.indexOf(':')), selectedCat.slice(selectedCat.indexOf(':') + 1)] : ['', ''];

  const currentM = today().slice(0, 7);
  const prevM = shiftMonth(currentM, -1);
  $$('[data-entries-period]').forEach(btn => {
    const mode = btn.dataset.entriesPeriod;
    btn.classList.toggle('selected', (mode === 'all' && !monthVal) || (mode === 'current' && monthVal === currentM) || (mode === 'prev' && monthVal === prevM));
  });

  const matchesQuery = e => {
    if (!query) return true;
    if (query.startsWith('#')) return (e.tags || []).some(t => t.toLocaleLowerCase('pt-BR').includes(query.slice(1)));
    return [e.description, e.category, e.note, ...(e.tags || [])].some(v => (v || '').toLocaleLowerCase('pt-BR').includes(query));
  };
  const entries = doc.entries.filter(e =>
    (!personVal || e.person_id === personVal || e.split_people?.includes(personVal)) &&
    (!monthVal || e.date.startsWith(monthVal)) &&
    (!selectedCat || (e.type === catType && e.category === catName)) &&
    (!selectedAcc || e.account_id === selectedAcc || e.destination_id === selectedAcc) &&
    (!typeVal || e.type === typeVal) &&
    (!statusVal || e.status === statusVal) &&
    matchesQuery(e)
  ).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  // Totais: "já aconteceu" separado de "incluindo previstos". Transferências não entram (só mudam o dinheiro de lugar).
  const sum = (list, types) => list.filter(e => types.includes(e.type)).reduce((s, e) => s + e.amount_cents, 0);
  const done = entries.filter(e => e.status === 'paid' && e.date <= today());
  const totals = [
    ['Já aconteceu', done, 'Só o que já saiu ou entrou na conta'],
    ['Incluindo previstos', entries, 'Já aconteceu + o que ainda vai acontecer']
  ];
  const summaryEl = $('#entries-summary');
  summaryEl.replaceChildren();
  for (const [label, list, note] of totals) {
    const income = sum(list, ['income']), out = sum(list, ['expense', 'card_payment']);
    const row = el('div', undefined, 'summary-row');
    const head = el('div', undefined, 'summary-head');
    head.append(el('b', label), el('small', `${list.length} lançamento(s) · ${note}`));
    const values = el('div', undefined, 'summary-values');
    for (const [name, value] of [['Entradas', income], ['Saídas (inclui faturas pagas)', -out], ['Saldo', income - out]]) {
      const cell = el('div');
      cell.append(el('small', name), el('strong', signedMoney(value), value > 0 ? 'amount-pos' : value < 0 ? 'amount-neg' : 'amount-neutral'));
      values.append(cell);
    }
    row.append(head, values);
    summaryEl.append(row);
  }
  summaryEl.append(el('p', (monthVal ? 'Período: ' + monthLongText(monthVal) : 'Todos os meses') + '. Transferências entre suas contas não entram nos totais.', 'note'));

  $('#entries-clear-filters').hidden = !(monthVal || selectedCat || selectedAcc || typeVal || statusVal || personVal || query);

  const root = $('#entry-rows');
  root.replaceChildren();
  const pageCount = Math.max(1, Math.ceil(entries.length / 50));
  entriesPage = Math.min(entriesPage, pageCount - 1);

  for (const e of entries.slice(entriesPage * 50, (entriesPage + 1) * 50)) {
    const tr = el('tr');
    const description = el('td');
    const title = el('b');
    if (e.type === 'income' || e.type === 'expense') title.append(categoryBadge(e.category, e.type), document.createTextNode(' '));
    title.append(document.createTextNode(e.type === 'card_payment' ? `Pagamento da fatura ${doc.cards.find(c => c.id === e.card_id)?.name || ''} (${monthText(e.invoice_month)})` : e.description));
    if (e.rule_id) title.append(el('span', ' ↻', 'repeat-mark'));
    const meta = [
      e.type === 'transfer' ? 'Transferência entre contas' : e.type === 'card_payment' ? 'Não é gasto novo: as compras já foram contadas' : (e.category || 'Outros'),
      doc.people.length > 1 && e.type !== 'transfer' ? (e.split_people?.length > 1 ? 'dividido: ' + e.split_people.map(id => personName(doc, id)).join(', ') : personName(doc, e.person_id)) : '',
      e.debt_id ? 'pagamento de dívida' : '',
      tagsText(e.tags)
    ].filter(Boolean).join(' · ');
    description.append(title, el('small', meta));
    if (e.note) description.append(el('small', '“' + e.note + '”', 'entry-note'));

    const account = el('td', accountName(e.account_id));
    if (e.type === 'transfer') account.append(el('small', '→ ' + accountName(e.destination_id)));

    const sign = entrySign(e);
    const valCell = el('td', sign === 0 ? '⇄ ' + money(e.amount_cents) : signedMoney(sign * e.amount_cents));
    valCell.className = sign > 0 ? 'amount-pos' : sign === 0 ? 'amount-neutral' : 'amount-neg';

    const status = el('td');
    status.append(el('span', e.status === 'paid' ? 'Já aconteceu' : 'Previsto', 'pill' + (e.status === 'paid' ? ' done' : ' planned')));

    const actions = el('td');
    if (e.status === 'planned') actions.append(button('Confirmar', () => settle({ ...e, source: 'entry', source_id: e.id }), 'text-btn strong'));
    if (e.type !== 'card_payment' && !e.debt_id) actions.append(button('Duplicar', () => edit('entry', null, { ...e, id: null, rule_id: undefined, scheduled_date: undefined, date: today(), status: 'paid' })));
    actions.append(
      button('Editar', () => e.rule_id ? editOccurrence(e) : edit('entry', e.id)),
      button('Excluir', () => e.rule_id ? removeOccurrence(e) : remove('entries', e.id), 'text-btn danger-text')
    );
    tr.append(el('td', dateText(e.date)), description, account, valCell, status, actions);
    root.append(tr);
  }

  const pager = $('#entry-pagination');
  pager.replaceChildren();
  const previous = button('← Anterior', () => { entriesPage--; renderEntries(); }, 'quiet');
  const next = button('Próxima →', () => { entriesPage++; renderEntries(); }, 'quiet');
  previous.disabled = entriesPage === 0;
  next.disabled = entriesPage >= pageCount - 1;
  pager.append(previous, el('span', entries.length + ' lançamento(s) · página ' + (entriesPage + 1) + ' de ' + pageCount), next);
  pager.hidden = entries.length <= 50;

  $('#entry-empty').replaceChildren();
  if (!entries.length) empty($('#entry-empty'), 'Nenhum lançamento neste filtro', 'Limpe os filtros ou clique em “Todos os meses” para ver todo o histórico.');
}
