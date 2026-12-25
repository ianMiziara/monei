function entryTitle(e) {
  if (e.type === 'card_payment') return `Pagamento da fatura ${doc.cards.find(c => c.id === e.card_id)?.name || ''} (${monthText(e.invoice_month)})`;
  if (e.credit) return e.description + (e.installments > 1 ? ` (${e.installment}/${e.installments})` : '');
  return e.description;
}

function entryKind(e) {
  return e.credit ? 'Compra no cartão' : e.type === 'card_payment' ? 'Pagamento de fatura' : e.type === 'income' ? 'Entrada' : e.type === 'expense' ? 'Saída' : 'Transferência';
}

function renderReport() {
  const month = $('#report-month').value;
  const person = $('#report-person').value;
  const r = report(doc, month, person);
  const prevR = report(doc, shiftMonth(month, -1), person);
  const end = addDays(shiftMonth(month, 1) + '-01', -1);
  $('#print-period').textContent = monthLongText(month) + ' · gerado em ' + dateText(today());

  const compare = (now, before) => {
    if (isPrivate() || (!before && !now)) return '';
    if (!before) return 'o mês anterior estava zerado';
    const pct = Math.round((now - before) / before * 100);
    return pct ? moreOrLess(pct) + ' que no mês anterior' : 'igual ao mês anterior';
  };
  const accounts = person ? doc.accounts.filter(a => a.person_id === person) : doc.accounts;
  const endTotal = accounts.reduce((s, a) => s + balance(doc, a, end), 0);
  const endFree = accounts.filter(a => a.kind !== 'benefit').reduce((s, a) => s + balance(doc, a, end), 0);
  $('#report-metrics').replaceChildren(
    metric('Entradas', r.income, 'dinheiro que entrou', compare(r.income, prevR.income), true),
    metric('Saídas', -r.expense, 'gastos e parcelas do cartão', compare(r.expense, prevR.expense), true),
    metric('Resultado do mês', r.result, r.result >= 0 ? 'sobrou dinheiro' : 'gastou mais do que entrou', '', true),
    metric('Saldo no fim do mês', endTotal, `todas as contas em ${shortDate(end)}, com VR`),
    metric('Dinheiro livre no fim do mês', endFree, 'mesmo saldo, sem o VR')
  );

  // Comparativo mês a mês
  const rows = monthlyComparison(doc, month, 6, person);
  const compareRoot = $('#report-compare');
  compareRoot.replaceChildren();
  if (rows.every(x => !x.income && !x.expense)) {
    empty(compareRoot, 'Ainda sem histórico', 'Quando houver lançamentos em mais de um mês, o comparativo aparece aqui.');
  } else {
    const t = el('table', undefined, 'stack compare-table');
    const head = el('thead'), headRow = el('tr'), body = el('tbody');
    for (const [h, cls] of [['Mês'], ['Entradas', 'num'], ['Saídas', 'num'], ['Resultado', 'num'], ['Variação das saídas', 'num'], ['', 'mini-bars']]) headRow.append(el('th', h, cls));
    head.append(headRow);
    const max = Math.max(1, ...rows.map(x => Math.max(x.income, x.expense)));
    for (const x of rows) {
      const tr = el('tr', undefined, x.month === month ? 'current' : '');
      // Com mês anterior zerado não existe porcentagem: mostra a diferença em reais (ex.: +R$ 330).
      const change = x.expenseChange;
      const diff = x.expenseDiff;
      const changeText = change !== null ? percentText(change) : diff ? signedMoney(diff) : '—';
      const changeTone = change !== null ? change : diff || 0;
      const bars = cell(undefined, 'mini-bars c-hide');
      if (!isPrivate()) {
        for (const [kind, value] of [['in', x.income], ['out', x.expense]]) {
          const bar = el('span', '', 'mini ' + kind);
          bar.style.width = (value / max * 100) + '%';
          bars.append(bar);
        }
      }
      tr.append(
        cell(monthLongText(x.month), 'c-main'),
        cell(signedMoney(x.income), 'num c-hide' + (x.income ? ' amount-pos' : ' amount-neutral')),
        cell(signedMoney(-x.expense), 'num c-hide'),
        cell(signedMoney(x.result), 'num c-val strong' + (x.result < 0 ? ' negative' : '')),
        cell(changeText, 'num c-hide ' + (changeTone < 0 ? 'amount-pos' : changeTone ? '' : 'amount-neutral')),
        bars,
        cell(`entraram ${money(x.income)}, saíram ${money(x.expense)}${changeTone ? ` (${changeText})` : ''}`, 'c-wide phone-only')
      );
      body.append(tr);
    }
    t.append(head, body);
    compareRoot.append(t, el('p', 'Barra verde: entradas. Barra cinza: saídas.', 'note bars-note'));
  }

  drawCategories($('#report-categories'), r);
  $('#report-people-panel').hidden = doc.people.length < 2;
  personSpending($('#report-people'), r.byPerson);

  $('#report-summary').replaceChildren();
  const biggest = r.entries.filter(e => e.type === 'expense').sort((a, b) => b.amount_cents - a.amount_cents)[0];
  for (const [label, value] of [
    ['Entradas', signedMoney(r.income)],
    ['Saídas (gastos e parcelas)', signedMoney(-r.expense)],
    ['Resultado', signedMoney(r.result)],
    ['Faturas pagas (as compras já contam nas saídas)', money(r.cardPayments)],
    ['Maior categoria', r.categories[0]?.[0] || '—'],
    ['Maior gasto', biggest ? `${entryTitle(biggest)}, ${money(biggest.amount_cents)}` : '—'],
    ['Lançamentos no mês', String(r.entries.length)]
  ]) {
    const line = el('div', undefined, 'report-line');
    line.append(el('span', label), el('b', value));
    $('#report-summary').append(line);
  }

  const query = ($('#report-search')?.value || '').trim().toLocaleLowerCase('pt-BR');
  const filteredEntries = r.entries
    .filter(e => !query || e.description.toLocaleLowerCase('pt-BR').includes(query) || (e.category || '').toLocaleLowerCase('pt-BR').includes(query))
    .sort((a, b) => a.date.localeCompare(b.date));
  const household = doc.people.length > 1;
  $$('.col-person').forEach(c => c.hidden = !household);
  $('#report-rows').replaceChildren();
  for (const e of filteredEntries) {
    const tr = el('tr');
    const sign = e.type === 'income' ? 1 : e.type === 'transfer' ? 0 : -1;
    const who = e.split_people?.length > 1 ? 'dividido entre ' + e.split_people.map(id => personName(doc, id)).join(' e ') : personName(doc, e.person_id);
    const main = cell(undefined, 'c-main');
    main.append(el('b', entryTitle(e)), el('small', [e.category, household && who].filter(Boolean).join(', ') || entryKind(e), 'phone-only'));
    tr.append(cell(dateText(e.date), 'c-date'), main);
    if (household) tr.append(cell(who, 'c-hide'));
    tr.append(
      cell(e.type === 'income' || e.type === 'expense' ? e.category || '—' : '—', 'c-hide'),
      cell(entryKind(e), 'c-hide'),
      cell(sign === 0 ? money(e.amount_cents) : signedMoney(sign * e.amount_cents), 'num c-val strong ' + (sign > 0 ? 'amount-pos' : sign < 0 ? '' : 'amount-neutral'))
    );
    $('#report-rows').append(tr);
  }
}

