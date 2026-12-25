function renderCards() {
  const root = $('#card-cards');
  const detailRoot = $('#card-invoice-detail');
  const month = $('#card-month').value || today().slice(0, 7);
  const all = invoices(doc);

  if (!doc.cards.length) {
    root.replaceChildren();
    detailRoot.hidden = true;
    $('#cards-month-summary').textContent = '';
    empty(root, 'Cadastre os cartões da casa', 'Informe o dia de fechamento, o de vencimento e quanto já consta na fatura atual.');
    renderCardPurchasesTable();
    return;
  }

  if (!doc.cards.some(c => c.id === selectedCardId)) {
    selectedCardId = doc.cards[0].id;
  }

  // Monthly global totals across all cards
  const monthInvoices = doc.cards.map(c => invoiceDetails(doc, c.id, month));
  const sumTotal = monthInvoices.reduce((s, x) => s + x.total, 0);
  const sumPaid = monthInvoices.reduce((s, x) => s + x.paid, 0);
  const sumRemaining = monthInvoices.reduce((s, x) => s + x.remaining, 0);
  const barSummary = $('#cards-month-summary');
  barSummary.replaceChildren(
    document.createTextNode(`Em ${monthLongText(month)}: total de ${money(sumTotal)}, pago ${money(sumPaid)}, `),
    el('b', sumRemaining ? `falta ${money(sumRemaining)}` : 'nada a pagar'),
    document.createTextNode('.')
  );

  root.replaceChildren();
  for (const c of doc.cards) {
    const det = invoiceDetails(doc, c.id, month);
    const totalDebt = all.filter(i => i.card_id === c.id).reduce((s, i) => s + i.remaining, 0);
    const isSelected = c.id === selectedCardId;

    const open = () => { selectedCardId = c.id; renderCards(); };
    const card = el('article', undefined, 'credit-card' + (isSelected ? ' is-selected' : ''));
    card.onclick = e => { if (!e.target.closest('button')) open(); };

    const head = el('div', undefined, 'card-top');
    const title = el('h3');
    const name = button(c.name, () => { open(); $('#card-cards .is-selected .card-name')?.focus(); }, 'card-name');
    name.setAttribute('aria-pressed', String(isSelected));
    title.append(name);
    head.append(title, moreMenu(c.name, [
      ['Compra neste cartão', () => edit('purchase', null, { card_id: c.id })],
      ['Editar cartão', () => edit('card', c.id)],
      ['Excluir', () => remove('cards', c.id), 'danger-text']
    ]));
    card.append(
      head,
      el('p', [doc.people.length > 1 && personName(doc, c.person_id), c.last_four && 'final ' + c.last_four].filter(Boolean).join(', ') || 'Cartão de crédito'),
      el('div', money(det.remaining), 'amount'),
      el('p', det.total > 0
        ? det.remaining ? `vence em ${dayMonth(dueDate(c, month))}` + (det.paid ? `, já pagou ${money(det.paid)} de ${money(det.total)}` : `, fecha em ${dayMonth(closingDate(c, month))}`) : `Fatura de ${money(det.total)} quitada`
        : `Nada na fatura de ${monthText(month)}`)
    );

    const usage = cardUsage(doc, c);
    const limitBox = el('div', undefined, 'limit-box');
    if (usage.limit) {
      limitBox.append(
        meter(usage.pct, usage.level, 'Limite usado'),
        el('small', usage.available >= 0 ? `${money(usage.available)} livres do limite de ${money(usage.limit)}` : `Passou do limite em ${money(-usage.available)}`, usage.level === 'over' ? 'negative' : 'note-inline')
      );
    } else {
      limitBox.append(el('small', `${money(totalDebt)} comprometidos, contando as próximas parcelas. `, 'note-inline'), button('Informar limite', () => edit('card', c.id), 'text-btn inline'));
    }
    card.append(limitBox);
    root.append(card);
  }

  renderInvoiceDetail(month);
  renderCardPurchasesTable();
  }

