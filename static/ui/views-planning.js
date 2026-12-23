function meter(pct, level, label) {
  const track = el('div', undefined, 'bar-track meter');
  const fill = el('div', undefined, 'bar-fill level-' + level);
  fill.style.width = (isPrivate() ? 0 : Math.max(0, Math.min(100, pct))) + '%';
  track.append(fill);
  track.setAttribute('role', 'meter');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  if (!isPrivate()) track.setAttribute('aria-valuenow', String(Math.round(Math.min(100, pct))));
  track.setAttribute('aria-label', label);
  return track;
}

function renderDebts() {
  const root = $('#debt-cards');
  root.replaceChildren();
  if (!doc.debts.length) {
    empty(root, 'Organize o que falta pagar', 'Adicione um empréstimo ou acordo. As parcelas entram na projeção e na agenda.');
    return;
  }
  for (const d of doc.debts) {
    const info = debtInfo(doc, d);
    const card = el('article', undefined, 'account-card debt-card');
    const head = el('div', undefined, 'panel-heading');
    head.append(el('h3', d.name), el('span', info.remaining ? `${Math.round(info.pct)}% quitado` : 'Quitada ✓', 'pill' + (info.remaining ? '' : ' done')));
    card.append(head, el('p', info.remaining ? 'Falta pagar' : 'Dívida quitada'), el('div', money(info.remaining), 'amount'));
    card.append(meter(info.pct, info.remaining ? 'ok' : 'done', 'Quanto da dívida já foi pago'));
    const facts = el('div', undefined, 'facts');
    const fact = (label, value, cls = '') => { const f = el('div', undefined, cls); f.append(el('small', label), el('b', value)); facts.append(f); };
    fact('Pago até agora', `${money(info.paid)} de ${money(d.principal_cents)}`);
    fact('Parcela mensal', money(d.monthly_cents));
    if (info.remaining) {
      fact('Próximo vencimento', info.nextDue ? (info.overdueSince ? `Atrasado desde ${dateText(info.overdueSince)} (parcela de ${monthText(info.nextMonth)})` : `${dateText(info.nextDue)} · parcela de ${monthText(info.nextMonth)}`) : 'Pagamentos já agendados', info.overdueSince ? 'late' : '');
      fact('Parcelas restantes', info.neverEnds ? '—' : String(info.interestMonths ?? info.installmentsLeft));
      fact('Termina em', info.neverEnds ? 'Não termina: a parcela não cobre os juros' : info.payoff ? monthLongText(info.payoff.slice(0, 7)) + (d.interest_bp ? ' (estimado com juros)' : '') : '—', info.neverEnds ? 'late' : '');
      if (d.interest_bp) fact('Juros', `${amountText(d.interest_bp)}% ao mês${info.totalWithInterest ? ' · total estimado ' + money(info.totalWithInterest) : ''}`);
    }
    card.append(facts);
    if (info.payments.length) {
      const list = el('details', undefined, 'debt-payments');
      list.append(el('summary', `Pagamentos registrados (${info.payments.length})`));
      for (const e of [...info.payments].reverse()) {
        const line = el('div', undefined, 'report-line');
        line.append(el('span', `${dateText(e.date)} · parcela de ${monthText(e.installment_month)}${e.status === 'planned' ? ' · previsto' : ''}`), el('b', money(e.amount_cents)));
        line.append(button('Editar', () => edit('entry', e.id)));
        list.append(line);
      }
      card.append(list);
    }
    const actions = el('div', undefined, 'actions');
    if (info.remaining) {
      actions.append(button('Registrar pagamento', () => settle({
        source: 'debt', source_id: d.id, description: d.name, type: 'expense', category: 'Pagamento de dívida',
        amount_cents: Math.min(info.remaining, d.monthly_cents), date: today(), debt_month: info.nextMonth
      }), 'primary'));
    }
    actions.append(button('Editar', () => edit('debt', d.id)), button('Excluir', () => remove('debts', d.id), 'text-btn danger-text'));
    card.append(actions);
    root.append(card);
  }
}