function renderPeopleFilters() {
  for (const selector of ['#person-filter', '#report-person']) {
    const select = $(selector);
    const selected = select.value;
    select.replaceChildren(new Option('Todas as pessoas', ''));
    for (const person of doc.people) select.append(new Option(person.name, person.id));
    select.value = selected;
    select.hidden = doc.people.length === 1;
    if (selector === '#person-filter') select.parentElement.hidden = doc.people.length === 1;
  }
}

function personSpending(container, rows) {
  container.replaceChildren();
  if (!rows.length) {
    empty(container, 'Nenhum gasto neste período', 'Cada gasto conta para a pessoa escolhida no lançamento (ou é dividido).');
    return;
  }
  const max = Math.max(...rows.map(r => r[1]));
  for (const [id, amount] of rows) {
    const person = doc.people.find(p => p.id === id);
    const row = el('div', undefined, 'person-spend');
    const avatar = el('span', person?.name.slice(0, 2).toUpperCase() || '?', 'avatar');
    avatar.style.setProperty('--person-color', person?.color || '#3c9274');
    const content = el('div', undefined, 'person-spend-detail');
    const line = el('div', undefined, 'category-top');
    line.append(el('span', personName(doc, id)), el('b', money(amount)));
    const track = el('div', undefined, 'bar-track');
    const bar = el('div', undefined, 'bar-fill');
    bar.style.width = isPrivate() ? '0%' : amount / max * 100 + '%';
    bar.style.background = person?.color || 'var(--accent)';
    track.append(bar);
    content.append(line, track);
    row.append(avatar, content);
    container.append(row);
  }
}

