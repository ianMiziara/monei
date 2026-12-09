function field(name, label, type = 'text', value = '', options = null, full = false) {
  const box = el('label', label, full ? 'full' : '');
  let input;
  if (options) {
    input = el('select');
    for (const [v, text] of options) input.append(new Option(text, v));
    input.value = value;
  } else {
    input = el('input');
    input.type = type;
    input.value = value ?? '';
  }
  input.name = name;
  input.required = !['institution', 'end_date', 'last_four'].includes(name);
  if (['amount', 'balance', 'principal', 'monthly', 'opening_debt', 'limit'].includes(name)) {
    input.inputMode = 'decimal';
  }
  if (type === 'text') input.maxLength = 200;
  box.append(input);
  $('#fields').append(box);
  return input;
}

function amountText(n) {
  if (n === undefined || n === null) return '';
  const value = BigInt(Math.abs(n || 0));
  return (n < 0 ? '-' : '') + (value / 100n).toString() + ',' + (value % 100n).toString().padStart(2, '0');
}

function accountOptions(cashOnly = false, optional = false) {
  return [
    ['', optional ? 'Escolher só no pagamento' : cashOnly ? 'Selecione conta ou dinheiro vivo — obrigatório' : 'Escolha de qual conta — obrigatório'],
    ...doc.accounts
      .filter(a => !cashOnly || a.kind !== 'benefit')
      .map(a => [a.id, `${a.name} · ${a.owner} · ${money(balance(doc, a))}${a.kind === 'benefit' ? ' (VR)' : a.kind === 'cash' ? ' (dinheiro vivo)' : ''}`])
  ];
}