function renderRules() {
  const root = $('#rules-list');
  root.replaceChildren();
  const active = doc.rules.filter(r => !r.end_date || r.end_date >= today());
  const ended = doc.rules.filter(r => r.end_date && r.end_date < today());
  if (!doc.rules.length) {
    empty(root, 'Aluguel, internet, salário…', 'Cadastre uma vez e veja o impacto nos próximos meses. Ou marque “Repetir todo mês” num lançamento.');
    return;
  }
  const line = r => {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    const next = ruleOccurrences(r, today(), addMonths(today(), 13)).find(w => !doc.entries.some(e => e.rule_id === r.id && e.scheduled_date === w));
    detail.append(el('b', r.name), el('small', [`todo dia ${ruleDay(r)}`, r.category, accountName(r.account_id), r.end_date ? 'até ' + dateText(r.end_date) : '', next ? 'próxima: ' + dateText(next) : 'sem próximas'].filter(Boolean).join(' · ')));
    row.append(categoryBadge(r.category, r.type), detail, el('strong', signedMoney((r.type === 'income' ? 1 : -1) * r.amount_cents), r.type === 'income' ? 'amount-pos' : 'amount-neg'));
    const actions = el('div', undefined, 'item-actions');
    actions.append(button('Editar', () => edit('rule', r.id)), button('Excluir', () => remove('rules', r.id), 'text-btn danger-text'));
    row.append(actions);
    return row;
  };
  for (const r of active) root.append(line(r));
  if (ended.length) {
    const box = el('details', undefined, 'ended-rules');
    box.append(el('summary', `Encerradas (${ended.length})`));
    for (const r of ended) box.append(line(r));
    root.append(box);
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
    empty(root, 'Dê um limite aos seus gastos', 'Defina quanto quer gastar em cada categoria neste mês.');
    return;
  }
  for (const row of rows) {
    const card = el('article', undefined, 'budget-card level-' + row.level);
    const heading = el('div', undefined, 'panel-heading');
    const title = el('h3');
    title.append(categoryBadge(row.category, 'expense'), document.createTextNode(' ' + row.category));
    const status = { ok: 'Dentro do limite', warn: 'Perto do limite', full: 'Limite atingido', over: 'Passou do limite' }[row.level];
    heading.append(title, el('span', status, 'pill level-' + row.level));
    const actions = el('div', undefined, 'actions');
    actions.append(button('Editar', () => edit('budget', row.id)), button('Excluir', () => remove('budgets', row.id), 'text-btn danger-text'));
    card.append(
      heading,
      el('p', `${money(row.spent)} de ${money(row.available)}${isPrivate() ? '' : ` (${Math.round(row.pct)}%)`}`),
      meter(row.pct, row.level, 'Uso do orçamento'),
      el('p', row.remaining >= 0 ? 'Ainda pode gastar: ' + money(row.remaining) : 'Passou em ' + money(-row.remaining), row.remaining < 0 ? 'negative' : ''),
      el('small', [row.carry ? `Inclui ${money(row.carry)} que sobrou do mês anterior` : '', row.rollover ? 'Sobra acumula para o próximo mês' : ''].filter(Boolean).join(' · '), 'note-inline'),
      actions
    );
    root.append(card);
  }
}

function copyPreviousBudgets() {
  const target = $('#budget-month').value || today().slice(0, 7);
  const source = shiftMonth(target, -1);
  const prev = (doc.budgets || []).filter(b => b.month === source);
  const existingCats = new Set((doc.budgets || []).filter(b => b.month === target).map(b => b.category));
  const toCopy = prev.filter(b => !existingCats.has(b.category));
  if (!toCopy.length) {
    notify(`Todas as categorias de ${monthText(source)} já estão em ${monthText(target)}.`);
    return;
  }
  change(() => {
    for (const b of toCopy) doc.budgets.push({ id: crypto.randomUUID(), month: target, category: b.category, limit_cents: b.limit_cents, rollover: Boolean(b.rollover) });
  });
  notify(`${toCopy.length} orçamento(s) copiado(s) de ${monthText(source)}.`);
}

