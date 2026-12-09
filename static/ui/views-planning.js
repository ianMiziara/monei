function renderDebts() {
  const root = $('#debt-cards');
  root.replaceChildren();
  if (!doc.debts.length) {
    empty(root, 'Organize o que falta pagar', 'Adicione uma dívida e ela também aparecerá na projeção de gastos futuros.');
    return;
  }
  for (const d of doc.debts) {
    const remaining = debtRemaining(doc, d);
    const card = el('article', undefined, 'account-card');
    card.append(
      el('h3', d.name),
      el('p', remaining ? 'Saldo devedor restante' : 'Dívida quitada'),
      el('div', money(remaining), 'amount'),
      el('p', `${money(d.monthly_cents)} / mês · próximo vencimento ${dateText(d.due_date)}`)
    );
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = ((d.principal_cents - remaining) / d.principal_cents * 100) + '%';
    track.append(fill);
    card.append(track);
    const actions = el('div', undefined, 'actions');
    if (remaining) {
      actions.append(button('Registrar pagamento', () => settle({
        source: 'debt',
        source_id: d.id,
        description: d.name,
        type: 'expense',
        category: 'Pagamento de dívida',
        amount_cents: Math.min(remaining, d.monthly_cents),
        date: today()
      })));
    }
    actions.append(button('Editar', () => edit('debt', d.id)), button('Remover', () => remove('debts', d.id)));
    card.append(actions);
    root.append(card);
  }
}

function renderRules() {
  const root = $('#rules-list');
  root.replaceChildren();
  if (!doc.rules.length) {
    empty(root, 'Aluguel, internet, salário…', 'Cadastre os valores mensais uma vez e veja o impacto nos próximos meses.');
    return;
  }
  for (const r of doc.rules) {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    detail.append(el('b', r.name), el('small', `${r.category} · dia ${Number(r.start_date.slice(8))} · ${accountName(r.account_id)}`));
    row.append(
      el('div', r.type === 'income' ? '↙' : '↗', 'icon'),
      detail,
      el('strong', money(r.amount_cents)),
      button('Editar', () => edit('rule', r.id)),
      button('Excluir', () => remove('rules', r.id))
    );
    root.append(row);
  }
}

function renderBudgets() {
  const input = $('#budget-month');
  if (!input.value) input.value = today().slice(0, 7);
  const root = $('#budget-list');
  const rows = budgetSummary(doc, input.value);
  const prevMonth = shiftMonth(input.value, -1);
  const prevBudgets = (doc.budgets || []).filter(b => b.month === prevMonth);
  const copyBtn = $('#copy-budgets-btn');
  if (copyBtn) {
    copyBtn.hidden = !prevBudgets.length;
    copyBtn.textContent = `Copiar de ${monthText(prevMonth)}`;
  }

  root.replaceChildren();
  if (!rows.length) {
    empty(root, 'Dê um limite aos seus gastos', 'Defina quanto quer gastar em cada categoria. Débito e parcelas do mês atualizam o orçamento; pagar a fatura não conta duas vezes.');
    return;
  }
  for (const row of rows) {
    const card = el('article', undefined, 'budget-card');
    const heading = el('div', undefined, 'panel-heading');
    heading.append(
      el('h3', row.category),
      el('span', row.remaining < 0 ? 'Acima do limite' : row.spent >= row.limit_cents * 0.8 ? 'Perto do limite' : 'Dentro do limite', 'pill' + (row.remaining < 0 ? ' negative' : ''))
    );
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = Math.min(100, row.spent / row.limit_cents * 100) + '%';
    if (row.remaining < 0) fill.style.background = 'var(--red)';
    track.append(fill);
    const actions = el('div', undefined, 'actions');
    actions.append(button('Editar', () => edit('budget', row.id)), button('Remover', () => remove('budgets', row.id)));
    card.append(
      heading,
      el('p', money(row.spent) + ' de ' + money(row.limit_cents)),
      track,
      el('p', row.remaining >= 0 ? 'Ainda disponível: ' + money(row.remaining) : 'Excedeu em ' + money(-row.remaining), row.remaining < 0 ? 'negative' : ''),
      actions
    );
    root.append(card);
  }
  markSensitive();
}

function copyPreviousBudgets() {
  const target = $('#budget-month').value || today().slice(0, 7);
  const source = shiftMonth(target, -1);
  const prev = (doc.budgets || []).filter(b => b.month === source);
  const existingCats = new Set((doc.budgets || []).filter(b => b.month === target).map(b => b.category));
  const toCopy = prev.filter(b => !existingCats.has(b.category));
  if (!toCopy.length) {
    notify(`Todas as categorias de ${monthText(source)} já estão cadastradas em ${monthText(target)}.`);
    return;
  }
  change(() => {
    for (const b of toCopy) {
      doc.budgets.push({ id: crypto.randomUUID(), month: target, category: b.category, limit_cents: b.limit_cents });
    }
  });
  notify(`${toCopy.length} orçamento(s) copiado(s) de ${monthText(source)}.`);
}