function renderInvoiceDetail(month) {
  const detailRoot = $('#card-invoice-detail');
  const det = invoiceDetails(doc, selectedCardId, month);
  if (!det) {
    detailRoot.hidden = true;
    return;
  }
  detailRoot.hidden = false;
  detailRoot.replaceChildren();

  const header = el('div', undefined, 'panel-heading');
  const titleWrap = el('div');
  titleWrap.append(
    el('h2', `Fatura ${det.card.name} de ${monthLongText(month)}`),
    el('p', `Compras de ${dayMonth(cycleStart(det.card, month))} a ${dayMonth(addDays(det.closing_date, -1))}. Fecha em ${dayMonth(det.closing_date)} e vence em ${dayMonth(det.due_date)}.`)
  );
  const headActions = el('div', undefined, 'actions');
  headActions.append(
    button('Compra neste cartão', () => edit('purchase', null, { card_id: det.card.id }), 'quiet')
  );
  if (det.remaining > 0) {
    headActions.append(button('Pagar fatura', () => settle({
      type: 'card_payment',
      source: 'invoice',
      source_id: det.card.id,
      card_id: det.card.id,
      invoice_month: month,
      description: `Fatura ${det.card.name} (${monthText(month)})`,
      amount_cents: det.remaining,
      account_id: '',
      category: 'Fatura de cartão'
    }), 'primary'));
  }
  header.append(titleWrap, headActions);
  detailRoot.append(header);

  // A conta da fatura: o que já havia + compras − pagamentos = falta pagar
  const mathGrid = el('div', undefined, 'invoice-math-grid');
  const boxes = [
    ['Já estava na fatura', det.opening_debt, 'informado no cartão'],
    ['Mais compras e parcelas', det.purchases_total, det.purchases.length === 1 ? '1 item' : `${det.purchases.length} itens`],
    ['Menos pagamentos', det.paid, det.payments.length === 1 ? '1 pagamento' : `${det.payments.length} pagamentos`],
    ['Falta pagar', det.remaining, det.remaining === 0 && det.total > 0 ? 'fatura quitada' : `de ${money(det.total)}`]
  ];
  for (const [label, val, hint] of boxes) {
    const box = el('div', undefined, 'invoice-math-box');
    box.append(el('span', label), el('strong', money(val)), el('small', hint));
    mathGrid.append(box);
  }
  detailRoot.append(mathGrid);

  const cols = el('div', undefined, 'columns invoice-columns');

  const itemsBox = el('div');
  itemsBox.append(el('h3', 'Compras'));
  if (!det.purchases.length && det.opening_debt === 0) {
    itemsBox.append(el('p', 'Nenhuma compra caiu nesta fatura.', 'empty'));
  } else {
    const list = el('div');
    if (det.opening_debt > 0) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(el('b', 'Já estava na fatura'), el('small', 'valor de antes do MONEI'));
      row.append(el('span', '•', 'cat-badge'), d, el('strong', money(det.opening_debt)), moreMenu('valor que já estava na fatura', [['Editar cartão', () => edit('card', det.card.id)]]));
      list.append(row);
    }
    for (const p of det.purchases) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(
        el('b', p.description + (p.installments > 1 ? ` ${p.installment}/${p.installments}` : '')),
        el('small', [dateText(p.date), p.category || 'Compras', doc.people.length > 1 ? (p.split_people?.length > 1 ? 'dividido entre ' + p.split_people.map(id => personName(doc, id)).join(' e ') : personName(doc, p.person_id)) : '', tagsText(p.tags)].filter(Boolean).join(', '))
      );
      row.append(categoryBadge(p.category || 'Compras', 'expense'), d, el('strong', money(p.amount_cents)), moreMenu(p.description, [
        ['Editar', () => edit('purchase', p.group_id)],
        ['Excluir', () => deletePurchaseGroup(p.group_id), 'danger-text']
      ]));
      list.append(row);
    }
    itemsBox.append(list);
  }

  const payBox = el('div');
  payBox.append(el('h3', 'Pagamentos'));
  if (!det.payments.length) {
    payBox.append(el('p', det.remaining > 0 ? 'Nenhum ainda. Use “Pagar fatura” para dizer de qual conta saiu o dinheiro.' : 'Nada pendente.', 'empty'));
  } else {
    const list = el('div');
    for (const e of det.payments) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(el('b', accountName(e.account_id)), el('small', 'pago em ' + dateText(e.date)));
      row.append(d, el('strong', money(e.amount_cents)), moreMenu('pagamento de ' + dateText(e.date), [
        ['Editar', () => edit('entry', e.id)],
        ['Desfazer pagamento', () => remove('entries', e.id), 'danger-text']
      ]));
      list.append(row);
    }
    payBox.append(list);
  }

  cols.append(itemsBox, payBox);
  detailRoot.append(cols);
}

async function deletePurchaseGroup(groupId) {
  const parts = doc.purchases.filter(x => x.group_id === groupId);
  const total = parts.reduce((s, x) => s + x.amount_cents, 0);
  if (!await askConfirm(`Excluir “${parts[0]?.description}” ${money(total)}${parts.length > 1 ? ` e as ${parts.length} parcelas` : ''}?`, { title: 'Excluir compra', confirm: 'Excluir', danger: true })) return;
  try {
    change(() => {
      doc.purchases = doc.purchases.filter(x => x.group_id !== groupId);
    });
    notify('Compra excluída. Você pode desfazer.');
  } catch (e) {
    notify(e.message, true);
  }
}

