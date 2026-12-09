function metric(title, value, note, hero = false, compareNote = '') {
  const card = el('div', undefined, 'metric' + (hero ? ' hero' : ''));
  card.append(
    el('span', title, 'label'),
    el('strong', money(value), !hero && value < 0 ? 'negative' : ''),
    el('small', compareNote ? `${note} · ${compareNote}` : note)
  );
  return card;
}

function drawCategories(container, data) {
  if (!data.categories.length) {
    empty(container, 'Seu primeiro gasto começa aqui', 'Adicione despesas e veja automaticamente quanto gasta em cada categoria.');
    return;
  }
  container.replaceChildren();
  const max = data.categories[0][1];
  for (const [name, value] of data.categories) {
    const row = el('div', undefined, 'category');
    const top = el('div', undefined, 'category-top');
    top.append(el('span', name), el('b', money(value)));
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = (value / max * 100) + '%';
    track.append(fill);
    row.append(top, track, el('small', Math.round(value / data.expense * 100) + '% dos gastos'));
    container.append(row);
  }
}

function chart(container, rows, table = false) {
  container.replaceChildren();
  const graph = el('div', undefined, 'projection-chart');
  const max = Math.max(1, ...rows.map(r => Math.abs(r.balance)));
  for (const row of rows) {
    const col = el('div', undefined, 'chart-column');
    const bar = el('div', undefined, 'chart-bar' + (row.balance < 0 ? ' bad' : ''));
    bar.style.height = Math.max(3, Math.abs(row.balance) / max * 120) + 'px';
    col.append(el('strong', money(row.balance), row.balance < 0 ? 'negative' : ''), bar, el('small', monthText(row.month)));
    graph.append(col);
  }
  container.append(graph);
  if (table) {
    const wrap = el('div', undefined, 'table-wrap projection-table');
    const t = el('table');
    const head = el('tr');
    for (const s of ['Mês', 'Entradas previstas', 'Saídas previstas', 'Saldo projetado']) head.append(el('th', s));
    t.append(head);
    for (const r of rows) {
      const tr = el('tr');
      for (const v of [monthText(r.month), money(r.income), money(r.expense), money(r.balance)]) tr.append(el('td', v));
      t.append(tr);
    }
    wrap.append(t);
    container.append(wrap);
  }
}

