// Importar extrato OFX/CSV: prévia, detecção de duplicados e sugestão de categoria.
let statementRows = [];
let statementName = '';

function openStatement() {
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
    showStatement();
  } catch (error) {
    notify('Não foi possível ler o extrato: ' + error.message, true);
  }
};

function showStatement(accountId) {
  const body = $('#statement-body');
  body.replaceChildren();
  const cashAccounts = doc.accounts;
  const account = cashAccounts.find(a => a.id === accountId) || cashAccounts.find(a => a.kind === 'bank') || cashAccounts[0];
  const top = el('div', undefined, 'statement-top');
  const label = el('label', 'Esse extrato é de qual conta?');
  const select = el('select');
  for (const a of cashAccounts) select.append(new Option(a.name + (doc.people.length > 1 ? ' · ' + a.owner : ''), a.id));
  select.value = account.id;
  select.onchange = () => showStatement(select.value);
  label.append(select);
  top.append(label, el('p', `${statementName}: ${statementRows.length} lançamento(s) encontrados. Confira a categoria sugerida. Possíveis duplicados vêm desmarcados.`, 'note'));
  body.append(top);

  const wrap = el('div', undefined, 'table-wrap statement-table');
  const table = el('table');
  const head = el('tr');
  for (const h of ['', 'Data', 'Descrição', 'Valor', 'Categoria', 'Situação']) head.append(el('th', h));
  table.append(head);
  const controls = [];
  for (const row of statementRows) {
    const type = row.amount_cents > 0 ? 'income' : 'expense';
    const duplicate = findDuplicate(doc, account.id, row);
    const before = row.date < account.balance_date;
    const tr = el('tr', undefined, duplicate ? 'is-duplicate' : before ? 'is-disabled' : '');
    const check = el('input');
    check.type = 'checkbox';
    check.checked = !duplicate && !before;
    check.disabled = before;
    check.setAttribute('aria-label', 'Importar ' + row.description);
    const cat = el('select');
    for (const [v, t] of categoryOptions(type)) cat.append(new Option(t, v));
    cat.value = suggestCategory(doc, row.description, type);
    const status = before ? `Antes do saldo inicial (${dateText(account.balance_date)}) — já está no saldo` : duplicate ? `Possível duplicado: “${duplicate.description}” em ${dateText(duplicate.date)}` : 'Novo';
    const checkCell = el('td');
    checkCell.append(check);
    const catCell = el('td');
    catCell.append(cat);
    tr.append(checkCell, el('td', dateText(row.date)), el('td', row.description), el('td', signedMoney(row.amount_cents), type === 'income' ? 'amount-pos' : 'amount-neg'), catCell, el('td', status, duplicate || before ? 'warn-text' : 'note-inline'));
    table.append(tr);
    controls.push({ row, check, cat, type });
  }
  wrap.append(table);
  body.append(wrap);

  const actions = el('div', undefined, 'dialog-actions');
  const importBtn = button('', () => importStatement(account, controls), 'primary');
  const sync = () => {
    const n = controls.filter(c => c.check.checked).length;
    importBtn.textContent = `Importar ${n} lançamento(s)`;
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
      for (const { row, cat, type } of chosen) {
        doc.entries.push({
          id: crypto.randomUUID(),
          account_id: account.id,
          person_id: account.person_id,
          description: row.description,
          amount_cents: Math.abs(row.amount_cents),
          type,
          category: cat.value,
          date: row.date,
          status: row.date > today() ? 'planned' : 'paid',
          destination_id: null,
          import_id: importKey(account.id, row)
        });
      }
    });
    $('#statement').close();
    notify(`${chosen.length} lançamento(s) importado(s) para ${account.name}. Use “Desfazer” se algo saiu errado.`);
    view('entries');
  } catch (error) {
    notify('Não foi possível importar: ' + error.message, true);
  }
}

$('#statement-close').onclick = () => $('#statement').close();
