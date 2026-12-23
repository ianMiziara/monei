const OPTIONAL_FIELDS = ['institution', 'end_date', 'last_four', 'note', 'tags', 'limit', 'interest', 'deadline', 'saved', 'repeat_until', 'payment_account_id', 'icon'];
const ICONS = ['•', '🏠', '🛒', '🍽️', '🚌', '🚗', '⛽', '💊', '🎉', '📺', '📚', '🛍️', '✈️', '💳', '👶', '🐶', '🎁', '💡', '📱', '💼', '✨', '↩️', '🏦', '💰', '🧾', '🏋️', '☕', '🍺', '🎮', '🔧'];

function field(name, label, type = 'text', value = '', options = null, full = false) {
  const box = el('label', label, full ? 'full' : '');
  let input;
  if (options) {
    input = el('select');
    for (const [v, text] of options) input.append(new Option(text, v));
    input.value = value ?? '';
  } else if (type === 'textarea') {
    input = el('textarea');
    input.rows = 2;
    input.value = value ?? '';
    input.maxLength = 1000;
  } else {
    input = el('input');
    input.type = type;
    if (type === 'checkbox') input.checked = Boolean(value);
    else input.value = value ?? '';
  }
  input.name = name;
  input.required = type !== 'checkbox' && !OPTIONAL_FIELDS.includes(name);
  if (['amount', 'balance', 'principal', 'monthly', 'opening_debt', 'limit', 'target', 'saved', 'interest'].includes(name)) {
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
  }
  if (type === 'text') input.maxLength = 200;
  if (type === 'checkbox') box.className = 'check-line' + (full ? ' full' : '');
  box.append(input);
  $('#fields').append(box);
  return input;
}

function hint(text, cls = 'note full') {
  const p = el('p', text, cls);
  $('#fields').append(p);
  return p;
}

function amountText(n) {
  if (n === undefined || n === null) return '';
  const value = BigInt(Math.abs(n || 0));
  return (n < 0 ? '-' : '') + (value / 100n).toString() + ',' + (value % 100n).toString().padStart(2, '0');
}

function accountOptions(cashOnly = false, optional = false, placeholder = '') {
  return [
    ['', placeholder || (optional ? 'Escolher só na hora de pagar' : cashOnly ? 'Escolha a conta ou o dinheiro vivo' : 'Escolha a conta')],
    ...doc.accounts
      .filter(a => !cashOnly || a.kind !== 'benefit')
      .map(a => [a.id, `${a.name}${doc.people.length > 1 ? ' · ' + a.owner : ''} · ${money(balance(doc, a))}${a.kind === 'benefit' ? ' (VR)' : a.kind === 'cash' ? ' (dinheiro vivo)' : ''}`])
  ];
}

function personOptions(placeholder = 'Escolha a pessoa') {
  return [['', placeholder], ...doc.people.map(p => [p.id, p.name])];
}

function personField(label, value) {
  if (doc.people.length === 1) {
    const input = el('input');
    input.type = 'hidden';
    input.name = 'person_id';
    input.value = doc.people[0].id;
    $('#fields').append(input);
    return null;
  }
  return field('person_id', label, 'text', value || '', personOptions());
}

// Divisão do gasto entre pessoas da casa (partes iguais).
function splitField(selected) {
  if (doc.people.length < 2) return;
  const wrap = el('div', undefined, 'split-box full');
  const toggle = el('label', undefined, 'check-line');
  const check = el('input');
  check.type = 'checkbox';
  check.name = 'split_on';
  check.checked = Array.isArray(selected) && selected.length > 1;
  toggle.append(check, document.createTextNode(' Dividir esse gasto entre pessoas da casa (partes iguais)'));
  const people = el('div', undefined, 'split-people');
  for (const p of doc.people) {
    const item = el('label', undefined, 'check-chip');
    const box = el('input');
    box.type = 'checkbox';
    box.name = 'split_person';
    box.value = p.id;
    box.checked = check.checked ? selected.includes(p.id) : true;
    item.append(box, document.createTextNode(' ' + p.name));
    people.append(item);
  }
  const preview = el('small', '', 'note');
  const sync = () => {
    people.hidden = !check.checked;
    preview.hidden = !check.checked;
    const ids = [...people.querySelectorAll('input:checked')].map(i => i.value);
    let total = 0;
    try { total = cents($('#fields [name=amount]')?.value || '0'); } catch {}
    preview.textContent = ids.length < 2 ? 'Marque pelo menos duas pessoas.' : total > 0
      ? 'Cada um fica com: ' + splitEqual(total, ids).map(([id, v]) => `${personName(doc, id)} ${money(v)}`).join(' · ')
      : `${ids.length} pessoas, partes iguais.`;
  };
  check.onchange = sync;
  people.onchange = sync;
  $('#fields [name=amount]')?.addEventListener('input', sync);
  wrap.append(toggle, people, preview);
  $('#fields').append(wrap);
  sync();
}

function readSplit() {
  if (!$('#fields [name=split_on]')?.checked) return null;
  const ids = $$('#fields [name=split_person]:checked').map(i => i.value);
  if (ids.length < 2) throw Error('Para dividir, marque pelo menos duas pessoas.');
  return ids;
}

function noteAndTags(p) {
  const details = el('details', undefined, 'extra-fields full');
  details.open = Boolean(p.note || p.tags?.length);
  details.append(el('summary', 'Observação e etiquetas (opcional)'));
  const grid = el('div', undefined, 'form-grid');
  details.append(grid);
  $('#fields').append(details);
  const holder = $('#fields');
  // Os campos são criados dentro do bloco recolhível.
  const note = field('note', 'Observação', 'textarea', p.note || '', null, true);
  const tags = field('tags', 'Etiquetas (separe por vírgula)', 'text', (p.tags || []).join(', '), null, true);
  tags.placeholder = 'ex.: viagem, presente';
  grid.append(note.parentElement, tags.parentElement);
  return holder;
}