function upcoming(container, events, limit = 5) {
  if (!events.length) {
    empty(container, 'Nada previsto por aqui', 'Cadastre gastos futuros, contas fixas ou dívidas para enxergar seus próximos compromissos.');
    return;
  }
  container.replaceChildren();
  for (const e of events.slice(0, limit)) {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    detail.append(
      el('b', e.description),
      el('small', `${dateText(e.original_date || e.date)}${e.original_date && e.original_date < today() ? ' · Atrasado' : ''} · ${e.category || 'Transferência'}`)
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
    actions.append(button(e.type === 'income' ? 'Receber' : 'Pagar', () => settle(e)));
    row.append(el('div', e.type === 'income' ? '↙' : '↗', 'icon'), detail, el('strong', money(e.amount_cents)), actions);
    container.append(row);
  }
}

function renderOutlook() {
  const end = addMonths(today(), 1);
  const outlook = dayProjection(doc, end);
  const root = $('#cash-outlook');
  root.replaceChildren();
  const detail = el('div');
  detail.append(
    el('span', 'SEU PRÓXIMO MÊS', 'eyebrow'),
    el('h2', outlook.balance < 0 ? 'Há compromissos acima do seu saldo.' : 'Mais clareza para o próximo passo.'),
    el('p', 'Até ' + dateText(end) + ': ' + money(outlook.income) + ' de entradas e ' + money(outlook.expense) + ' de saídas previstas.')
  );
  const value = el('div', undefined, 'outlook-value');
  value.append(
    el('small', 'Saldo livre projetado'),
    el('strong', money(outlook.balance), outlook.balance < 0 ? 'negative' : ''),
    button('Ajustar planejamento →', () => view('future'))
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

  let diffText = '';
  if (prevR.expense > 0) {
    const pct = Math.round(((r.expense - prevR.expense) / prevR.expense) * 100);
    diffText = pct === 0 ? 'igual ao mês anterior' : `${pct > 0 ? '+' : ''}${pct}% vs ${monthText(prevMonth)}`;
  }

  renderOutlook();
  $('#metrics').replaceChildren(
    metric('Dinheiro livre hoje', f.cash, 'Bancos + dinheiro vivo (sem VR).', true),
    metric('Saldo de VR / alimentação', f.benefit, 'Separado para alimentação'),
    metric('Faturas abertas até este mês', due, 'Cartões da casa pendentes'),
    metric('Gastos no mês', r.expense, 'Débito + parcelas · ' + monthText(month), false, diffText)
  );

  drawCategories($('#category-chart'), r);
  const events = scheduled(doc, today(), addMonths(today(), 6));
  upcoming($('#upcoming'), events.filter(e => e.source !== 'invoice'));
  chart($('#overview-projection'), projection(doc));
  chart($('#future-projection'), projection(doc, Number($('#horizon').value)), true);
  upcoming($('#future-list'), events, 30);

  const accountRoot = $('#overview-accounts');
  accountRoot.replaceChildren();
  for (const a of doc.accounts) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', a.name + ' · ' + a.owner + (a.kind === 'benefit' ? ' · benefício' : '')), el('b', money(balance(doc, a))));
    accountRoot.append(row);
  }
  if (!doc.accounts.length) empty(accountRoot, 'Cadastre seus saldos', 'Itaú, Nubank, PicPay, dinheiro vivo e VR.');

  upcoming($('#overview-cards'), events.filter(e => e.source === 'invoice'), 4);

  const day = $('#forecast-date').value >= today() ? $('#forecast-date').value : today();
  const forecast = dayProjection(doc, day);
  const result = $('#day-summary');
  result.replaceChildren();
  for (const [label, value] of [
    ['Dinheiro livre hoje', forecast.opening],
    ['Entradas previstas', forecast.income],
    ['Saídas previstas', forecast.expense],
    ['Saldo previsto em ' + dateText(day), forecast.balance]
  ]) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', label), el('b', money(value), value < 0 ? 'negative' : ''));
    result.append(row);
  }

  renderBudgets();
  renderPeopleFilters();
  renderAccounts();
  renderEntries();
  renderDebts();
  renderRules();
  renderCards();
  renderReport();
  renderPeople();
  renderPreferences();

  $('#overview-people-panel').hidden = doc.people.length < 2;
  personSpending($('#overview-people'), r.byPerson);
  $('#overview-projection').closest('article').hidden = !uiPrefs.showChart;
  fileStatus();
  markSensitive();
}

function renderAccounts() {
  const root = $('#account-cards');
  root.replaceChildren();
  if (!doc.accounts.length) {
    empty(root, 'Onde você tem dinheiro hoje?', 'Use um dos atalhos acima e informe o saldo real. Nenhum valor é preenchido por você.');
    return;
  }
  for (const a of doc.accounts) {
    const card = el('article', undefined, 'account-card');
    card.append(
      el('h3', a.name),
      el('p', a.owner + ' · ' + ({ bank: 'Conta bancária', cash: 'Dinheiro em espécie', benefit: 'VR / alimentação' }[a.kind])),
      el('div', money(balance(doc, a)), 'amount'),
      el('p', `Saldo inicial: ${money(a.balance_cents)} em ${dateText(a.balance_date)}`)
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
      button('Remover', () => remove('accounts', a.id))
    );
    card.append(actions);
    root.append(card);
  }
}