function renderPeople() {
  const root = $('#people-cards');
  root.replaceChildren();
  const month = $('#overview-month').value;
  const r = report(doc, month);
  for (const person of doc.people) {
    const row = el('div', undefined, 'item');
    const avatar = el('div', person.name.slice(0, 2).toUpperCase(), 'avatar');
    avatar.style.setProperty('--person-color', person.color);
    const accounts = doc.accounts.filter(a => a.person_id === person.id).length, cards = doc.cards.filter(c => c.person_id === person.id).length;
    const detail = el('div', undefined, 'detail');
    detail.append(el('b', person.name), el('small', `${accounts} ${accounts === 1 ? 'conta' : 'contas'}, ${cards} ${cards === 1 ? 'cartão' : 'cartões'}`));
    const amount = r.byPerson.find(p => p[0] === person.id)?.[1] || 0;
    const value = el('div', undefined, 'num person-value');
    value.append(el('strong', money(amount), 'big'), el('small', 'em ' + monthText(month), 'note-inline'));
    row.append(avatar, detail, value, moreMenu(person.name, [
      ['Ver gastos', () => {
        $('#report-person').value = person.id;
        $('#report-month').value = $('#overview-month').value;
        view('reports');
        render();
      }],
      ['Editar', () => edit('person', person.id)],
      ['Excluir', () => remove('people', person.id), 'danger-text']
    ]));
    root.append(row);
  }
  $('#household-mode').textContent = doc.people.length === 1
    ? 'Modo individual: só o seu perfil. Não precisa cadastrar mais ninguém.'
    : `Modo casa: ${doc.people.length} pessoas. Cada lançamento diz para quem foi o gasto e pode ser dividido.`;

  const panel = $('#household-panel');
  panel.hidden = doc.people.length < 2;
  if (panel.hidden) return;
  const balancesRoot = $('#household-balances');
  balancesRoot.replaceChildren();
  const pairs = householdBalances(doc);
  if (!pairs.length) empty(balancesRoot, 'Tudo acertado', 'Ninguém deve nada para ninguém pelos lançamentos registrados.');
  for (const pair of pairs) {
    const row = el('div', undefined, 'item pair-row');
    const detail = el('div', undefined, 'detail');
    detail.append(el('b', `${personName(doc, pair.from)} deve para ${personName(doc, pair.to)}`), el('small', 'já descontados os acertos'));
    row.append(detail, el('strong', money(pair.amount)), button('Registrar acerto', () => edit('settlement', null, { from_id: pair.from, to_id: pair.to, amount_cents: pair.amount }), 'quiet small'));
    balancesRoot.append(row);
  }
  const list = $('#settlement-list');
  list.replaceChildren();
  const settlements = [...doc.settlements].sort((a, b) => b.date.localeCompare(a.date));
  if (!settlements.length) list.append(el('p', 'Nenhum acerto registrado ainda.', 'note'));
  for (const s of settlements.slice(0, 20)) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', `${dateText(s.date)}, ${personName(doc, s.from_id)} pagou ${personName(doc, s.to_id)}${s.note ? ' (' + s.note + ')' : ''}`), el('b', money(s.amount_cents)));
    row.append(button('Excluir', () => remove('settlements', s.id), 'text-btn danger-text'));
    list.append(row);
  }
}

function renderCategories() {
  for (const type of ['expense', 'income']) {
    const root = $('#category-' + type);
    root.replaceChildren();
    for (const c of categoriesOf(doc, type)) {
      const row = el('div', undefined, 'item');
      const detail = el('div', undefined, 'detail');
      const used = categoryUsage(c);
      detail.append(el('b', c.name), el('small', used ? `usada ${used} ${used === 1 ? 'vez' : 'vezes'}` : 'ainda sem uso'));
      row.append(categoryBadge(c.name, type), detail, button('Editar', () => edit('category', c.id)), moreMenu(c.name, [
        ['Excluir', () => remove('categories', c.id), 'danger-text']
      ]));
      root.append(row);
    }
    root.append(button('Nova categoria de ' + (type === 'income' ? 'entrada' : 'saída'), () => edit('category', null, { type }), 'text-btn'));
  }
}

function renderPreferences() {
  const root = $('#theme-options');
  if (!root.children.length) {
    for (const [id, name, description] of THEMES) {
      const option = button('', () => chooseTheme(id), 'theme-option');
      option.dataset.themeChoice = id;
      const preview = el('span', undefined, 'theme-preview ' + id);
      preview.append(el('i'), el('i'), el('i'));
      option.append(preview, el('b', name), el('small', description));
      root.append(option);
    }
  }
  const chosen = document.documentElement.dataset.themeChoice || 'light';
  $$('button[data-theme-choice]').forEach(b => b.classList.toggle('selected', b.dataset.themeChoice === chosen));
  applyPreferences();
}