function renderCardPurchasesTable() {
  const cardFilter = $('#purchases-card-filter');
  const selectedFilterCard = cardFilter.value;
  cardFilter.replaceChildren(new Option('Todos os cartões', ''));
  for (const c of doc.cards) cardFilter.append(new Option(cardLabel(doc, c), c.id));
  cardFilter.value = selectedFilterCard;

  const monthFilter = $('#purchases-month-filter').value;
  const query = $('#purchases-search').value.trim().toLocaleLowerCase('pt-BR');
  const mode = $('#purchases-view-mode').value || 'grouped';

  const head = $('#purchases-table-head');
  const rows = $('#purchase-rows');
  rows.replaceChildren();

  if (mode === 'grouped') {
    head.replaceChildren();
    const trHead = el('tr');
    for (const [h, cls] of [['Compra'], ['Cartão'], ['Parcelas'], ['Faturas'], ['Total', 'num'], ['']]) trHead.append(el('th', h, cls));
    head.append(trHead);

    const groups = purchaseGroups(doc).filter(g =>
      (!selectedFilterCard || g.card_id === selectedFilterCard) &&
      (!monthFilter || g.parts.some(p => p.invoice_month === monthFilter)) &&
      (!query || g.description.toLocaleLowerCase('pt-BR').includes(query) || g.category.toLocaleLowerCase('pt-BR').includes(query))
    );

    if (!groups.length) {
      const tr = el('tr');
      const td = cell('Nenhuma compra encontrada neste filtro.', 'c-main');
      td.colSpan = 6;
      tr.append(td);
      rows.append(tr);
      return;
    }

    for (const g of groups) {
      const tr = el('tr');
      const c = doc.cards.find(x => x.id === g.card_id);
      const desc = cell(undefined, 'c-main');
      desc.append(el('b', g.description), el('small', `${dateText(g.date)}, ${g.category}`));
      const cardCol = cell(c ? c.name : '—', 'c-hide');
      if (doc.people.length > 1) cardCol.append(el('small', 'Para ' + (g.split_people?.length > 1 ? g.split_people.map(id => personName(doc, id)).join(', ') : personName(doc, g.person_id))));
      const period = g.first_month === g.last_month
        ? monthText(g.first_month)
        : `${monthText(g.first_month)} a ${monthText(g.last_month)}`;
      const parcelInfo = g.installments === 1
        ? 'À vista'
        : `${g.installments}x de ${money(g.installment_cents)}`;
      const action = cell(undefined, 'c-act num');
      action.append(moreMenu(g.description, [
        ['Editar', () => edit('purchase', g.group_id)],
        ['Excluir', () => deletePurchaseGroup(g.group_id), 'danger-text']
      ]));
      tr.append(desc, cardCol, cell(parcelInfo, 'c-date'), cell(period, 'c-hide'), cell(money(g.total_cents), 'num c-val strong'), action,
        cell(`${c?.name || ''}, ${g.first_month === g.last_month ? 'fatura de ' + period : 'faturas de ' + period}`, 'c-wide phone-only'));
      rows.append(tr);
    }
  } else {
    head.replaceChildren();
    const trHead = el('tr');
    for (const [h, cls] of [['Compra'], ['Cartão'], ['Parcela'], ['Fatura'], ['Valor', 'num'], ['']]) trHead.append(el('th', h, cls));
    head.append(trHead);

    const list = [...doc.purchases].filter(p =>
      (!selectedFilterCard || p.card_id === selectedFilterCard) &&
      (!monthFilter || p.invoice_month === monthFilter) &&
      (!query || p.description.toLocaleLowerCase('pt-BR').includes(query) || (p.category || '').toLocaleLowerCase('pt-BR').includes(query))
    ).sort((a, b) => a.invoice_month.localeCompare(b.invoice_month) || a.description.localeCompare(b.description));

    if (!list.length) {
      const tr = el('tr');
      const td = cell('Nenhuma parcela encontrada neste filtro.', 'c-main');
      td.colSpan = 6;
      tr.append(td);
      rows.append(tr);
      return;
    }

    for (const p of list) {
      const tr = el('tr');
      const c = doc.cards.find(x => x.id === p.card_id);
      const desc = cell(undefined, 'c-main');
      desc.append(el('b', p.description), el('small', `${dateText(p.date)}, ${p.category || 'Compras'}`));
      const cardCol = cell(c ? c.name : '—', 'c-hide');
      if (doc.people.length > 1) cardCol.append(el('small', 'Para ' + personName(doc, p.person_id)));
      const action = cell(undefined, 'c-act num');
      action.append(moreMenu(p.description, [
        ['Editar compra', () => edit('purchase', p.group_id)],
        ['Excluir compra', () => deletePurchaseGroup(p.group_id), 'danger-text']
      ]));
      tr.append(desc, cardCol, cell(`${p.installment}/${p.installments}`, 'c-date'), cell(monthText(p.invoice_month), 'c-hide'), cell(money(p.amount_cents), 'num c-val strong'), action,
        cell(`${c?.name || ''}, fatura de ${monthText(p.invoice_month)}`, 'c-wide phone-only'));
      rows.append(tr);
    }
  }
}
