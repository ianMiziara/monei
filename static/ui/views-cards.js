function renderCards() {
  const root = $('#card-cards');
  const detailRoot = $('#card-invoice-detail');
  const month = $('#card-month').value || today().slice(0, 7);
  const all = invoices(doc);

  if (!doc.cards.length) {
    root.replaceChildren();
    detailRoot.hidden = true;
    empty(root, 'Cadastre os cartões da casa', 'Ex.: Nubank — Eu, PicPay — Mãe. Informe dia de fechamento, vencimento e quanto já consta na fatura inicial.');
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
    el('span', `Faturas de ${monthLongText(month)}: Total ${money(sumTotal)} · Pago ${money(sumPaid)} · `),
    el('b', `Falta pagar ${money(sumRemaining)}`, sumRemaining > 0 ? 'negative' : '')
  );

  root.replaceChildren();
  for (const c of doc.cards) {
    const det = invoiceDetails(doc, c.id, month);
    const totalDebt = all.filter(i => i.card_id === c.id).reduce((s, i) => s + i.remaining, 0);
    const isSelected = c.id === selectedCardId;

    const card = el('article', undefined, 'account-card credit-card selectable-card' + (isSelected ? ' is-selected' : ''));
    card.onclick = e => {
      if (e.target.closest('button')) return;
      selectedCardId = c.id;
      renderCards();
    };

    const topRow = el('div', undefined, 'panel-heading');
    topRow.append(
      el('span', doc.people.length > 1 ? personName(doc, c.person_id) : (c.last_four ? '•••• ' + c.last_four : 'Cartão'), 'pill done'),
      el('span', isSelected ? 'Selecionado' : 'Clique para abrir', 'pill' + (isSelected ? ' done' : ''))
    );

    const progressPct = det.total > 0 ? Math.min(100, Math.round((det.paid / det.total) * 100)) : 0;
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = (isPrivate() ? 0 : progressPct) + '%';
    track.append(fill);
    const usage = cardUsage(doc, c);
    const limitBox = el('div', undefined, 'limit-box');
    if (usage.limit) {
      const lt = el('div', undefined, 'bar-track meter');
      const lf = el('div', undefined, 'bar-fill level-' + usage.level);
      lf.style.width = (isPrivate() ? 0 : Math.min(100, usage.pct)) + '%';
      lt.append(lf);
      lt.setAttribute('role', 'meter');
      lt.setAttribute('aria-valuemin', '0');
      lt.setAttribute('aria-valuemax', '100');
      if (!isPrivate()) lt.setAttribute('aria-valuenow', String(Math.round(usage.pct)));
      lt.setAttribute('aria-label', 'Limite usado');
      limitBox.append(
        el('small', `Limite usado: ${isPrivate() ? '' : Math.round(usage.pct) + '% · '}${money(usage.used)} de ${money(usage.limit)}`, usage.level === 'over' ? 'negative' : ''),
        lt,
        el('small', usage.available >= 0 ? `Disponível: ${money(usage.available)}` : `Acima do limite em ${money(-usage.available)}`, 'note-inline')
      );
    } else {
      limitBox.append(el('small', 'Comprometido no cartão (com parcelas futuras): ' + money(totalDebt), 'note-inline'), button('Informar limite', () => edit('card', c.id), 'text-btn'));
    }

    card.append(
      topRow,
      el('h3', c.name),
      el('span', c.last_four ? '•••• ' + c.last_four : 'Sem 4 dígitos', 'card-digits'),
      el('p', `Fatura de ${monthText(month)} · Fecha ${dateText(closingDate(c, month))} · Vence ${dateText(dueDate(c, month))}`),
      el('div', money(det.remaining), 'amount'),
      el('p', det.total > 0
        ? `Total da fatura: ${money(det.total)} · Já pago: ${money(det.paid)} ${isPrivate() ? '' : `(${progressPct}%)`}`
        : 'Nenhuma compra ou saldo nesta fatura.'),
      track,
      limitBox
    );

    const actions = el('div', undefined, 'actions');
    if (det.remaining > 0) {
      actions.append(button('Pagar fatura', () => settle({
        type: 'card_payment',
        source: 'invoice',
        source_id: c.id,
        card_id: c.id,
        invoice_month: month,
        description: `Fatura ${c.name} (${monthText(month)})`,
        amount_cents: det.remaining,
        account_id: '',
        category: 'Fatura de cartão'
      }), 'primary'));
    }
    actions.append(
      button('+ Compra', () => edit('purchase', null, { card_id: c.id })),
      button('Editar cartão', () => edit('card', c.id)),
      button('Excluir', () => remove('cards', c.id), 'text-btn danger-text')
    );
    card.append(actions);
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
    el('span', 'DETALHAMENTO DA FATURA', 'eyebrow'),
    el('h2', `${det.card.name}${det.card.last_four ? ' •••• ' + det.card.last_four : ''} · ${monthLongText(month)}`),
    el('p', `${doc.people.length > 1 ? 'Titular: ' + personName(doc, det.card.person_id) + ' · ' : ''}Fecha ${dateText(det.closing_date)} · Vence ${dateText(det.due_date)} · Compras de ${dateText(cycleStart(det.card, month))} a ${dateText(addDays(det.closing_date, -1))}`)
  );
  const headActions = el('div', undefined, 'actions');
  headActions.append(
    button('+ Compra neste cartão', () => edit('purchase', null, { card_id: det.card.id }), 'quiet')
  );
  if (det.remaining > 0) {
    headActions.append(button('Pagar fatura (' + money(det.remaining) + ')', () => settle({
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

  // 4-step Invoice Math Strip
  const mathGrid = el('div', undefined, 'invoice-math-grid');
  const boxes = [
    ['Saldo inicial nesta fatura', det.opening_debt, 'Valor pré-existente cadastrado no cartão'],
    ['+ Compras e parcelas do mês', det.purchases_total, `${det.purchases.length} lançamento(s) nesta fatura`],
    ['− Pagamentos já feitos', det.paid, `${det.payments.length} pagamento(s) registrados`],
    ['= Falta pagar', det.remaining, det.remaining === 0 && det.total > 0 ? 'Fatura quitada!' : `Total bruto: ${money(det.total)}`]
  ];
  for (const [label, val, hint] of boxes) {
    const box = el('div', undefined, 'invoice-math-box');
    box.append(el('span', label), el('strong', money(val), label.startsWith('=') && val > 0 ? 'negative' : ''), el('small', hint));
    mathGrid.append(box);
  }
  detailRoot.append(mathGrid);

  // Columns: Purchases in this invoice + Payments in this invoice
  const cols = el('div', undefined, 'columns invoice-columns');

  const itemsBox = el('div');
  itemsBox.append(el('h3', `Itens da fatura (${det.purchases.length + (det.opening_debt > 0 ? 1 : 0)})`));
  if (!det.purchases.length && det.opening_debt === 0) {
    empty(itemsBox, 'Fatura zerada neste mês', 'Nenhuma compra ou saldo inicial caiu nesta fatura.');
  } else {
    const list = el('div', undefined, 'invoice-items-list');
    if (det.opening_debt > 0) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(el('b', 'Saldo inicial informado no cartão'), el('small', 'Valor pré-existente · alterável em "Editar cartão"'));
      row.append(el('div', '●', 'icon'), d, el('strong', money(det.opening_debt)), button('Editar cartão', () => edit('card', det.card.id)));
      list.append(row);
    }
    for (const p of det.purchases) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(
        el('b', `${p.description} (${p.installment}/${p.installments})`),
        el('small', [`Compra em ${dateText(p.date)}`, p.category || 'Compras', doc.people.length > 1 ? (p.split_people?.length > 1 ? 'dividido: ' + p.split_people.map(id => personName(doc, id)).join(', ') : personName(doc, p.person_id)) : '', tagsText(p.tags)].filter(Boolean).join(' · '))
      );
      const acts = el('div', undefined, 'item-actions');
      acts.append(
        button('Editar', () => edit('purchase', p.group_id)),
        button('Excluir', () => deletePurchaseGroup(p.group_id), 'text-btn danger-text')
      );
      row.append(categoryBadge(p.category || 'Compras', 'expense'), d, el('strong', money(p.amount_cents)), acts);
      list.append(row);
    }
    itemsBox.append(list);
  }

  const payBox = el('div');
  payBox.append(el('h3', `Pagamentos desta fatura (${det.payments.length})`));
  if (!det.payments.length) {
    empty(payBox, 'Nenhum pagamento registrado', det.remaining > 0 ? 'Use "Pagar fatura" para registrar de qual conta saiu o dinheiro.' : 'Sem saldo pendente para pagar.');
  } else {
    const list = el('div', undefined, 'invoice-items-list');
    for (const e of det.payments) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(el('b', 'Pagamento de ' + money(e.amount_cents)), el('small', `Pago em ${dateText(e.date)} · saiu de ${accountName(e.account_id)}`));
      const acts = el('div', undefined, 'item-actions');
      acts.append(
        button('Editar', () => edit('entry', e.id)),
        button('Desfazer pagamento', () => remove('entries', e.id), 'text-btn danger-text')
      );
      row.append(el('div', '✓', 'icon'), d, el('strong', money(e.amount_cents)), acts);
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
    for (const h of ['Compra', 'Cartão / comprador', 'Parcelas', 'Período das faturas', 'Total da compra', '']) {
      trHead.append(el('th', h));
    }
    head.append(trHead);

    const groups = purchaseGroups(doc).filter(g =>
      (!selectedFilterCard || g.card_id === selectedFilterCard) &&
      (!monthFilter || g.parts.some(p => p.invoice_month === monthFilter)) &&
      (!query || g.description.toLocaleLowerCase('pt-BR').includes(query) || g.category.toLocaleLowerCase('pt-BR').includes(query))
    );

    if (!groups.length) {
      const tr = el('tr');
      const td = el('td', 'Nenhuma compra encontrada neste filtro.');
      td.colSpan = 6;
      tr.append(td);
      rows.append(tr);
      return;
    }

    for (const g of groups) {
      const tr = el('tr');
      const c = doc.cards.find(x => x.id === g.card_id);
      const desc = el('td');
      desc.append(el('b', g.description), el('small', `${dateText(g.date)} · ${g.category}`));
      const cardCol = el('td', c ? c.name : '—');
      if (doc.people.length > 1) cardCol.append(el('small', 'Para ' + (g.split_people?.length > 1 ? g.split_people.map(id => personName(doc, id)).join(', ') : personName(doc, g.person_id))));
      const period = g.first_month === g.last_month
        ? monthText(g.first_month)
        : `${monthText(g.first_month)} → ${monthText(g.last_month)}`;
      const parcelInfo = g.installments === 1
        ? 'À vista'
        : `${g.installments}x de ${money(g.installment_cents)}`;
      const action = el('td');
      action.append(
        button('Editar', () => edit('purchase', g.group_id)),
        button('Excluir', () => deletePurchaseGroup(g.group_id), 'text-btn danger-text')
      );
      tr.append(desc, cardCol, el('td', parcelInfo), el('td', period), el('td', money(g.total_cents)), action);
      rows.append(tr);
    }
  } else {
    head.replaceChildren();
    const trHead = el('tr');
    for (const h of ['Compra', 'Cartão / comprador', 'Parcela', 'Fatura', 'Valor', '']) {
      trHead.append(el('th', h));
    }
    head.append(trHead);

    const list = [...doc.purchases].filter(p =>
      (!selectedFilterCard || p.card_id === selectedFilterCard) &&
      (!monthFilter || p.invoice_month === monthFilter) &&
      (!query || p.description.toLocaleLowerCase('pt-BR').includes(query) || (p.category || '').toLocaleLowerCase('pt-BR').includes(query))
    ).sort((a, b) => a.invoice_month.localeCompare(b.invoice_month) || a.description.localeCompare(b.description));

    if (!list.length) {
      const tr = el('tr');
      const td = el('td', 'Nenhuma parcela encontrada neste filtro.');
      td.colSpan = 6;
      tr.append(td);
      rows.append(tr);
      return;
    }

    for (const p of list) {
      const tr = el('tr');
      const c = doc.cards.find(x => x.id === p.card_id);
      const desc = el('td');
      desc.append(el('b', p.description), el('small', `${dateText(p.date)} · ${p.category || 'Compras'}`));
      const cardCol = el('td', c ? c.name : '—');
      if (doc.people.length > 1) cardCol.append(el('small', 'Para ' + personName(doc, p.person_id)));
      const action = el('td');
      action.append(
        button('Editar', () => edit('purchase', p.group_id)),
        button('Excluir', () => deletePurchaseGroup(p.group_id), 'text-btn danger-text')
      );
      tr.append(desc, cardCol, el('td', `${p.installment}/${p.installments}`), el('td', monthText(p.invoice_month)), el('td', money(p.amount_cents)), action);
      rows.append(tr);
    }
  }
}