// Histórico da meta: ver e corrigir o que foi guardado ou retirado.
function goalHistory(goal) {
  const box = el('details', undefined, 'debt-payments');
  box.append(el('summary', `Movimentos (${goal.contributions.length})`));
  for (const c of [...goal.contributions].sort((a, b) => b.date.localeCompare(a.date))) {
    const line = el('div', undefined, 'report-line');
    line.append(el('span', `${dateText(c.date)} · ${c.amount_cents > 0 ? 'guardado' : 'retirado'}`), el('b', signedMoney(c.amount_cents)), button('Excluir', () => removeGoalMove(goal.id, c.id), 'text-btn danger-text'));
    box.append(line);
  }
  return box;
}

async function removeGoalMove(goalId, moveId) {
  const move = doc.goals.find(g => g.id === goalId)?.contributions.find(c => c.id === moveId);
  if (!move || !await askConfirm(`Excluir o movimento de ${signedMoney(move.amount_cents)} em ${dateText(move.date)}?`, { title: 'Excluir movimento da meta', confirm: 'Excluir', danger: true })) return;
  try {
    change(() => {
      const goal = doc.goals.find(g => g.id === goalId);
      goal.contributions = goal.contributions.filter(c => c.id !== moveId);
    });
    notify('Movimento excluído. Use “Desfazer” se foi sem querer.');
  } catch (e) {
    notify(e.message, true);
  }
}

function renderGoals() {
  const root = $('#goal-list');
  root.replaceChildren();
  if (!doc.goals.length) {
    empty(root, 'Qual é o seu próximo objetivo?', 'Reserva de emergência, viagem, troca de celular… Crie uma meta e veja quanto guardar por mês.');
    return;
  }
  for (const g of doc.goals) {
    const info = goalInfo(g);
    const card = el('article', undefined, 'goal-card');
    card.style.setProperty('--goal-color', g.color || 'var(--accent)');
    const head = el('div', undefined, 'panel-heading');
    head.append(el('h3', g.name), el('span', info.done ? 'Concluída 🎉' : `${Math.round(info.pct)}%`, 'pill' + (info.done ? ' done' : '')));
    const ring = meter(info.pct, info.done ? 'done' : 'goal', 'Progresso da meta');
    const lines = [
      `${money(info.saved)} guardados de ${money(g.target_cents)}`,
      info.done ? 'Meta alcançada!' : `Faltam ${money(info.missing)}`
    ];
    let suggestion = '';
    if (!info.done && g.deadline) suggestion = info.late ? `O prazo (${dateText(g.deadline)}) já chegou. Faltam ${money(info.missing)}.` : `Para chegar até ${monthLongText(g.deadline.slice(0, 7))}: guarde ${money(info.monthly)} por mês: ${info.monthsLeft} ${info.monthsLeft === 1 ? 'aporte mensal' : 'aportes mensais'} (${info.monthsLeft === 1 ? monthText(info.firstMonth) : 'de ' + monthText(info.firstMonth) + ' a ' + monthText(info.lastMonth)}).`;
    else if (!info.done) suggestion = 'Sem prazo definido. Edite a meta e escolha uma data para ver quanto guardar por mês.';
    const actions = el('div', undefined, 'actions');
    if (!info.done) actions.append(button('Guardar dinheiro', () => edit('goalmove', null, { goal_id: g.id, direction: 'in', amount_cents: info.monthly || undefined }), 'primary'));
    if (info.saved > 0) actions.append(button('Retirar', () => edit('goalmove', null, { goal_id: g.id, direction: 'out' })));
    actions.append(button('Editar', () => edit('goal', g.id)), button('Excluir', () => remove('goals', g.id), 'text-btn danger-text'));
    card.append(head, el('div', money(info.saved), 'amount'), ring, el('p', lines.join(' · ')), el('p', suggestion, 'goal-suggestion' + (info.late ? ' negative' : '')), actions);
    if (g.contributions?.length) card.append(goalHistory(g));
    root.append(card);
  }
  const reserved = goalsReserved(doc);
  if (reserved) root.append(el('p', `Somando as metas, ${money(reserved)} do seu dinheiro está reservado. Esse valor continua nas suas contas; a meta só ajuda a não gastar sem querer.`, 'note full-row'));
}