function personField(label, value) {
  if (doc.people.length === 1) {
    const input = el('input');
    input.type = 'hidden';
    input.name = 'person_id';
    input.value = doc.people[0].id;
    $('#fields').append(input);
    return;
  }
  return field('person_id', label, 'text', value || '', [['', 'Escolha a pessoa'], ...doc.people.map(p => [p.id, p.name])]);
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
      const draft = { ...p, description: currentDesc };
      try { if (currentAmount.trim()) draft.amount_cents = cents(currentAmount); } catch {}
      if (mode === 'purchase') {
        if (!doc.cards.length) {
          notify('Cadastre um cartão primeiro para lançar compras no crédito.');
          closeForm($('#editor'), () => { view('cards'); edit('card'); });
          return;
        }
        buildEditor('purchase', null, draft, false);
      } else {
        buildEditor('entry', null, { ...draft, type: mode, status: p.status || 'paid' }, false);
      }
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
  if (categorySelect) categorySelect.addEventListener('change', () => { categoryTouched = true; });

  descInput.addEventListener('change', () => {
    const key = descInput.value.trim().toLocaleLowerCase('pt-BR');
    const match = catalog.find(item => item.description.toLocaleLowerCase('pt-BR') === key);
    if (!match) return;
    if (categorySelect && !categoryTouched && match.category) {
      if ([...categorySelect.options].some(o => o.value === match.category)) {
        categorySelect.value = match.category;
      }
    }
    const accountSelect = $('#fields [name=account_id]');
    if (kind === 'entry' && accountSelect && !accountSelect.value && match.account_id) {
      accountSelect.value = match.account_id;
    }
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
  if (kind === 'purchase' && !doc.cards.length) {
    notify('Cadastre o cartão primeiro. Depois adicione a compra.');
    view('cards');
    buildEditor('card', null, {}, true);
    return;
  }
  if (['entry', 'rule', 'settle'].includes(kind) && !doc.accounts.length) {
    notify('Adicione a conta de onde sai ou entra dinheiro primeiro.');
    view('accounts');
    buildEditor('account', null, {}, true);
    return;
  }

  const collection = { account: 'accounts', entry: 'entries', debt: 'debts', rule: 'rules', card: 'cards', person: 'people', budget: 'budgets' }[kind];
  let original = collection && id ? doc[collection].find(x => x.id === id) : null;
  if (kind === 'purchase' && id) {
    const parts = doc.purchases.filter(p => p.group_id === id).sort((a, b) => a.installment - b.installment);
    if (parts.length) {
      original = {
        ...parts[0],
        amount_cents: parts.reduce((s, p) => s + p.amount_cents, 0),
        first_month: parts[0].invoice_month
      };
    }
  }

  const p = { ...defaults, ...original };
  editing = { kind, id, original, defaults };
  $('#fields').replaceChildren();
  $('#form-error').textContent = '';

  const titlesMap = {
    account: id ? 'Editar conta e saldo inicial' : 'Onde está seu dinheiro?',
    entry: id ? 'Editar lançamento' : (p.type === 'income' ? 'Recebi dinheiro' : p.type === 'transfer' ? 'Transferir entre contas' : p.status === 'planned' ? 'Tenho um gasto futuro' : 'Novo lançamento'),
    debt: id ? 'Editar outra dívida' : 'Adicionar empréstimo / outra dívida',
    rule: id ? 'Editar compromisso mensal' : 'Conta fixa ou receita mensal',
    settle: defaults.source === 'invoice' ? 'Pagar fatura — escolha a origem do dinheiro' : 'Confirmar pagamento ou recebimento',
    person: id ? 'Editar pessoa' : 'Adicionar pessoa da casa',
    card: id ? 'Editar cartão' : 'Cadastrar cartão e fatura atual',
    purchase: id ? 'Editar compra no cartão' : 'Comprei no cartão',
    budget: id ? 'Editar orçamento' : 'Orçamento por categoria'
  };
  $('#editor-title').textContent = titlesMap[kind];

  const types = [
    ['expense', 'Saída / despesa'],
    ['income', 'Entrada / receita'],
    ['transfer', 'Transferir entre minhas contas']
  ];

  if (!id && (kind === 'entry' || kind === 'purchase') && p.type !== 'card_payment') {
    const activeTab = kind === 'purchase' ? 'purchase' : (p.type || 'expense');
    renderModeTabs(activeTab, p);
  }

  if (kind === 'budget') {
    field('month', 'Mês do orçamento', 'month', p.month || $('#budget-month').value || today().slice(0, 7));
    field('category', 'Categoria', 'text', p.category || 'Mercado', CATEGORIES.map(c => [c, c]));
    field('limit', 'Limite para o mês (R$)', 'text', p.limit_cents === undefined ? '' : amountText(p.limit_cents));
  }

  if (kind === 'person') {
    field('name', 'Nome da pessoa', 'text', p.name);
    field('color', 'Cor para identificar', 'color', p.color || '#7771c4');
    $('#fields').append(el('p', 'Não é um login. É apenas para organizar titulares e gastos. Você pode usar somente seu perfil ou adicionar quem quiser.', 'note full'));
  }

  if (kind === 'account') {
    field('name', 'Nome da conta (ex.: PicPay ou Dinheiro vivo)', 'text', p.name);
    personField('De quem é essa conta?', p.person_id);
    field('kind', 'O que é esse saldo?', 'text', p.kind || 'bank', [
      ['bank', 'Conta bancária / carteira digital'],
      ['cash', 'Dinheiro vivo / em espécie'],
      ['benefit', 'Vale-refeição / alimentação']
    ]);
    field('balance', 'Quanto tem agora? (R$)', 'text', p.balance_cents === undefined ? '' : amountText(p.balance_cents));
    field('balance_date', 'Esse saldo é de qual data?', 'date', p.balance_date || today());
    $('#fields').append(el('p', 'O saldo é a referência antes dos lançamentos da data informada. VR fica separado do dinheiro livre.', 'note full'));
  }

  if (kind === 'card') {
    field('name', 'Nome / apelido (ex.: PicPay principal)', 'text', p.name);
    personField('Titular do cartão', p.person_id);
    const digits = field('last_four', 'Últimos quatro dígitos (opcional)', 'text', p.last_four || '');
    digits.maxLength = 4;
    digits.pattern = '[0-9]{4}';
    digits.inputMode = 'numeric';
    digits.placeholder = 'Ex.: 0427';
    field('opening_debt', 'Saldo já existente na fatura inicial (R$)', 'text', amountText(p.opening_debt_cents ?? 0));
    field('opening_month', 'Mês de vencimento dessa fatura inicial', 'month', p.opening_month || $('#card-month')?.value || today().slice(0, 7));
    const close = field('closing_day', 'Dia de fechamento', 'number', p.closing_day || 10);
    close.min = 1; close.max = 31;
    const due = field('due_day', 'Dia do vencimento', 'number', p.due_day || 17);
    due.min = 1; due.max = 31;
    field('payment_account_id', 'Conta prevista para pagar (opcional)', 'text', p.payment_account_id || '', accountOptions(true, true));
    $('#fields [name=payment_account_id]').required = false;
    $('#fields').append(el('p', 'Dica: informe em "Saldo já existente" apenas o valor que já estava fechado/lançado antes de usar o MONEI. Novas compras devem ser lançadas em "Comprei no cartão".', 'note full'));
  }

  if (kind === 'purchase') {
    field('description', 'O que comprou?', 'text', p.description || '', null, true);
    personField('Quem fez essa compra?', p.person_id);
    field('card_id', 'Em qual cartão?', 'text', p.card_id || selectedCardId || '', [['', 'Escolha o cartão'], ...doc.cards.map(c => [c.id, cardLabel(doc, c)])]);
    field('amount', 'Valor TOTAL da compra (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    const count = field('installments', 'Em quantas parcelas?', 'number', p.installments || 1);
    count.min = 1; count.max = 120;
    field('category', 'Categoria', 'text', p.category || 'Compras', CATEGORIES.map(c => [c, c]));
    field('date', 'Data da compra', 'date', p.date || today());
    field('first_month', 'Primeira fatura (mês do vencimento)', 'month', p.first_month || '');
    const preview = el('p', 'Escolha o cartão e informe o valor total para ver em quais faturas vai cair.', 'note full');
    preview.id = 'purchase-preview';
    $('#fields').append(preview);

    const update = (recalculate = false) => {
      const c = doc.cards.find(c => c.id === $('#fields [name=card_id]').value);
      const buyDate = $('#fields [name=date]').value;
      if (recalculate && c && buyDate) {
        $('#fields [name=first_month]').value = invoiceMonth(c, buyDate);
      }
      try {
        const parts = purchaseParts({
          group_id: 'preview',
          amount_cents: cents($('#fields [name=amount]').value),
          installments: Number(count.value),
          first_month: $('#fields [name=first_month]').value
        });
        const cardInfo = c ? ` (${c.name} fecha dia ${c.closing_day}, vence dia ${c.due_day})` : '';
        const list = parts.length <= 4
          ? parts.map(x => `${x.installment}/${x.installments}: ${money(x.amount_cents)} em ${monthText(x.invoice_month)}`).join(' · ')
          : `${parts.length}x de ${money(parts[0].amount_cents)} · de ${monthText(parts[0].invoice_month)} até ${monthText(parts[parts.length - 1].invoice_month)}`;
        preview.textContent = `${list}${cardInfo}. Entra nas faturas sem debitar do banco agora.`;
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
    field('principal', 'Valor da dívida cadastrada (R$)', 'text', p.principal_cents === undefined ? '' : amountText(p.principal_cents));
    field('monthly', 'Quanto pretende pagar por mês (R$)', 'text', p.monthly_cents === undefined ? '' : amountText(p.monthly_cents));
    field('due_date', 'Primeiro / próximo vencimento', 'date', p.due_date || today());
  }

  if (kind === 'rule') {
    field('name', 'Nome (ex.: aluguel, salário)', 'text', p.name);
    personField('De quem é esse compromisso?', p.person_id);
    field('type', 'Tipo', 'text', p.type || 'expense', types.slice(0, 2));
    field('amount', 'Valor mensal (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    field('category', 'Categoria', 'text', p.category || 'Moradia', [...CATEGORIES, 'Salário', 'Vale-refeição'].map(c => [c, c]));
    field('account_id', 'De qual conta sai / em qual conta entra?', 'text', p.account_id || '', accountOptions());
    field('start_date', 'Primeira ocorrência', 'date', p.start_date || today());
    field('end_date', 'Última ocorrência (opcional)', 'date', p.end_date || '');
  }

  if (kind === 'entry' || kind === 'settle') {
    const invoice = defaults.source === 'invoice' || p.type === 'card_payment';
    field('description', 'Descrição (ex.: Mercado, Salário, Uber)', 'text', p.description || '', null, true);
    personField(invoice ? 'Quem está pagando?' : 'Quem gastou / recebeu?', p.person_id);
    field('amount', invoice ? 'Quanto vai pagar agora? (R$)' : 'Valor (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    field('type', 'O que aconteceu?', 'text', invoice ? 'card_payment' : p.type || 'expense', invoice ? [['card_payment', 'Pagamento de fatura']] : types);
    field('category', 'Categoria', 'text', p.category || (p.type === 'income' ? 'Salário' : 'Outros'), [...new Set([...CATEGORIES, 'Salário', 'Vale-refeição', 'Renda extra', ...doc.entries.map(e => e.category).filter(Boolean)])].map(c => [c, c]));
    field('account_id', invoice ? 'De onde saiu o pagamento? (conta ou dinheiro vivo)' : 'Conta', 'text', p.account_id || '', accountOptions(invoice));
    field('destination_id', 'Para qual conta vai?', 'text', p.destination_id || '', accountOptions());
    field('date', kind === 'settle' ? 'Data do pagamento / recebimento' : p.status === 'planned' ? 'Quando vai acontecer?' : 'Data', 'date', kind === 'settle' ? today() : p.date || today());
    field('status', 'Situação', 'text', kind === 'settle' ? 'paid' : p.status || 'paid', [['paid', 'Já aconteceu / realizado'], ['planned', 'Ainda vai acontecer / previsto']]);

    const sync = () => {
      const type = $('#editor-form [name=type]').value;
      $('#editor-form [name=account_id]').parentElement.firstChild.textContent =
        type === 'income' ? 'Em qual conta o dinheiro entrou?' :
        type === 'card_payment' ? 'De onde saiu o pagamento? (conta ou dinheiro vivo)' :
        type === 'transfer' ? 'De qual conta vai sair?' :
        'De qual conta sai esse dinheiro?';
      const destination = $('#editor-form [name=destination_id]');
      destination.parentElement.hidden = type !== 'transfer';
      destination.required = type === 'transfer';
      $('#editor-form [name=category]').parentElement.hidden = ['transfer', 'card_payment'].includes(type);
      $('#editor-form [name=category]').required = !['transfer', 'card_payment'].includes(type);
      if (type === 'income' && $('#editor-form [name=category]').value === 'Outros') {
        $('#editor-form [name=category]').value = 'Salário';
      } else if (type === 'expense' && $('#editor-form [name=category]').value === 'Salário') {
        $('#editor-form [name=category]').value = 'Outros';
      }
    };
    $('#editor-form [name=type]').onchange = sync;
    sync();
    if (kind === 'settle' || invoice) {
      for (const name of ['type', 'status']) $('#editor-form [name=' + name + ']').disabled = true;
    }
    $('#fields').append(el('p', invoice
      ? 'Selecione a conta ou a carteira de dinheiro vivo usada neste pagamento. A fatura diminui e o saldo escolhido é debitado uma única vez.'
      : 'Dica: comece a digitar a descrição para reutilizar categorias e contas de lançamentos parecidos.', 'note full'));
    if (!invoice) wireDescriptionAutocomplete('entry');
  }

  $('#save-another').hidden = !['entry', 'purchase'].includes(kind) || p.type === 'card_payment';
  if (openModal) {
    rememberForm($('#editor'));
    $('#editor').showModal();
    queueMicrotask(() => $('#fields input:not([type=hidden]),#fields select')?.focus());
  }
}

async function remove(collection, id) {
  if (collection === 'people') {
    if (doc.people.length === 1) {
      notify('Mantenha seu próprio perfil. Você pode renomeá-lo.', true);
      return;
    }
    if ([...doc.accounts, ...doc.cards, ...doc.entries, ...doc.rules, ...doc.purchases].some(x => x.person_id === id)) {
      notify('Essa pessoa tem contas ou lançamentos vinculados. Reatribua os itens antes de remover.', true);
      return;
    }
  }
  if (collection === 'cards' && (doc.purchases.some(p => p.card_id === id) || doc.entries.some(e => e.card_id === id))) {
    notify('Este cartão tem compras ou pagamentos. Remova esses vínculos antes de excluir o cartão.', true);
    return;
  }
  const text = collection === 'accounts'
    ? 'Só é possível remover contas sem lançamentos ou contas fixas vinculadas.'
    : collection === 'debts'
      ? 'Só é possível remover dívidas sem pagamentos registrados.'
      : 'Esta ação remove o item. Você pode desfazer enquanto estiver nesta sessão.';
  if (!await askConfirm('Remover este item? ' + text)) return;
  try {
    change(() => {
      if (collection === 'accounts' && (doc.entries.some(e => e.account_id === id || e.destination_id === id) || doc.rules.some(r => r.account_id === id))) {
        throw Error('Esta conta tem itens vinculados. Remova ou altere os vínculos primeiro.');
      }
      if (collection === 'debts' && doc.entries.some(e => e.debt_id === id)) {
        throw Error('Esta dívida tem pagamentos vinculados.');
      }
      if (collection === 'rules') {
        for (const e of doc.entries) if (e.rule_id === id) { delete e.rule_id; delete e.scheduled_date; }
      }
      doc[collection] = doc[collection].filter(x => x.id !== id);
    });
    notify('Item removido. Você pode desfazer.');
  } catch (e) {
    notify(e.message, true);
  }
}

function settle(event) {
  edit('settle', null, { ...event, ...(event.source === 'invoice' ? { account_id: '' } : {}) });
}

async function loadStorageModal() {
  const recentsEl = $('#storage-recents');
  const browseEl = $('#storage-browser');
  recentsEl.replaceChildren(el('p', 'Carregando pastas do computador…', 'note'));
  browseEl.replaceChildren();
  try {
    const info = await (await fetch('/api/storage-info')).json();
    recentsEl.replaceChildren();

    const quickBox = el('div', undefined, 'storage-quick-card');
    quickBox.append(
      el('b', 'Pasta recomendada: ' + info.default_dir),
      el('span', 'Clique abaixo para criar/usar o arquivo padrão com salvamento automático, sem digitar caminhos.')
    );
    const quickBtn = button('Usar arquivo padrão (financas-da-casa.json)', async () => {
      try {
        await fetch('/api/ensure-dir', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dir: info.default_dir })
        });
        $('#save-path').value = info.suggested_path;
        await activateSavePath(info.suggested_path);
      } catch (err) {
        $('#settings-error').textContent = err.message;
      }
    }, 'primary');
    quickBox.append(quickBtn);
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
          button('Abrir este arquivo', async () => {
            try {
              if (await openDiskFile(file.path)) $('#settings').close();
            } catch (err) {
              $('#settings-error').textContent = err.message;
            }
          }, 'quiet'),
          button('Salvar aqui', () => {
            $('#save-path').value = file.path;
            activateSavePath(file.path);
          }, 'text-btn')
        );
        row.append(meta, acts);
        list.append(row);
      }
      recentsEl.append(list);
    }
    await browseFolder(info.quick_dirs[0]?.path || '');
  } catch {
    recentsEl.replaceChildren(el('p', 'Não foi possível listar pastas automaticamente. Use o campo de caminho abaixo ou Baixar JSON.', 'note'));
  }
}

async function browseFolder(dirPath = '') {
  const browseEl = $('#storage-browser');
  try {
    const res = await fetch('/api/browse-dir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir: dirPath || null })
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.detail);
    browseEl.replaceChildren();

    const head = el('div', undefined, 'storage-browser-head');
    head.append(el('small', 'Pasta atual: ' + data.dir));
    if (data.parent) head.append(button('⬆ Subir pasta', () => browseFolder(data.parent), 'text-btn'));
    browseEl.append(head);

    const grid = el('div', undefined, 'storage-chips');
    for (const d of data.dirs.slice(0, 24)) {
      grid.append(button('📁 ' + d.name, () => browseFolder(d.path), 'quiet'));
    }
    for (const f of data.files.slice(0, 24)) {
      grid.append(button('📄 ' + f.name, () => {
        $('#save-path').value = f.path;
        notify('Selecionado: ' + f.name + '. Clique em Abrir ou Salvar aqui.');
      }, 'quiet'));
    }
    if (!data.dirs.length && !data.files.length) {
      grid.append(el('span', 'Pasta vazia.', 'note'));
    }
    browseEl.append(grid);

    const useDirBtn = button('Usar esta pasta com nome "financas-da-casa.json"', () => {
      const sep = data.dir.includes('\\') ? '\\' : '/';
      $('#save-path').value = data.dir.replace(/[\\/]+$/, '') + sep + 'financas-da-casa.json';
    }, 'text-btn');
    browseEl.append(useDirBtn);
  } catch (err) {
    browseEl.replaceChildren(el('p', err.message, 'error'));
  }
}

async function activateSavePath(next) {
  if (!next) {
    $('#settings-error').textContent = 'Informe o caminho completo.';
    return;
  }
  const control = $('#enable-save');
  control.disabled = true;
  $('#settings-error').textContent = '';
  try {
    if (saveTask) await saveTask;
    const response = await fetch('/api/file-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: next }),
      signal: AbortSignal.timeout(15000)
    });
    const status = await response.json();
    if (!response.ok) throw Error(status.detail);
    if (!await askConfirm((status.exists ? 'Substituir o documento financeiro existente' : 'Criar um arquivo') + ' em ' + next + ' e ativar o salvamento automático?' + (status.exists ? ' A versão anterior será mantida em .json.bak.' : ''))) return;
    const old = { path, etag: fileEtag };
    path = next;
    fileEtag = status.etag;
    try {
      await saveDisk();
      cache();
      $('#settings').close();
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
