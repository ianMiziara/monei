// Importar extrato OFX/CSV: prévia, detecção de duplicados e sugestão de categoria.
let statementRows = [];
let statementName = '';
let statementTarget = '';

// target: conta ou cartão que já vem escolhido na prévia.
function openStatement(target = '') {
  statementTarget = target;
  if (!doc.accounts.length) {
    notify('Cadastre a conta do banco antes de importar o extrato.');
    startOnboarding();
    return;
  }
  $('#statement-input').click();
}

async function readStatementFile(file) {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

$('#statement-input').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 5000000) throw Error('Arquivo maior que 5 MB.');
    statementRows = parseStatement(await readStatementFile(file), file.name).slice(0, 2000);
    statementName = file.name;
    showStatement(statementTarget);
  } catch (error) {
    notify('Não foi possível ler o extrato: ' + error.message, true);
  }
};

// Mês da fatura sugerido: o ciclo em que cai a compra mais recente do arquivo.
function suggestedInvoiceMonth(card) {
  const sign = statementRows.filter(r => r.amount_cents > 0).length * 2 >= statementRows.length ? 1 : -1;
  const dates = statementRows.filter(r => r.amount_cents * sign > 0).map(r => r.date).sort();
  return invoiceMonth(card, dates.at(-1) || today());
}

function showStatement(targetId, month) {
  const body = $('#statement-body');
  body.replaceChildren();
  const card = doc.cards.find(c => c.id === targetId);
  const account = doc.accounts.find(a => a.id === targetId) || doc.accounts.find(a => a.kind === 'bank') || doc.accounts[0];
  const top = el('div', undefined, 'statement-top');
  const label = el('label', 'De onde é esse arquivo?');
  const select = el('select');
  select.id = 'statement-target';
  for (const [title, options] of [['Extrato da conta', doc.accounts.map(a => [a.name + (doc.people.length > 1 ? ' (' + a.owner + ')' : ''), a.id])], ['Fatura do cartão', doc.cards.map(c => [cardLabel(doc, c), c.id])]]) {
    if (!options.length) continue;
    const group = document.createElement('optgroup');
    group.label = title;
    for (const [name, id] of options) group.append(new Option(name, id));
    select.append(group);
  }
  select.value = card ? card.id : account.id;
  select.onchange = () => showStatement(select.value);
  label.append(select);
  top.append(label);
  if (card) {
    month ||= suggestedInvoiceMonth(card);
    const monthLabel = el('label', 'Essa fatura vence em');
    const monthInput = el('input');
    monthInput.type = 'month';
    monthInput.id = 'statement-month';
    monthInput.value = month;
    monthInput.onchange = () => showStatement(card.id, monthInput.value);
    monthLabel.append(monthInput);
    top.append(monthLabel);
    if (card.opening_debt_cents && card.opening_month === month) top.append(el('p', `Atenção: você já informou ${money(card.opening_debt_cents)} como valor inicial desta fatura. Se importar as mesmas compras, elas contam duas vezes. Zere o valor inicial em “Editar cartão” antes.`, 'warn-text'));
  }
  top.append(el('p', `${statementName}: ${statementRows.length} lançamento(s) encontrados. Confira a categoria sugerida. Possíveis duplicados vêm desmarcados.`, 'note'));
  body.append(top);

  const wrap = el('div', undefined, 'statement-table');
  const table = el('table', undefined, 'stack');
  const head = el('thead'), headRow = el('tr'), rows = el('tbody');
  for (const [h, cls] of [[''], ['Data'], ['Descrição'], ['Valor', 'num'], ['Categoria'], ['Situação']]) headRow.append(el('th', h, cls));
  head.append(headRow);
  table.append(head, rows);
  const controls = [];
  const plan = card ? cardImportPlan(doc, card.id, month, statementRows) : importPlan(doc, account.id, statementRows);
  for (const item of plan) {
    const { row, duplicate, repeatedInFile, before, credit } = item;
    const type = card ? 'expense' : item.type;
    const tr = el('tr', undefined, duplicate || repeatedInFile ? 'is-duplicate' : before || credit ? 'is-disabled' : '');
    const check = el('input');
    check.type = 'checkbox';
    check.checked = item.checked;
    check.disabled = Boolean(before || credit);
    check.setAttribute('aria-label', 'Importar ' + row.description);
    const cat = el('select');
    for (const [v, t] of categoryOptions(type)) cat.append(new Option(t, v));
    cat.value = item.category;
    const status = credit ? 'Pagamento ou estorno: não é compra, fica de fora'
      : before ? `Antes do saldo inicial (${dateText(account.balance_date)}): já está no saldo`
      : duplicate ? `Possível duplicado: “${duplicate.description}” em ${dateText(duplicate.date)} já está no MONEI`
      : repeatedInFile ? 'Repetido no próprio arquivo (marque se forem mesmo dois gastos)' : 'Novo';
    const checkCell = el('td');
    checkCell.append(check);
    cat.setAttribute('aria-label', 'Categoria de ' + row.description);
    const catCell = cell(undefined, 'c-cat');
    catCell.append(cat);
    tr.append(checkCell, cell(dateText(row.date), 'c-date'), cell(row.description, 'c-main'), cell(signedMoney(card ? (credit ? 1 : -1) * item.amount_cents : row.amount_cents), 'num c-val strong ' + (type === 'income' || credit ? 'amount-pos' : '')), catCell, cell(status, 'c-wide ' + (duplicate || repeatedInFile || before || credit ? 'amber-text' : 'note-inline')));
    rows.append(tr);
    controls.push({ item, check, cat });
  }
  wrap.append(table);
  body.append(wrap);

  const actions = el('div', undefined, 'dialog-actions');
  const importBtn = button('', () => card ? importInvoice(card, month, controls) : importStatement(account, controls), 'primary');
  const sync = () => {
    const n = controls.filter(c => c.check.checked).length;
    importBtn.textContent = `Importar ${n} ${card ? 'compra(s)' : 'lançamento(s)'}`;
    importBtn.disabled = !n;
  };
  table.addEventListener('change', sync);
  sync();
  actions.append(button('Cancelar', () => $('#statement').close(), 'quiet'), importBtn);
  body.append(actions);
  if (!$('#statement').open) $('#statement').showModal();
}

function importStatement(account, controls) {
  const chosen = controls.filter(c => c.check.checked);
  try {
    change(() => {
      doc.entries.push(...importEntries(account, chosen.map(c => ({ ...c.item, category: c.cat.value }))));
    });
    $('#statement').close();
    notify(`${chosen.length} lançamento(s) importado(s) para ${account.name}. Use “Desfazer” se algo saiu errado.`);
    view('entries');
  } catch (error) {
    notify('Não foi possível importar: ' + error.message, true);
  }
}

// Cada linha vira uma compra à vista na fatura escolhida (a fatura do banco já traz só a parcela do mês).
function importInvoice(card, month, controls) {
  const chosen = controls.filter(c => c.check.checked);
  try {
    change(() => {
      doc.purchases.push(...cardImportPurchases(card, month, chosen.map(c => ({ ...c.item, category: c.cat.value }))));
    });
    $('#statement').close();
    notify(`${chosen.length} compra(s) importada(s) na fatura de ${monthText(month)} do ${card.name}. Use “Desfazer” se algo saiu errado.`);
    openInvoice(card.id, month);
  } catch (error) {
    notify('Não foi possível importar: ' + error.message, true);
  }
}

$('#statement-close').onclick = () => $('#statement').close();
