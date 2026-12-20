// Salvar o formulário do editor (todos os tipos de item).
function optionalCents(value) {
  const text = String(value || '').trim();
  return text ? cents(text) : null;
}

function setOptional(row, key, value) {
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) delete row[key];
  else row[key] = value;
}

// Avisos antes de salvar: orçamento estourado e limite do cartão.
async function confirmWarnings(kind, p, original) {
  const warnings = [];
  if ((kind === 'entry' || kind === 'settle') && (p.type || editing.defaults.type) === 'expense') {
    const amount = cents(p.amount);
    const status = kind === 'settle' || original?.debt_id ? 'paid' : p.status;
    if (status === 'paid' && p.date <= today() && p.category) {
      const month = p.date.slice(0, 7);
      const sameBefore = original && original.type === 'expense' && original.status === 'paid' && original.category === p.category && original.date.slice(0, 7) === month && original.date <= today() ? original.amount_cents : 0;
      const check = budgetCheck(doc, p.category, month, amount - sameBefore);
      if (check?.exceeds) warnings.push(`Esse gasto passa o orçamento de ${p.category} em ${monthText(month)}: fica ${money(check.after)} de ${money(check.available)} (${money(check.over)} acima).`);
    }
  }
  if (kind === 'purchase') {
    const total = cents(p.amount);
    const card = doc.cards.find(c => c.id === p.card_id);
    const sameCard = original && original.card_id === p.card_id ? original.amount_cents : 0;
    if (card?.limit_cents) {
      const usage = cardUsage(doc, card, total - sameCard);
      if (usage.used > card.limit_cents) warnings.push(`Com essa compra o cartão ${card.name} passa do limite: ${money(usage.used)} usados de ${money(card.limit_cents)}.`);
    }
    try {
      const first = purchaseParts({ group_id: 'x', amount_cents: total, installments: Number(p.installments), first_month: p.first_month })[0];
      const sameBefore = original && original.category === p.category ? (doc.purchases.find(x => x.group_id === original.group_id && x.invoice_month === first.invoice_month)?.amount_cents || 0) : 0;
      const check = budgetCheck(doc, p.category, first.invoice_month, first.amount_cents - sameBefore);
      if (check?.exceeds) warnings.push(`A parcela de ${monthText(first.invoice_month)} passa o orçamento de ${p.category}: fica ${money(check.after)} de ${money(check.available)}.`);
    } catch {}
  }
  if (!warnings.length) return true;
  return askConfirm(warnings.join(' ') + ' Salvar mesmo assim?', { title: '⚠️ Atenção', confirm: 'Salvar mesmo assim', cancel: 'Voltar e revisar' });
}