function renderReport() {
  const month = $('#report-month').value;
  const person = $('#report-person').value;
  const r = report(doc, month, person);
  const prevR = report(doc, shiftMonth(month, -1), person);
  const next = addMonths(month + '-01', 1);
  const end = new Date(new Date(next + 'T12:00:00').getTime() - 86400000).toISOString().slice(0, 10);

  $('#print-period').textContent = monthText(month) + ' · gerado em ' + dateText(today());
  let expenseCompare = '';
  if (prevR.expense > 0) {
    const diff = r.expense - prevR.expense;
    expenseCompare = diff === 0 ? 'igual ao mês anterior' : `${diff > 0 ? '+' : '−'}${money(Math.abs(diff))} vs mês anterior`;
  }

  $('#report-metrics').replaceChildren(
    metric('Receitas realizadas', r.income, monthText(month)),
    metric('Gastos do mês', r.expense, 'Saídas diretas + parcelas', false, expenseCompare),
    metric('Resultado do mês', r.result, 'Receitas menos despesas'),
    metric(person ? 'Saldo das contas desta pessoa' : 'Saldo ao fim do mês',
      person ? doc.accounts.filter(a => a.person_id === person).reduce((sum, a) => sum + balance(doc, a, end), 0) : total(doc, end),
      'Saldos das contas')
  );

  drawCategories($('#report-categories'), r);
  $('#report-people-panel').hidden = doc.people.length < 2;
  personSpending($('#report-people'), r.byPerson);

  $('#report-summary').replaceChildren();
  for (const [label, value] of [
    ['Entradas', money(r.income)],
    ['Saídas', money(r.expense)],
    ['Resultado', money(r.result)],
    ['Faturas pagas (já saíram do banco)', money(r.cardPayments)],
    ['Maior categoria', r.categories[0]?.[0] || '—'],
    ['Lançamentos realizados', String(r.entries.length)],
    ['Maior gasto', money(Math.max(0, ...r.entries.filter(e => e.type === 'expense').map(e => e.amount_cents)))]
  ]) {
    const line = el('div', undefined, 'report-line');
    line.append(el('span', label), el('b', value));
    $('#report-summary').append(line);
  }

  const query = ($('#report-search')?.value || '').trim().toLocaleLowerCase('pt-BR');
  const filteredEntries = r.entries
    .filter(e => !query || e.description.toLocaleLowerCase('pt-BR').includes(query) || (e.category || '').toLocaleLowerCase('pt-BR').includes(query))
    .sort((a, b) => a.date.localeCompare(b.date));

  $('#report-rows').replaceChildren();
  for (const e of filteredEntries) {
    const tr = el('tr');
    for (const text of [
      dateText(e.date),
      e.description + ' · ' + personName(doc, e.person_id),
      e.category || '—',
      e.credit ? 'Compra no cartão' : e.type === 'card_payment' ? 'Pagamento de fatura' : e.type === 'income' ? 'Receita' : e.type === 'expense' ? 'Despesa' : 'Transferência',
      money(e.amount_cents)
    ]) tr.append(el('td', text));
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
    empty(container, 'Nenhum gasto neste período', 'Os gastos ficam atribuídos a quem você selecionar no lançamento.');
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
    bar.style.width = amount / max * 100 + '%';
    bar.style.background = person?.color || 'var(--green)';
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
    const card = el('article', undefined, 'person-card');
    const avatar = el('div', person.name.slice(0, 2).toUpperCase(), 'avatar large');
    avatar.style.setProperty('--person-color', person.color);
    const info = el('div');
    info.append(
      el('h3', person.name),
      el('p', `${doc.accounts.filter(a => a.person_id === person.id).length} conta(s) · ${doc.cards.filter(c => c.person_id === person.id).length} cartão(ões)`)
    );
    const amount = r.byPerson.find(p => p[0] === person.id)?.[1] || 0;
    const actions = el('div', undefined, 'actions');
    actions.append(
      button('Editar', () => edit('person', person.id)),
      button('Ver gastos', () => {
        $('#report-person').value = person.id;
        $('#report-month').value = $('#overview-month').value;
        view('reports');
        render();
      }),
      button('Remover', () => remove('people', person.id))
    );
    card.append(avatar, info, el('strong', money(amount), 'person-total'), el('small', 'Gastos em ' + monthText(month)), actions);
    root.append(card);
  }
  $('#household-mode').textContent = doc.people.length === 1
    ? 'Modo individual: só seu perfil. Não é preciso cadastrar mais ninguém.'
    : `Modo casa: ${doc.people.length} pessoas. Os gastos são atribuídos à pessoa escolhida.`;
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