function renderEntries() {
  const catFilter = $('#category-filter');
  const selectedCat = catFilter.value;
  catFilter.replaceChildren(new Option('Todas as categorias', ''));
  for (const category of [...new Set([...CATEGORIES, ...doc.entries.map(e => e.category).filter(Boolean)])]) {
    catFilter.append(new Option(category, category));
  }
  catFilter.value = selectedCat;

  const accFilter = $('#entries-account-filter');
  const selectedAcc = accFilter.value;
  accFilter.replaceChildren(new Option('Todas as contas', ''));
  for (const a of doc.accounts) {
    accFilter.append(new Option(`${a.name} (${a.owner})`, a.id));
  }
  accFilter.value = selectedAcc;

  const monthVal = $('#entries-month').value;
  const typeVal = $('#entries-type-filter').value;
  const statusVal = $('#status-filter').value;
  const personVal = $('#person-filter').value;
  const query = $('#search').value.trim().toLocaleLowerCase('pt-BR');

  // Sync quick period buttons state
  const currentM = today().slice(0, 7);
  const prevM = shiftMonth(currentM, -1);
  $$('[data-entries-period]').forEach(btn => {
    const mode = btn.dataset.entriesPeriod;
    const activeMode = (mode === 'all' && !monthVal) || (mode === 'current' && monthVal === currentM) || (mode === 'prev' && monthVal === prevM);
    btn.classList.toggle('selected', activeMode);
  });

  const entries = doc.entries.filter(e =>
    (!personVal || e.person_id === personVal) &&
    (!monthVal || e.date.startsWith(monthVal)) &&
    (!selectedCat || e.category === selectedCat) &&
    (!selectedAcc || e.account_id === selectedAcc || e.destination_id === selectedAcc) &&
    (!typeVal || e.type === typeVal) &&
    (!statusVal || e.status === statusVal) &&
    (!query || e.description.toLocaleLowerCase('pt-BR').includes(query) || (e.category || '').toLocaleLowerCase('pt-BR').includes(query))
  ).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  // Filtered totals summary bar
  const summaryEl = $('#entries-summary');
  const totalIn = entries.filter(e => e.type === 'income').reduce((s, e) => s + e.amount_cents, 0);
  const totalOut = entries.filter(e => e.type === 'expense' || e.type === 'card_payment').reduce((s, e) => s + e.amount_cents, 0);
  const net = totalIn - totalOut;
  summaryEl.replaceChildren();
  summaryEl.append(
    metric('Registros filtrados', entries.length, monthVal ? 'Período: ' + monthText(monthVal) : 'Visão geral · todos os meses'),
    metric('Entradas no filtro', totalIn, 'Receitas encontradas'),
    metric('Saídas no filtro', totalOut, 'Despesas + faturas pagas'),
    metric('Saldo líquido', net, 'Entradas − Saídas')
  );
  // Adjust first card to show count cleanly (not R$)
  summaryEl.firstChild.querySelector('strong').textContent = String(entries.length);

  const hasFilters = Boolean(monthVal || selectedCat || selectedAcc || typeVal || statusVal || personVal || query);
  $('#entries-clear-filters').hidden = !hasFilters;

  const root = $('#entry-rows');
  root.replaceChildren();
  const pageCount = Math.max(1, Math.ceil(entries.length / 50));
  entriesPage = Math.min(entriesPage, pageCount - 1);

  for (const e of entries.slice(entriesPage * 50, (entriesPage + 1) * 50)) {
    const tr = el('tr');
    const description = el('td');
    description.append(
      el('b', e.description),
      el('small', personName(doc, e.person_id) + ' · ' + (
        e.type === 'transfer' ? 'Transferência entre contas' :
        e.type === 'card_payment' ? 'Pagamento de fatura · não duplica gastos' :
        e.category || 'Outros'
      ))
    );

    const account = el('td', accountName(e.account_id));
    if (e.type === 'transfer') account.append(el('small', '→ ' + accountName(e.destination_id)));

    const valCell = el('td', (e.type === 'income' ? '+ ' : e.type === 'transfer' ? '⇄ ' : '− ') + money(e.amount_cents));
    valCell.className = e.type === 'income' ? 'amount-pos' : e.type === 'transfer' ? 'amount-neutral' : 'amount-neg';

    const status = el('td');
    status.append(el('span', e.status === 'paid' ? 'Realizado' : 'Previsto', 'pill' + (e.status === 'paid' ? ' done' : '')));

    const actions = el('td');
    if (e.status === 'planned') actions.append(button('Confirmar', () => settle({ ...e, source: 'entry', source_id: e.id })));
    if (e.type !== 'card_payment') {
      actions.append(button('Duplicar', () => edit('entry', null, { ...e, id: null, date: today(), status: 'paid' })));
    }
    actions.append(button('Editar', () => edit('entry', e.id)), button('Excluir', () => remove('entries', e.id)));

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
  if (!entries.length) {
    empty($('#entry-empty'), 'Nenhum lançamento neste filtro', 'Limpe os filtros ou clique em "Todos (Geral)" para enxergar todo o histórico.');
  }
  markSensitive();
}