function renderModeTabs(activeTab, p) {
  const bar = el('div', undefined, 'mode-tabs full');
  const tabs = [
    ['expense', '− Saída'],
    ['income', '+ Entrada'],
    ['purchase', '▰ Cartão'],
    ['transfer', '⇄ Transferência']
  ];
  for (const [mode, label] of tabs) {
    const btn = button(label, () => {
      const currentDesc = $('#editor-form [name=description]')?.value || p.description || '';
      const currentAmount = $('#editor-form [name=amount]')?.value || '';
      const draft = { ...p, description: currentDesc, category: undefined };
      try { if (currentAmount.trim()) draft.amount_cents = cents(currentAmount); } catch {}
      const touched = $('#editor').dataset.touched;
      if (mode === 'purchase') {
        if (!doc.cards.length) {
          notify('Cadastre um cartão primeiro para lançar compras no crédito.');
          closeForm($('#editor'), () => { view('cards'); edit('card'); });
          return;
        }
        buildEditor('purchase', null, draft, false);
      } else {
        buildEditor('entry', null, { ...draft, type: mode }, false);
      }
      $('#editor').dataset.touched = touched;
    }, 'mode-tab' + (activeTab === mode ? ' selected' : ''));
    bar.append(btn);
  }
  $('#fields').append(bar);
}

function wireDescriptionAutocomplete(kind) {
  const descInput = $('#fields [name=description]');
  if (!descInput) return;
  const catalog = suggestionCatalog(doc);
  if (!catalog.length) return;
  let datalist = $('#description-suggestions');
  if (!datalist) {
    datalist = el('datalist');
    datalist.id = 'description-suggestions';
    document.body.append(datalist);
  }
  datalist.replaceChildren();
  for (const item of catalog) {
    const opt = document.createElement('option');
    opt.value = item.description;
    datalist.append(opt);
  }
  descInput.setAttribute('list', 'description-suggestions');
  const categorySelect = $('#fields [name=category]');
  let categoryTouched = false;
  if (categorySelect) categorySelect.addEventListener('change', e => { if (e.isTrusted) categoryTouched = true; });
  descInput.addEventListener('change', () => {
    const key = descInput.value.trim().toLocaleLowerCase('pt-BR');
    const match = catalog.find(item => item.description.toLocaleLowerCase('pt-BR') === key);
    if (!match) return;
    if (categorySelect && !categoryTouched && match.category && [...categorySelect.options].some(o => o.value === match.category)) {
      categorySelect.value = match.category;
    }
    const accountSelect = $('#fields [name=account_id]');
    if (kind === 'entry' && accountSelect && !accountSelect.value && match.account_id) accountSelect.value = match.account_id;
    const cardSelect = $('#fields [name=card_id]');
    if (kind === 'purchase' && cardSelect && !cardSelect.value && match.card_id) {
      cardSelect.value = match.card_id;
      cardSelect.dispatchEvent(new Event('change'));
    }
  });
}

function edit(kind, id = null, defaults = {}) {
  buildEditor(kind, id, defaults, true);
}