$('#editor-form').onsubmit = async e => {
  e.preventDefault();
  const p = Object.fromEntries(new FormData(e.currentTarget));
  const again = e.submitter?.dataset.another === 'true';
  const { kind, id, original, defaults } = editing;
  try {
    const split = ['entry', 'settle', 'purchase'].includes(kind) ? readSplit() : null;
    if (!await confirmWarnings(kind, p, original)) return;
    let message = 'Registrado.';
    change(() => {
      const collection = { account: 'accounts', entry: 'entries', debt: 'debts', rule: 'rules', settle: 'entries', card: 'cards', person: 'people', budget: 'budgets', category: 'categories', goal: 'goals', settlement: 'settlements' }[kind];
      let row = { ...original, id: id || crypto.randomUUID() };
      if (kind === 'budget') Object.assign(row, { month: p.month, category: p.category, limit_cents: cents(p.limit), rollover: p.rollover === 'on' });
      if (kind === 'person') Object.assign(row, { name: p.name.trim(), color: p.color });
      if (kind === 'category') {
        const name = p.name.trim();
        const type = original && categoryUsage(original) ? original.type : p.type;
        if (original && original.name !== name) renameCategoryRefs(original, name);
        Object.assign(row, { name, type, icon: p.icon || '•', color: p.color });
      }
      if (kind === 'account') Object.assign(row, { name: p.name.trim(), person_id: p.person_id, owner: personName(doc, p.person_id), kind: p.kind, balance_cents: cents(p.balance), balance_date: p.balance_date });
      if (kind === 'card') {
        Object.assign(row, { name: p.name.trim(), person_id: p.person_id, owner: personName(doc, p.person_id), last_four: p.last_four.trim(), opening_debt_cents: cents(p.opening_debt), opening_month: p.opening_month, closing_day: Number(p.closing_day), due_day: Number(p.due_day), payment_account_id: p.payment_account_id || null });
        const limit = optionalCents(p.limit);
        if (limit !== null && limit < 0) throw Error('O limite não pode ser negativo.');
        setOptional(row, 'limit_cents', limit);
      }
      if (kind === 'purchase') {
        const group = id || crypto.randomUUID();
        const parts = purchaseParts({
          group_id: group, description: p.description.trim(), person_id: p.person_id, card_id: p.card_id, category: p.category,
          date: p.date, amount_cents: cents(p.amount), installments: Number(p.installments), first_month: p.first_month,
          note: (p.note || '').trim(), tags: parseTags(p.tags), split_people: split
        });
        doc.purchases = doc.purchases.filter(x => x.group_id !== group).concat(parts);
        selectedCardId = p.card_id;
        return;
      }
      if (kind === 'debt') {
        const principal = cents(p.principal);
        const paid = doc.entries.filter(e => e.debt_id === id).reduce((s, e) => s + e.amount_cents, 0);
        if (principal < paid) throw Error('O valor não pode ser menor que os pagamentos já registrados.');
        Object.assign(row, { name: p.name.trim(), principal_cents: principal, monthly_cents: cents(p.monthly), due_date: p.due_date });
        const interest = optionalCents(p.interest);
        if (interest !== null && (interest < 0 || interest > 100000)) throw Error('Informe os juros ao mês entre 0 e 1000%.');
        setOptional(row, 'interest_bp', interest || null);
      }
      if (kind === 'rule') {
        const changes = { name: p.name.trim(), person_id: p.person_id, type: p.type, amount_cents: cents(p.amount), category: p.category, account_id: p.account_id, end_date: p.end_date || null };
        if (defaults.split_from) {
          splitRule(doc, id, defaults.split_from, changes, crypto.randomUUID());
          message = `Alterado a partir de ${dateText(defaults.split_from)}.`;
          return;
        }
        Object.assign(row, changes, { start_date: p.start_date });
        if (original && p.start_date !== original.start_date) delete row.day;
        if (original) {
          // Ocorrências já registradas que não batem mais com a regra viram lançamentos avulsos.
          for (const e of doc.entries) if (e.rule_id === row.id && (e.type !== row.type || e.scheduled_date < row.start_date || (row.end_date && e.scheduled_date > row.end_date) || e.scheduled_date !== monthDate(e.scheduled_date.slice(0, 7), ruleDay(row)))) { delete e.rule_id; delete e.scheduled_date; }
          row.skip = (row.skip || []).filter(s => s >= row.start_date);
        }
      }
      if (kind === 'goal') {
        Object.assign(row, { name: p.name.trim(), target_cents: cents(p.target), deadline: p.deadline || null, color: p.color, contributions: original?.contributions || [] });
        const saved = optionalCents(p.saved);
        if (!original && saved) row.contributions = [{ id: crypto.randomUUID(), date: today(), amount_cents: saved }];
      }
      if (kind === 'goalmove') {
        const goal = doc.goals.find(g => g.id === defaults.goal_id);
        const amount = cents(p.amount);
        if (amount <= 0) throw Error('Informe um valor maior que zero.');
        goal.contributions = [...(goal.contributions || []), { id: crypto.randomUUID(), date: p.date, amount_cents: defaults.direction === 'out' ? -amount : amount }];
        message = defaults.direction === 'out' ? 'Retirada registrada.' : 'Valor guardado na meta.';
        return;
      }
      if (kind === 'settlement') {
        if (p.from_id === p.to_id) throw Error('Escolha duas pessoas diferentes.');
        Object.assign(row, { from_id: p.from_id, to_id: p.to_id, amount_cents: cents(p.amount), date: p.date });
        setOptional(row, 'note', (p.note || '').trim());
      }
      if (kind === 'entry' || kind === 'settle') {
        const type = defaults.source === 'invoice' || original?.type === 'card_payment' ? 'card_payment' : kind === 'settle' ? (defaults.type || 'expense') : p.type;
        const debtPayment = defaults.source === 'debt' || Boolean(original?.debt_id);
        Object.assign(row, {
          description: p.description.trim(),
          person_id: p.person_id,
          amount_cents: cents(p.amount),
          type,
          category: type === 'transfer' ? '' : type === 'card_payment' ? 'Fatura de cartão' : p.category,
          account_id: p.account_id,
          destination_id: type === 'transfer' ? p.destination_id : null,
          date: p.date,
          status: kind === 'settle' || type === 'card_payment' || debtPayment ? 'paid' : p.status
        });
        setOptional(row, 'note', (p.note || '').trim());
        setOptional(row, 'tags', parseTags(p.tags));
        setOptional(row, 'split_people', type === 'expense' ? split : null);
        if (kind === 'entry' && defaults.rule_id && !id) {
          row.rule_id = defaults.rule_id;
          row.scheduled_date = defaults.scheduled_date;
        }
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
        if (row.debt_id && (row.type !== 'expense' || row.status !== 'paid')) throw Error('Pagamento de dívida deve ser uma saída que já aconteceu.');
        if (kind === 'entry' && !id && p.repeat === 'monthly' && (type === 'income' || type === 'expense')) {
          // Recorrência única: "repetir todo mês" cria a mesma conta que se repete do Planejar.
          const rule = { id: crypto.randomUUID(), name: row.description, type, amount_cents: row.amount_cents, category: row.category, account_id: row.account_id, person_id: row.person_id, start_date: row.date, end_date: p.repeat_until || null };
          setOptional(rule, 'note', row.note);
          setOptional(rule, 'tags', row.tags);
          doc.rules.push(rule);
          message = 'Registrado. Vai se repetir todo mês' + (rule.end_date ? ' até ' + dateText(rule.end_date) : '') + ' (veja em Planejar).';
          if (row.status !== 'paid') return;
          row.rule_id = rule.id;
          row.scheduled_date = row.date;
        }
      }
      const index = doc[collection].findIndex(x => x.id === row.id);
      if (index >= 0) doc[collection][index] = row;
      else doc[collection].push(row);
    });
    $('#editor').close();
    notify(message);
    onboardingAfterEditor(kind);
    if (again && (kind === 'entry' || kind === 'purchase')) {
      edit(kind, null, kind === 'purchase' ? { card_id: p.card_id, category: p.category } : { type: p.type, status: p.status, category: p.category, account_id: p.account_id });
    }
  } catch (error) {
    $('#form-error').textContent = error.message;
  }
};