function buildEditor(kind, id = null, defaults = {}, openModal = true) {
  // Sem conta cadastrada, nunca abre lançamento: começa pelo passo a passo.
  if (['entry', 'rule', 'settle', 'purchase', 'card', 'goal', 'settlement'].includes(kind) && !doc.accounts.length && !(kind === 'card' && onboardingActive())) {
    notify('Primeiro cadastre onde está seu dinheiro.');
    startOnboarding();
    return;
  }
  if (kind === 'purchase' && !doc.cards.length) {
    notify('Cadastre o cartão primeiro. Depois adicione a compra.');
    view('cards');
    buildEditor('card', null, {}, true);
    return;
  }

  const collection = { account: 'accounts', entry: 'entries', debt: 'debts', rule: 'rules', card: 'cards', person: 'people', budget: 'budgets', category: 'categories', goal: 'goals', settlement: 'settlements' }[kind];
  let original = collection && id ? doc[collection].find(x => x.id === id) : null;
  if (kind === 'purchase' && id) {
    const parts = doc.purchases.filter(p => p.group_id === id).sort((a, b) => a.installment - b.installment);
    if (parts.length) original = { ...parts[0], amount_cents: parts.reduce((s, p) => s + p.amount_cents, 0), first_month: parts[0].invoice_month };
  }

  const p = { ...original, ...(kind === 'rule' && defaults.split_from ? defaults : {}), ...(original ? {} : defaults) };
  editing = { kind, id, original, defaults };
  $('#fields').replaceChildren();
  $('#form-error').textContent = '';

  const titlesMap = {
    account: id ? 'Editar conta' : 'Onde está seu dinheiro?',
    entry: id ? 'Editar lançamento' : defaults.rule_id ? 'Alterar só esta ocorrência' : (p.type === 'income' ? 'Recebi dinheiro' : p.type === 'transfer' ? 'Transferir entre minhas contas' : p.status === 'planned' ? 'Gasto futuro' : 'Novo lançamento'),
    debt: id ? 'Editar dívida' : 'Adicionar empréstimo ou dívida',
    rule: defaults.split_from ? 'Alterar a partir de ' + dateText(defaults.split_from) : id ? 'Editar conta que se repete' : 'Conta que se repete todo mês',
    settle: defaults.source === 'invoice' ? 'Pagar fatura' : defaults.source === 'debt' ? 'Registrar pagamento da dívida' : defaults.type === 'income' ? 'Confirmar recebimento' : 'Confirmar pagamento',
    person: id ? 'Editar pessoa' : 'Adicionar pessoa da casa',
    card: id ? 'Editar cartão' : 'Cadastrar cartão',
    purchase: id ? 'Editar compra no cartão' : 'Comprei no cartão',
    budget: id ? 'Editar orçamento' : 'Orçamento da categoria',
    category: id ? 'Editar categoria' : 'Nova categoria',
    goal: id ? 'Editar meta' : 'Nova meta',
    goalmove: defaults.direction === 'out' ? 'Retirar da meta' : 'Guardar dinheiro na meta',
    settlement: 'Registrar acerto entre pessoas'
  };
  $('#editor-title').textContent = titlesMap[kind];

  if (!id && !defaults.rule_id && (kind === 'entry' || kind === 'purchase') && p.type !== 'card_payment') {
    renderModeTabs(kind === 'purchase' ? 'purchase' : (p.type || 'expense'), p);
  }

  let focusName = null;

  if (kind === 'budget') {
    field('month', 'Mês do orçamento', 'month', p.month || $('#budget-month').value || today().slice(0, 7));
    field('category', 'Categoria', 'text', p.category || categoriesOf(doc, 'expense')[0]?.name || '', categoryOptions('expense', p.category));
    field('limit', 'Limite para o mês (R$)', 'text', p.limit_cents === undefined ? '' : amountText(p.limit_cents)).placeholder = 'ex.: 800,00';
    field('rollover', 'Se sobrar, acumular para o mês seguinte', 'checkbox', p.rollover, null, true);
    hint('Gastos no débito, Pix, dinheiro e parcelas do cartão daquele mês contam no orçamento. Pagar a fatura não conta de novo.');
    focusName = 'limit';
  }

  if (kind === 'person') {
    field('name', 'Nome da pessoa', 'text', p.name);
    field('color', 'Cor para identificar', 'color', p.color || '#7771c4');
    hint('Não é um login. Serve para dizer para quem foi cada gasto e quem deve para quem.');
  }

  if (kind === 'category') {
    field('name', 'Nome da categoria', 'text', p.name).maxLength = 40;
    const used = id && categoryUsage(original) > 0;
    const type = field('type', 'É categoria de…', 'text', p.type || defaults.type || 'expense', [['expense', 'Saída (gasto)'], ['income', 'Entrada (dinheiro que entra)']]);
    if (used) { type.disabled = true; hint('O tipo não pode mudar porque já há lançamentos nesta categoria.'); }
    field('icon', 'Ícone', 'text', p.icon || '•', ICONS.map(i => [i, i]));
    field('color', 'Cor', 'color', p.color || '#3c9274');
  }

  if (kind === 'account') {
    field('name', 'Nome da conta (ex.: PicPay ou Dinheiro vivo)', 'text', p.name);
    personField('Quem é o dono dessa conta?', p.person_id || doc.people[0].id);
    field('kind', 'O que é esse saldo?', 'text', p.kind || 'bank', [
      ['bank', 'Conta bancária / carteira digital'],
      ['cash', 'Dinheiro vivo / em espécie'],
      ['benefit', 'Vale-refeição / alimentação (VR)']
    ]);
    field('balance', 'Quanto tem agora? (R$)', 'text', p.balance_cents === undefined ? '' : amountText(p.balance_cents)).placeholder = 'ex.: 1500,00';
    field('balance_date', 'Esse saldo é de qual data?', 'date', p.balance_date || today());
    hint('Esse é o ponto de partida: lançamentos a partir dessa data mexem no saldo. O VR fica separado do dinheiro livre.');
  }

  if (kind === 'card') {
    field('name', 'Nome / apelido (ex.: Nubank roxinho)', 'text', p.name);
    personField('Quem é o titular do cartão?', p.person_id || doc.people[0].id);
    const digits = field('last_four', 'Últimos 4 dígitos (opcional)', 'text', p.last_four || '');
    digits.maxLength = 4; digits.pattern = '[0-9]{4}'; digits.inputMode = 'numeric'; digits.placeholder = 'Ex.: 0427';
    field('limit', 'Limite do cartão (R$, opcional)', 'text', p.limit_cents ? amountText(p.limit_cents) : '').placeholder = 'ex.: 3000,00';
    const close = field('closing_day', 'Dia em que a fatura fecha', 'number', p.closing_day || 25);
    close.min = 1; close.max = 31;
    const due = field('due_day', 'Dia em que a fatura vence', 'number', p.due_day || 5);
    due.min = 1; due.max = 31;
    const datesHint = hint('', 'card-dates-hint full');
    field('opening_debt', 'Valor que já está na fatura atual (R$)', 'text', amountText(p.opening_debt_cents ?? 0));
    field('opening_month', 'Essa fatura atual vence em qual mês?', 'month', p.opening_month || $('#card-month')?.value || today().slice(0, 7));
    field('payment_account_id', 'Conta que costuma pagar a fatura (opcional)', 'text', p.payment_account_id || '', accountOptions(true, true));
    hint('Em “Valor que já está na fatura” coloque só o que já existia antes de usar o MONEI. Compras novas entram em “Comprei no cartão”.');
    const sync = () => {
      const c = { closing_day: Number(close.value), due_day: Number(due.value) };
      if (!(c.closing_day >= 1 && c.closing_day <= 31 && c.due_day >= 1 && c.due_day <= 31)) { datesHint.textContent = 'Informe dias entre 1 e 31.'; return; }
      const month = invoiceMonth(c, today());
      const lastDay = addDays(closingDate(c, month), -1);
      datesHint.textContent = `Exemplo com a data de hoje: compras até ${shortDate(lastDay)} entram na fatura que fecha em ${shortDate(closingDate(c, month))} e vence em ${shortDate(dueDate(c, month))}. Compras feitas no dia do fechamento já vão para a fatura seguinte.` +
        (c.due_day === c.closing_day ? ' Atenção: fechamento e vencimento no mesmo dia são incomuns; confira na fatura.' : '');
    };
    close.oninput = due.oninput = sync;
    sync();
  }

  if (kind === 'purchase') {
    field('description', 'O que comprou?', 'text', p.description || '', null, true);
    field('card_id', 'Em qual cartão?', 'text', p.card_id || selectedCardId || '', [['', 'Escolha o cartão'], ...doc.cards.map(c => [c.id, cardLabel(doc, c)])]);
    field('amount', 'Valor TOTAL da compra (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    const count = field('installments', 'Em quantas parcelas?', 'number', p.installments || 1);
    count.min = 1; count.max = 120;
    field('category', 'Categoria', 'text', p.category || 'Compras', categoryOptions('expense', p.category));
    field('date', 'Data da compra', 'date', p.date || today());
    field('first_month', 'Primeira parcela cai na fatura que vence em', 'month', p.first_month || '');
    personField('Para quem foi essa compra?', p.person_id || doc.cards.find(c => c.id === (p.card_id || selectedCardId))?.person_id || doc.people[0].id);
    splitField(p.split_people);
    const preview = hint('Escolha o cartão e informe o valor total para ver em quais faturas vai cair.');
    preview.id = 'purchase-preview';
    noteAndTags(p);
    const update = (recalculate = false) => {
      const c = doc.cards.find(c => c.id === $('#fields [name=card_id]').value);
      const buyDate = $('#fields [name=date]').value;
      if (recalculate && c && buyDate) $('#fields [name=first_month]').value = invoiceMonth(c, buyDate);
      try {
        const total = cents($('#fields [name=amount]').value);
        const parts = purchaseParts({ group_id: 'preview', amount_cents: total, installments: Number(count.value), first_month: $('#fields [name=first_month]').value });
        const first = parts[0].invoice_month;
        const cardInfo = c ? ` Fatura de ${monthText(first)}: fecha ${shortDate(closingDate(c, first))}, vence ${shortDate(dueDate(c, first))}.` : '';
        const list = parts.length <= 4
          ? parts.map(x => `${x.installment}/${x.installments}: ${money(x.amount_cents)} em ${monthText(x.invoice_month)}`).join(' · ')
          : `${parts.length}x de ${money(parts[0].amount_cents)} · de ${monthText(parts[0].invoice_month)} até ${monthText(parts[parts.length - 1].invoice_month)}`;
        let limitText = '';
        if (c?.limit_cents) {
          const usage = cardUsage(doc, c, total - (editing.original && editing.original.card_id === c.id ? editing.original.amount_cents : 0));
          limitText = usage.level === 'over' ? ` ⚠️ Com essa compra o cartão passa do limite (${Math.round(usage.pct)}% usado).` : ` Limite usado depois da compra: ${Math.round(usage.pct)}%.`;
        }
        preview.textContent = `${list}.${cardInfo} Não sai dinheiro da conta agora: entra nas faturas.${limitText}`;
        preview.classList.toggle('warn-text', limitText.includes('⚠️'));
      } catch {
        preview.textContent = 'Informe valor total, cartão e primeira fatura. Ex.: R$ 1.000,00 em 4 parcelas de R$ 250,00.';
      }
    };
    for (const name of ['amount', 'installments', 'first_month']) $('#fields [name=' + name + ']').oninput = () => update();
    for (const name of ['card_id', 'date']) $('#fields [name=' + name + ']').onchange = () => update(true);
    update(!p.first_month);
    wireDescriptionAutocomplete('purchase');
  }

  if (kind === 'debt') {
    field('name', 'Nome da dívida / credor', 'text', p.name);
    field('principal', 'Quanto falta pagar no total (R$)', 'text', p.principal_cents === undefined ? '' : amountText(p.principal_cents));
    field('monthly', 'Quanto vai pagar por mês (R$)', 'text', p.monthly_cents === undefined ? '' : amountText(p.monthly_cents));
    field('due_date', 'Primeiro vencimento', 'date', p.due_date || today());
    field('interest', 'Juros ao mês (%, opcional)', 'text', p.interest_bp ? amountText(p.interest_bp) : '').placeholder = 'ex.: 2,5';
    hint('Os juros servem só para estimar quando a dívida termina. Se o valor mensal já inclui juros fixos (parcela fechada), deixe em branco.');
  }

  if (kind === 'rule') {
    field('name', 'Nome (ex.: aluguel, internet, salário)', 'text', p.name, null, true);
    const type = field('type', 'É uma…', 'text', p.type || 'expense', [['expense', 'Saída todo mês'], ['income', 'Entrada todo mês']]);
    field('amount', 'Valor por mês (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    const cat = field('category', 'Categoria', 'text', p.category || 'Moradia', categoryOptions(p.type || 'expense', p.category));
    field('account_id', 'De qual conta sai / em qual conta entra?', 'text', p.account_id || '', accountOptions());
    personField('De quem é essa conta?', p.person_id || doc.people[0].id);
    if (defaults.split_from) {
      hint(`As ocorrências até ${dateText(addDays(defaults.split_from, -1))} continuam como estavam. A partir de ${dateText(defaults.split_from)} vale o que você salvar aqui.`);
    } else {
      field('start_date', 'Primeira vez que acontece', 'date', p.start_date || today());
    }
    field('end_date', 'Última vez (opcional)', 'date', p.end_date || '');
    type.onchange = () => {
      cat.replaceChildren(...categoryOptions(type.value).map(([v, t]) => new Option(t, v)));
    };
    if (!id) hint('Dica: você também pode marcar “Repetir todo mês” direto num lançamento. É a mesma coisa.');
  }

  if (kind === 'goal') {
    field('name', 'Nome da meta (ex.: Reserva de emergência)', 'text', p.name, null, true);
    field('target', 'Valor que quer juntar (R$)', 'text', p.target_cents ? amountText(p.target_cents) : '');
    field('deadline', 'Até quando? (opcional)', 'date', p.deadline || '');
    if (!id) field('saved', 'Já tem algum valor guardado? (R$, opcional)', 'text', '');
    field('color', 'Cor', 'color', p.color || '#3c9274');
    hint('A meta não tira dinheiro das contas: ela mostra quanto do seu saldo está reservado para esse objetivo.');
  }

  if (kind === 'goalmove') {
    const goal = doc.goals.find(g => g.id === defaults.goal_id);
    field('amount', defaults.direction === 'out' ? 'Quanto vai retirar? (R$)' : 'Quanto vai guardar? (R$)', 'text', defaults.amount_cents ? amountText(defaults.amount_cents) : '');
    field('date', 'Data', 'date', today());
    if (goal) hint(`${goal.name}: guardado ${money(goalInfo(goal).saved)} de ${money(goal.target_cents)}.`);
  }

  if (kind === 'settlement') {
    field('from_id', 'Quem pagou o acerto?', 'text', p.from_id || '', personOptions());
    field('to_id', 'Quem recebeu?', 'text', p.to_id || '', personOptions());
    field('amount', 'Valor (R$)', 'text', p.amount_cents ? amountText(p.amount_cents) : '');
    field('date', 'Data', 'date', p.date || today());
    field('note', 'Observação (opcional)', 'text', p.note || '', null, true);
    hint('O acerto só registra que uma pessoa devolveu dinheiro à outra. Ele não mexe no saldo das contas; se o dinheiro passou de uma conta para outra, registre também uma transferência.');
  }

  if (kind === 'entry' || kind === 'settle') buildEntryFields(kind, id, p, defaults);

  $('#save-another').hidden = !['entry', 'purchase'].includes(kind) || p.type === 'card_payment' || Boolean(id) || Boolean(defaults.rule_id);
  if (openModal) {
    rememberForm($('#editor'));
    $('#editor').showModal();
  }
  queueMicrotask(() => {
    const target = (focusName && $('#fields [name=' + focusName + ']')) || $('#fields input:not([type=hidden]):not([type=checkbox]),#fields select');
    target?.focus();
  });
}

function buildEntryFields(kind, id, p, defaults) {
  const invoice = defaults.source === 'invoice' || p.type === 'card_payment';
  const debtPayment = defaults.source === 'debt' || Boolean(p.debt_id);
  const type = invoice ? 'card_payment' : (p.type || 'expense');
  field('description', 'Descrição (ex.: Mercado, Salário, Uber)', 'text', p.description || '', null, true);
  field('amount', invoice ? 'Quanto vai pagar agora? (R$)' : 'Valor (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
  const dateInput = field('date', kind === 'settle' ? 'Data do pagamento / recebimento' : 'Data', 'date', kind === 'settle' ? today() : p.date || today());
  const typeInput = el('input');
  typeInput.type = 'hidden';
  typeInput.name = 'type';
  typeInput.value = type;
  $('#fields').append(typeInput);
  if (type === 'income' || type === 'expense') {
    field('category', 'Categoria', 'text', p.category || (type === 'income' ? 'Salário' : 'Outros'), categoryOptions(type, p.category));
  }
  field('account_id',
    invoice ? 'De onde saiu o pagamento? (conta ou dinheiro vivo)' : type === 'income' ? 'Em qual conta o dinheiro entrou?' : type === 'transfer' ? 'De qual conta sai?' : 'De qual conta sai esse dinheiro?',
    'text', p.account_id || '', accountOptions(invoice));
  if (type === 'transfer') field('destination_id', 'Para qual conta vai?', 'text', p.destination_id || '', accountOptions(false, false, 'Escolha para qual conta vai o dinheiro'));
  const status = field('status', 'Situação', 'text', kind === 'settle' || invoice ? 'paid' : p.status || (p.date > today() ? 'planned' : 'paid'), [['paid', 'Já aconteceu'], ['planned', 'Ainda vai acontecer (previsto)']]);
  if (kind === 'settle' || invoice || debtPayment) status.disabled = true;
  // Data futura nasce como "previsto", a menos que a pessoa escolha outra situação.
  let statusTouched = Boolean(id);
  status.addEventListener('change', e => { if (e.isTrusted) statusTouched = true; });
  dateInput.addEventListener('change', () => {
    if (!statusTouched && !status.disabled) status.value = dateInput.value > today() ? 'planned' : 'paid';
  });
  if (debtPayment && defaults.debt_month) {
    hint(`Este pagamento conta como a parcela de ${monthLongText(defaults.debt_month)}. Depois de salvar, o próximo vencimento passa para o mês seguinte.`, 'card-dates-hint full');
  }
  if (type === 'expense' || type === 'income') {
    const who = personField(type === 'income' ? 'Quem recebeu?' : 'Para quem foi esse gasto?', p.person_id || doc.accounts.find(a => a.id === p.account_id)?.person_id || doc.people[0].id);
    if (who && !id) {
      // Sem escolha manual, a pessoa acompanha o dono da conta escolhida.
      let whoTouched = Boolean(p.person_id);
      who.addEventListener('change', e => { if (e.isTrusted) whoTouched = true; });
      $('#fields [name=account_id]').addEventListener('change', e => {
        const owner = doc.accounts.find(a => a.id === e.target.value)?.person_id;
        if (!whoTouched && owner) who.value = owner;
      });
    }
    if (type === 'expense' && !debtPayment) splitField(p.split_people);
  } else if (!invoice) {
    personField('Quem fez?', p.person_id || doc.people[0].id);
  } else {
    personField('Quem está pagando?', p.person_id || doc.accounts.find(a => a.id === p.account_id)?.person_id || doc.people[0].id);
  }
  if (kind === 'entry' && !id && !defaults.rule_id && (type === 'income' || type === 'expense')) {
    const repeat = field('repeat', 'Repete?', 'text', defaults.repeat || 'none', [['none', 'Não, só esta vez'], ['monthly', 'Sim, todo mês neste dia']]);
    const until = field('repeat_until', 'Até quando? (opcional)', 'date', '');
    const syncRepeat = () => { until.parentElement.hidden = repeat.value !== 'monthly'; };
    repeat.onchange = syncRepeat;
    syncRepeat();
  }
  if (!invoice) noteAndTags(p);
  if (invoice) hint('Escolha a conta ou o dinheiro vivo usado. A fatura diminui e o saldo é debitado uma única vez. O gasto já foi contado quando você lançou as compras.');
  else if (type === 'transfer') hint('Transferência entre suas contas não é gasto: só muda o dinheiro de lugar.');
  else if (!debtPayment) wireDescriptionAutocomplete('entry');
}

function categoryUsage(category) {
  if (!category) return 0;
  const name = category.name;
  if (category.type === 'income') return doc.entries.filter(e => e.type === 'income' && e.category === name).length + doc.rules.filter(r => r.type === 'income' && r.category === name).length;
  return doc.entries.filter(e => e.type === 'expense' && e.category === name).length + doc.rules.filter(r => r.type === 'expense' && r.category === name).length +
    doc.purchases.filter(p => p.category === name).length + doc.budgets.filter(b => b.category === name).length;
}

// Nome + valor do item, para a confirmação de exclusão dizer exatamente o que será apagado.
function describeItem(collection, row) {
  if (!row) return 'este item';
  const label = row.description || row.name || 'item';
  const value = row.amount_cents ?? row.limit_cents ?? row.principal_cents ?? row.target_cents ?? row.balance_cents;
  return `“${label}”${value !== undefined ? ' ' + money(value) : ''}`;
}

async function remove(collection, id) {
  const row = doc[collection].find(x => x.id === id);
  if (collection === 'people') {
    if (doc.people.length === 1) { notify('Mantenha seu próprio perfil. Você pode renomeá-lo.', true); return; }
    if ([...doc.accounts, ...doc.cards, ...doc.entries, ...doc.rules, ...doc.purchases].some(x => x.person_id === id || x.split_people?.includes(id)) || doc.settlements.some(s => s.from_id === id || s.to_id === id)) {
      notify('Essa pessoa tem contas, lançamentos ou acertos. Troque a pessoa nesses itens antes de remover.', true);
      return;
    }
  }
  if (collection === 'cards' && (doc.purchases.some(p => p.card_id === id) || doc.entries.some(e => e.card_id === id))) {
    notify('Este cartão tem compras ou pagamentos. Remova esses itens antes de excluir o cartão.', true);
    return;
  }
  if (collection === 'accounts' && (doc.entries.some(e => e.account_id === id || e.destination_id === id) || doc.rules.some(r => r.account_id === id))) {
    notify('Esta conta tem lançamentos ou contas que se repetem. Remova ou mude esses itens antes.', true);
    return;
  }
  if (collection === 'debts' && doc.entries.some(e => e.debt_id === id)) {
    notify('Esta dívida tem pagamentos registrados. Exclua os pagamentos antes, se quiser apagar a dívida.', true);
    return;
  }
  if (collection === 'categories') return removeCategory(row);
  const extra = collection === 'rules' ? ' Os lançamentos que já aconteceram continuam no histórico.' : collection === 'entries' && row?.type === 'card_payment' ? ' A fatura volta a ficar em aberto nesse valor.' : '';
  if (!await askConfirm(`Excluir ${describeItem(collection, row)}?${extra} Você pode desfazer logo em seguida.`, { title: 'Excluir', confirm: 'Excluir', danger: true })) return;
  try {
    change(() => {
      if (collection === 'rules') {
        doc.entries = doc.entries.filter(e => !(e.rule_id === id && e.status === 'planned'));
        for (const e of doc.entries) if (e.rule_id === id) { delete e.rule_id; delete e.scheduled_date; }
      }
      doc[collection] = doc[collection].filter(x => x.id !== id);
    });
    notify('Excluído. Use “Desfazer” se foi sem querer.');
  } catch (e) {
    notify(e.message, true);
  }
}

async function removeCategory(category) {
  const used = categoryUsage(category);
  const others = categoriesOf(doc, category.type).filter(c => c.id !== category.id);
  if (!others.length) { notify('Mantenha pelo menos uma categoria de ' + (category.type === 'income' ? 'entrada.' : 'saída.'), true); return; }
  let target = null;
  if (used) {
    const fallback = others.find(c => ['Outros', 'Outras entradas'].includes(c.name)) || others[0];
    const choice = await askChoice('Excluir categoria', `“${category.name}” está em ${used} item(ns). Para onde eles vão?`, [
      { value: 'cancel', label: 'Cancelar' },
      { value: fallback.id, label: `Mover para “${fallback.name}” e excluir`, cls: 'danger' }
    ]);
    if (!choice) return;
    target = others.find(c => c.id === choice);
  } else if (!await askConfirm(`Excluir a categoria “${category.name}”?`, { title: 'Excluir categoria', confirm: 'Excluir', danger: true })) return;
  try {
    change(() => {
      if (target) renameCategoryRefs(category, target.name);
      doc.categories = doc.categories.filter(c => c.id !== category.id);
    });
    notify('Categoria excluída.');
  } catch (e) {
    notify(e.message, true);
  }
}

// Troca o nome da categoria em todos os lugares que a usam (lançamentos, compras, recorrências, orçamentos).
function renameCategoryRefs(category, newName) {
  const old = category.name;
  if (category.type === 'income') {
    for (const e of doc.entries) if (e.type === 'income' && e.category === old) e.category = newName;
    for (const r of doc.rules) if (r.type === 'income' && r.category === old) r.category = newName;
    return;
  }
  for (const e of doc.entries) if (e.type === 'expense' && e.category === old) e.category = newName;
  for (const r of doc.rules) if (r.type === 'expense' && r.category === old) r.category = newName;
  for (const p of doc.purchases) if (p.category === old) p.category = newName;
  const months = new Set(doc.budgets.filter(b => b.category === newName).map(b => b.month));
  doc.budgets = doc.budgets.filter(b => !(b.category === old && months.has(b.month)));
  for (const b of doc.budgets) if (b.category === old) b.category = newName;
}

function settle(event) {
  edit('settle', null, { ...event, ...(event.source === 'invoice' ? { account_id: '' } : {}) });
}

// ===== Recorrência: escolher o alcance da alteração =====
async function editOccurrence(occurrence) {
  const ruleId = occurrence.rule_id || occurrence.source_id;
  const rule = doc.rules.find(r => r.id === ruleId);
  if (!rule) return edit('entry', occurrence.id);
  const when = occurrence.scheduled_date;
  const choice = await askChoice('Alterar conta que se repete', `“${rule.name}” de ${dateText(when)}. O que você quer alterar?`, [
    { value: 'cancel', label: 'Cancelar' },
    { value: 'one', label: 'Só esta' },
    { value: 'next', label: 'Esta e as próximas' },
    { value: 'all', label: 'Todas', cls: 'primary' }
  ]);
  if (choice === 'one') {
    const existing = doc.entries.find(e => e.rule_id === rule.id && e.scheduled_date === when);
    if (existing) edit('entry', existing.id);
    else edit('entry', null, { description: rule.name, type: rule.type, category: rule.category, amount_cents: rule.amount_cents, account_id: rule.account_id, person_id: rule.person_id, date: when, status: when > today() ? 'planned' : 'paid', rule_id: rule.id, scheduled_date: when });
  } else if (choice === 'next') {
    edit('rule', rule.id, { split_from: when });
  } else if (choice === 'all') {
    edit('rule', rule.id);
  }
}

async function removeOccurrence(occurrence) {
  const ruleId = occurrence.rule_id || occurrence.source_id;
  const rule = doc.rules.find(r => r.id === ruleId);
  if (!rule) return remove('entries', occurrence.id);
  const when = occurrence.scheduled_date;
  const choice = await askChoice('Excluir conta que se repete', `Excluir “${rule.name}” ${money(rule.amount_cents)} de ${dateText(when)}?`, [
    { value: 'cancel', label: 'Cancelar' },
    { value: 'one', label: 'Só esta', cls: 'danger' },
    { value: 'next', label: 'Esta e as próximas', cls: 'danger' },
    { value: 'all', label: 'Todas', cls: 'danger' }
  ]);
  if (!choice) return;
  try {
    change(() => {
      const r = doc.rules.find(x => x.id === rule.id);
      if (choice === 'one') {
        doc.entries = doc.entries.filter(e => !(e.rule_id === r.id && e.scheduled_date === when));
        r.skip = [...new Set([...(r.skip || []), when])].sort();
      } else if (choice === 'next') {
        doc.entries = doc.entries.filter(e => !(e.rule_id === r.id && e.scheduled_date >= when));
        if (when <= r.start_date) doc.rules = doc.rules.filter(x => x.id !== r.id);
        else { r.end_date = addDays(when, -1); r.skip = (r.skip || []).filter(s => s < when); }
        for (const e of doc.entries) if (e.rule_id === r.id && !doc.rules.includes(r)) { delete e.rule_id; delete e.scheduled_date; }
      } else {
        doc.entries = doc.entries.filter(e => !(e.rule_id === r.id && (e.status === 'planned' || e.scheduled_date === when)));
        for (const e of doc.entries) if (e.rule_id === r.id) { delete e.rule_id; delete e.scheduled_date; }
        doc.rules = doc.rules.filter(x => x.id !== r.id);
      }
    });
    notify('Excluído. Use “Desfazer” se foi sem querer.');
  } catch (e) {
    notify(e.message, true);
  }
}

// ===== Onde salvar =====
function openStorage() {
  $('#save-path').value = path;
  $('#settings-error').textContent = '';
  $('#disable-save').hidden = !path;
  rememberForm($('#settings'));
  if (!$('#settings').open) $('#settings').showModal();
  loadStorageModal();
  loadBackups();
}

async function loadStorageModal() {
  const recentsEl = $('#storage-recents');
  const browseEl = $('#storage-browser');
  recentsEl.replaceChildren(el('p', 'Procurando pastas do computador…', 'note'));
  browseEl.replaceChildren();
  try {
    const info = await (await fetch('/api/storage-info')).json();
    recentsEl.replaceChildren();
    const quickBox = el('div', undefined, 'storage-quick-card');
    quickBox.append(
      el('b', 'Recomendado: ' + info.suggested_path),
      el('span', 'Um clique cria a pasta MONEI em Documentos e passa a salvar tudo lá automaticamente.')
    );
    quickBox.append(button('Salvar em Documentos › MONEI', async () => {
      try {
        await fetch('/api/ensure-dir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir: info.default_dir }) });
        $('#save-path').value = info.suggested_path;
        await activateSavePath(info.suggested_path);
      } catch (err) {
        $('#settings-error').textContent = err.message;
      }
    }, 'primary'));
    recentsEl.append(quickBox);
    if (info.recent_files.length) {
      recentsEl.append(el('h3', 'Arquivos encontrados no seu computador', 'storage-subtitle'));
      const list = el('div', undefined, 'storage-file-list');
      for (const file of info.recent_files) {
        const row = el('div', undefined, 'storage-file-row');
        const meta = el('div');
        meta.append(el('b', file.name), el('small', file.path));
        const acts = el('div', undefined, 'actions');
        acts.append(
          button('Abrir', async () => {
            try { if (await openDiskFile(file.path)) $('#settings').close(); } catch (err) { $('#settings-error').textContent = err.message; }
          }, 'quiet'),
          button('Salvar por cima', () => { $('#save-path').value = file.path; activateSavePath(file.path); }, 'text-btn')
        );
        row.append(meta, acts);
        list.append(row);
      }
      recentsEl.append(list);
    }
    await browseFolder(info.quick_dirs[0]?.path || '');
  } catch {
    recentsEl.replaceChildren(el('p', 'Não foi possível listar as pastas. Digite o caminho abaixo ou use “Baixar uma cópia”.', 'note'));
  }
}

// Cópias datadas do arquivo atual. Voltar a uma delas é uma alteração comum: dá para desfazer.
async function loadBackups() {
  const box = $('#storage-backups');
  const list = $('#storage-backups-list');
  box.hidden = !path;
  list.replaceChildren();
  if (!path) return;
  try {
    const response = await fetch('/api/backups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) });
    const data = await response.json();
    if (!response.ok) throw Error(data.detail);
    if (!data.backups.length) list.append(el('p', 'Ainda não há cópias deste arquivo.', 'note'));
    for (const b of data.backups) {
      const row = el('div', undefined, 'storage-file-row');
      row.append(el('b', dateText(b.saved_at.slice(0, 10)) + ' às ' + b.saved_at.slice(11, 16)), button('Voltar a esta cópia', () => restoreBackup(b), 'quiet'));
      list.append(row);
    }
  } catch (err) {
    list.append(el('p', err.message, 'error'));
  }
}

async function restoreBackup(backup) {
  try {
    const response = await fetch('/api/open-file', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: backup.path }), signal: AbortSignal.timeout(15000) });
    const data = await response.json();
    if (!response.ok) throw Error(data.detail);
    const old = validate(data.document);
    const when = dateText(backup.saved_at.slice(0, 10)) + ' às ' + backup.saved_at.slice(11, 16);
    if (!await askConfirm(`A cópia de ${when} tem ${old.entries.length} lançamento(s), ${old.accounts.length} conta(s) e ${purchaseGroups(old).length} compra(s) no cartão. Hoje você tem ${doc.entries.length}, ${doc.accounts.length} e ${purchaseGroups(doc).length}. Voltar a essa cópia? O que está aberto agora também fica guardado nas cópias, e você pode desfazer.`, { title: 'Voltar a uma cópia anterior', confirm: 'Voltar a esta cópia' })) return;
    if (path && dirty()) await saveDisk();
    change(() => { doc = old; });
    $('#settings').close();
    notify(`Pronto: os dados voltaram para ${when}. Use “Desfazer” se não era isso.`);
  } catch (err) {
    $('#settings-error').textContent = err.message;
  }
}

async function browseFolder(dirPath = '') {
  const browseEl = $('#storage-browser');
  try {
    const res = await fetch('/api/browse-dir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir: dirPath || null }) });
    const data = await res.json();
    if (!res.ok) throw Error(data.detail);
    browseEl.replaceChildren();
    const head = el('div', undefined, 'storage-browser-head');
    head.append(el('small', 'Pasta atual: ' + data.dir));
    if (data.parent) head.append(button('⬆ Subir pasta', () => browseFolder(data.parent), 'text-btn'));
    browseEl.append(head);
    const grid = el('div', undefined, 'storage-chips');
    for (const d of data.dirs.slice(0, 24)) grid.append(button('📁 ' + d.name, () => browseFolder(d.path), 'quiet'));
    for (const f of data.files.slice(0, 24)) grid.append(button('📄 ' + f.name, () => { $('#save-path').value = f.path; notify('Selecionado: ' + f.name + '.'); }, 'quiet'));
    if (!data.dirs.length && !data.files.length) grid.append(el('span', 'Pasta vazia.', 'note'));
    browseEl.append(grid);
    browseEl.append(button('Usar esta pasta (arquivo financas-da-casa.json)', () => {
      const sep = data.dir.includes('\\') ? '\\' : '/';
      $('#save-path').value = data.dir.replace(/[\\/]+$/, '') + sep + 'financas-da-casa.json';
    }, 'text-btn'));
  } catch (err) {
    browseEl.replaceChildren(el('p', err.message, 'error'));
  }
}

async function activateSavePath(next) {
  if (!next) { $('#settings-error').textContent = 'Informe o caminho completo do arquivo.'; return; }
  const control = $('#enable-save');
  control.disabled = true;
  $('#settings-error').textContent = '';
  try {
    if (saveTask) await saveTask;
    const response = await fetch('/api/file-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: next }), signal: AbortSignal.timeout(15000) });
    const status = await response.json();
    if (!response.ok) throw Error(status.detail);
    if (status.exists && !await askConfirm(`Já existe um arquivo do MONEI em ${next}. Salvar por cima dele? Uma cópia do conteúdo atual fica guardada em MONEI-backups.`, { title: 'Substituir arquivo', confirm: 'Salvar por cima', danger: true })) return;
    const old = { path, etag: fileEtag };
    path = next;
    fileEtag = status.etag;
    try {
      await saveDisk();
      cache();
      try { localStorage.setItem(PATH, path); } catch {}
      $('#settings').close();
      notify('Pronto! A partir de agora cada alteração é salva em ' + fileNameOnly(next) + '.');
      onboardingAfterSave();
    } catch (e) {
      path = old.path;
      fileEtag = old.etag;
      throw e;
    }
  } catch (e) {
    $('#settings-error').textContent = e.message;
    fileStatus();
  } finally {
    control.disabled = false;
  }
}
