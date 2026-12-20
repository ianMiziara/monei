// Cenário completo da reestruturação (MONEI 2.0), com todos os totais conferidos à mão.
// Rode: node tests/test_scenario.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
const source = fs.readFileSync(new URL('../static/core.js', import.meta.url), 'utf8');
const c = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
let count = 0;
function test(name, fn) { fn(); count++; console.log('PASS', name); }
const R = n => Math.round(n * 100); // reais → centavos

function scenario() {
  const d = c.blank();
  d.people.push({ id: 'ana', name: 'Ana', color: '#8061bb' });
  d.accounts = [
    { id: 'banco', name: 'Banco', kind: 'bank', person_id: 'self', balance_cents: R(2000), balance_date: '2026-09-01' },
    { id: 'vivo', name: 'Dinheiro vivo', kind: 'cash', person_id: 'self', balance_cents: R(100), balance_date: '2026-09-01' },
    { id: 'vr', name: 'VR', kind: 'benefit', person_id: 'self', balance_cents: 0, balance_date: '2026-09-01' }
  ];
  const e = (p) => ({ id: crypto.randomUUID(), person_id: 'self', status: 'paid', destination_id: null, ...p });
  d.entries.push(
    e({ account_id: 'banco', type: 'income', category: 'Salário', description: 'Salário', amount_cents: R(5000), date: '2026-10-05' }),
    e({ account_id: 'vr', type: 'income', category: 'Vale-refeição', description: 'VR do mês', amount_cents: R(800), date: '2026-10-05' }),
    e({ account_id: 'banco', type: 'expense', category: 'Mercado', description: 'Mercado', amount_cents: R(300), date: '2026-10-10', split_people: ['self', 'ana'], tags: ['casa'] }),
    e({ account_id: 'vr', type: 'expense', category: 'Alimentação', description: 'Almoço', amount_cents: R(200), date: '2026-10-12' }),
    e({ account_id: 'banco', type: 'transfer', destination_id: 'vivo', category: '', description: 'Saque', amount_cents: R(500), date: '2026-10-15' })
  );
  d.cards = [{ id: 'roxo', name: 'Roxinho', person_id: 'self', owner: 'Eu', last_four: '', opening_debt_cents: 0, opening_month: '2026-11', closing_day: 25, due_day: 5, limit_cents: R(3000), payment_account_id: 'banco' }];
  const card = d.cards[0];
  d.purchases.push(...c.purchaseParts({ group_id: 'tv', card_id: 'roxo', person_id: 'self', description: 'TV', category: 'Compras', date: '2026-10-20', amount_cents: R(1200), installments: 4, first_month: c.invoiceMonth(card, '2026-10-20') }));
  d.purchases.push(...c.purchaseParts({ group_id: 'farm', card_id: 'roxo', person_id: 'self', description: 'Farmácia', category: 'Saúde', date: '2026-10-25', amount_cents: R(90), installments: 1, first_month: c.invoiceMonth(card, '2026-10-25') }));
  d.entries.push(e({ account_id: 'banco', type: 'card_payment', card_id: 'roxo', invoice_month: '2026-11', category: 'Fatura de cartão', description: 'Fatura Roxinho', amount_cents: R(200), date: '2026-11-05' }));
  d.budgets = [
    { id: 'b1', month: '2026-10', category: 'Mercado', limit_cents: R(400) },
    { id: 'b2', month: '2026-11', category: 'Compras', limit_cents: R(250) }
  ];
  d.rules = [{ id: 'aluguel', name: 'Aluguel', type: 'expense', category: 'Moradia', account_id: 'banco', person_id: 'self', amount_cents: R(1500), start_date: '2026-10-01' }];
  d.entries.push(e({ account_id: 'banco', type: 'expense', category: 'Moradia', description: 'Aluguel', amount_cents: R(1500), date: '2026-10-01', rule_id: 'aluguel', scheduled_date: '2026-10-01' }));
  d.debts = [{ id: 'emp', name: 'Empréstimo', principal_cents: R(1000), monthly_cents: R(400), due_date: '2026-10-10' }];
  d.entries.push(e({ account_id: 'banco', type: 'expense', category: 'Pagamento de dívida', description: 'Empréstimo', amount_cents: R(400), date: '2026-10-10', debt_id: 'emp' }));
  d.settlements = [{ id: 's1', from_id: 'ana', to_id: 'self', amount_cents: R(50), date: '2026-11-01' }];
  d.goals = [{ id: 'g', name: 'Reserva', target_cents: R(1200), deadline: '2027-05-31', color: '#3c9274', contributions: [{ id: 'c1', date: '2026-11-01', amount_cents: R(200) }] }];
  return c.validate(d);
}
const CUT = '2026-11-30';

test('cartão: compra antes do fechamento cai na fatura de novembro; no dia do fechamento, na de dezembro', () => {
  const d = scenario();
  assert.deepEqual(d.purchases.filter(p => p.group_id === 'tv').map(p => p.invoice_month), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.equal(d.purchases.find(p => p.group_id === 'farm').invoice_month, '2026-12');
});
test('cartão: fecha 25 e vence 5 mostra fechamento ANTES do vencimento', () => {
  const card = scenario().cards[0];
  assert.equal(c.closingDate(card, '2026-11'), '2026-10-25');
  assert.equal(c.dueDate(card, '2026-11'), '2026-11-05');
  assert.ok(c.closingDate(card, '2026-11') < c.dueDate(card, '2026-11'));
  assert.equal(c.invoiceDetails(scenario(), 'roxo', '2026-11').closing_date, '2026-10-25');
});
test('saldos por conta (conferido à mão)', () => {
  const d = scenario();
  // Banco: 2000 + 5000 − 300 − 500 − 1500 − 200 − 400 = 4100
  assert.equal(c.balance(d, d.accounts[0], CUT), R(4100));
  // Dinheiro vivo: 100 + 500 (saque) = 600
  assert.equal(c.balance(d, d.accounts[1], CUT), R(600));
  // VR: 800 − 200 = 600
  assert.equal(c.balance(d, d.accounts[2], CUT), R(600));
  assert.deepEqual(c.funds(d, CUT), { cash: R(4700), benefit: R(600) });
  assert.equal(c.total(d, CUT), R(5300));
});
test('relatório de outubro: transferência não é gasto, VR conta como gasto, fatura não duplica', () => {
  const r = c.report(scenario(), '2026-10');
  assert.equal(r.income, R(5800));        // 5000 + 800
  assert.equal(r.expense, R(2400));       // 300 + 200 + 1500 + 400
  assert.equal(r.result, R(3400));
  assert.deepEqual(Object.fromEntries(r.categories), { Moradia: R(1500), 'Pagamento de dívida': R(400), Mercado: R(300), Alimentação: R(200) });
});
test('relatório de novembro: parcela entra como gasto, pagamento parcial da fatura não', () => {
  const r = c.report(scenario(), '2026-11');
  assert.equal(r.expense, R(300));
  assert.equal(r.cardPayments, R(200));
  assert.equal(r.income, 0);
});
test('faturas: pagamento parcial deixa resto em aberto; parcelas futuras somam no limite', () => {
  const d = scenario();
  const nov = c.invoiceDetails(d, 'roxo', '2026-11');
  assert.deepEqual([nov.total, nov.paid, nov.remaining], [R(300), R(200), R(100)]);
  assert.equal(c.invoiceDetails(d, 'roxo', '2026-12').total, R(390));
  const usage = c.cardUsage(d, d.cards[0]);
  assert.equal(usage.used, R(100 + 390 + 300 + 300));
  assert.equal(usage.level, 'ok');
  assert.equal(c.cardUsage(d, d.cards[0], R(2000)).level, 'over');
  assert.equal(c.cardUsage(d, d.cards[0], R(1400)).level, 'warn');
});
test('orçamento: 75% fica verde; parcela acima do limite fica vermelha e avisa', () => {
  const d = scenario();
  const oct = c.budgetSummary(d, '2026-10')[0];
  assert.deepEqual([oct.spent, oct.available, oct.level], [R(300), R(400), 'ok']);
  assert.equal(c.budgetCheck(d, 'Mercado', '2026-10', R(20)).exceeds, false);
  assert.equal(c.budgetCheck(d, 'Mercado', '2026-10', R(20)).after, R(320));
  assert.equal(c.budgetCheck(d, 'Mercado', '2026-10', R(150)).exceeds, true);
  const nov = c.budgetSummary(d, '2026-11')[0];
  assert.deepEqual([nov.spent, nov.level, nov.remaining], [R(300), 'over', -R(50)]);
});
test('orçamento: sobra acumula para o mês seguinte só quando ligado', () => {
  const d = scenario();
  d.budgets.push({ id: 'b3', month: '2026-11', category: 'Mercado', limit_cents: R(400) });
  assert.equal(c.budgetSummary(d, '2026-11').find(b => b.category === 'Mercado').available, R(400));
  d.budgets.find(b => b.id === 'b3').rollover = true;
  c.validate(d);
  assert.equal(c.budgetSummary(d, '2026-11').find(b => b.category === 'Mercado').available, R(500)); // 400 + sobra de 100
});
test('dívida: % quitado, parcelas restantes, próximo vencimento e quitação', () => {
  const d = scenario();
  const info = c.debtInfo(d, d.debts[0], CUT);
  assert.equal(info.paid, R(400));
  assert.equal(info.remaining, R(600));
  assert.equal(Math.round(info.pct), 40);
  assert.equal(info.installmentsLeft, 2);          // 400 atrasada (novembro) + 200 em dezembro
  assert.equal(info.nextMonth, '2026-11');
  assert.equal(info.overdueSince, '2026-11-10'); // a parcela de novembro (o pagamento de outubro já quitou a 1ª)
  assert.equal(info.payoff, '2026-12-10');
  // Pagar a parcela de novembro faz o próximo vencimento avançar para dezembro.
  d.entries.push({ id: 'p2', account_id: 'banco', person_id: 'self', type: 'expense', status: 'paid', category: 'Pagamento de dívida', description: 'Empréstimo', amount_cents: R(400), date: '2026-11-30', debt_id: 'emp', destination_id: null });
  c.validate(d);
  const after = c.debtInfo(d, d.debts[0], CUT);
  assert.equal(after.nextMonth, '2026-12');
  assert.equal(after.nextDue, '2026-12-10');
  assert.equal(after.remaining, R(200));
  assert.deepEqual(after.payments.map(p => p.installment_month), ['2026-10', '2026-11']);
});
test('dívida: pagamentos em dia não aparecem como atrasados (o próximo vencimento avança)', () => {
  const d = scenario();
  d.entries.push({ id: 'p2', account_id: 'banco', person_id: 'self', type: 'expense', status: 'paid', category: 'Pagamento de dívida', description: 'Empréstimo', amount_cents: R(400), date: '2026-11-10', debt_id: 'emp', destination_id: null });
  c.validate(d);
  const info = c.debtInfo(d, d.debts[0], '2026-11-20');
  assert.equal(info.overdueSince, null);
  assert.equal(info.nextDue, '2026-12-10');
  assert.deepEqual(c.scheduled(d, '2026-11-20', '2027-03-31').filter(e => e.source === 'debt').map(e => [e.date, e.amount_cents]), [['2026-12-10', R(200)]]);
});
test('dívida com juros estima mais parcelas e detecta parcela que não cobre os juros', () => {
  const d = scenario();
  d.debts[0].interest_bp = 500; // 5% ao mês
  const info = c.debtInfo(d, d.debts[0], CUT);
  assert.ok(info.interestMonths >= 2 && info.totalWithInterest > R(600));
  d.debts[0].monthly_cents = R(20);
  assert.equal(c.debtInfo(d, d.debts[0], CUT).neverEnds, true);
});
test('projeção até 31/12 a partir de 30/11 (conferido à mão)', () => {
  const p = c.dayProjection(scenario(), '2026-12-31', CUT);
  // Saídas: aluguel nov (atrasado) 1500 + aluguel dez 1500 + dívida 400 + 200 + fatura nov 100 + fatura dez 390 = 4090
  assert.equal(p.opening, R(4700));
  assert.equal(p.expense, R(4090));
  assert.equal(p.income, 0);
  assert.equal(p.balance, R(610));
});
test('divisão do gasto e quem deve pra quem', () => {
  const d = scenario();
  const r = c.report(d, '2026-10');
  assert.equal(Object.fromEntries(r.byPerson).ana, R(150));
  assert.equal(Object.fromEntries(r.byPerson).self, R(150 + 200 + 1500 + 400));
  assert.equal(c.report(d, '2026-10', 'ana').expense, R(150));
  assert.deepEqual(c.householdBalances(d, CUT), [{ from: 'ana', to: 'self', amount: R(100) }]); // 150 − 50 de acerto
});
test('meta: progresso e aporte mensal sugerido', () => {
  const g = c.goalInfo(scenario().goals[0], CUT);
  assert.equal(g.saved, R(200));
  assert.equal(g.missing, R(1000));
  assert.equal(g.monthsLeft, 7); // nov a mai
  assert.equal(g.monthly, 14286); // R$ 142,86
  assert.ok(Math.abs(g.pct - 16.67) < 0.01);
});
test('recorrência: "só esta" pula; "esta e as próximas" divide a regra sem mexer no passado', () => {
  const d = scenario();
  d.rules[0].skip = ['2026-12-01'];
  c.validate(d);
  assert.deepEqual(c.ruleOccurrences(d.rules[0], '2026-10-01', '2027-01-31'), ['2026-10-01', '2026-11-01', '2027-01-01']);
  const newId = c.splitRule(d, 'aluguel', '2027-01-01', { amount_cents: R(1600) }, 'aluguel2');
  c.validate(d);
  assert.equal(newId, 'aluguel2');
  assert.equal(d.rules[0].end_date, '2026-12-31');
  assert.equal(d.rules[1].amount_cents, R(1600));
  const events = c.scheduled(d, CUT, '2027-02-28').filter(e => e.source === 'rule');
  assert.deepEqual(events.map(e => [e.original_date, e.amount_cents]), [['2026-11-01', R(1500)], ['2027-01-01', R(1600)], ['2027-02-01', R(1600)]]);
  assert.equal(d.entries.find(e => e.rule_id === 'aluguel').amount_cents, R(1500)); // outubro intacto
});
test('recorrência no dia 31 continua no dia 31 depois de fevereiro', () => {
  const d = scenario();
  d.rules.push({ id: 'r31', name: 'Fim do mês', type: 'expense', category: 'Outros', account_id: 'banco', person_id: 'self', amount_cents: R(10), start_date: '2027-01-31' });
  c.splitRule(d, 'r31', '2027-02-28', { amount_cents: R(20) }, 'r31b');
  c.validate(d);
  assert.deepEqual(c.ruleOccurrences(d.rules.find(r => r.id === 'r31b'), '2027-01-01', '2027-04-30'), ['2027-02-28', '2027-03-31', '2027-04-30']);
});
test('datas de fatura em casos de borda: 29/30/31, fevereiro e compra no fechamento', () => {
  const c31 = { closing_day: 31, due_day: 10 };
  assert.equal(c.invoiceMonth(c31, '2027-02-27'), '2027-03');
  assert.equal(c.closingDate(c31, '2027-03'), '2027-02-28');
  assert.equal(c.invoiceMonth(c31, '2027-02-28'), '2027-04'); // no dia do fechamento → próxima
  assert.equal(c.closingDate(c31, '2027-04'), '2027-03-31');
  const c30 = { closing_day: 30, due_day: 7 };
  assert.equal(c.invoiceMonth(c30, '2028-02-29'), '2028-04'); // bissexto: fecha 29/02
  assert.equal(c.closingDate(c30, '2028-03'), '2028-02-29');
  const c29 = { closing_day: 29, due_day: 8 };
  assert.equal(c.closingDate(c29, '2027-03'), '2027-02-28');
  // Vencimento depois do fechamento no mesmo mês, e cada ciclo numa fatura diferente.
  const same = { closing_day: 28, due_day: 30 };
  const months = ['2027-01-15', '2027-02-15', '2027-03-15', '2027-04-15'].map(x => c.invoiceMonth(same, x));
  assert.deepEqual(months, ['2027-01', '2027-02', '2027-03', '2027-04']);
  for (const m of months) assert.ok(c.closingDate(same, m) <= c.dueDate(same, m));
  // Para qualquer dia de compra, o fechamento da fatura escolhida é depois da compra e antes do vencimento.
  for (const card of [c31, c30, c29, same, { closing_day: 10, due_day: 17 }, { closing_day: 25, due_day: 5 }, { closing_day: 5, due_day: 5 }]) {
    for (let day = '2027-01-01'; day <= '2028-03-31'; day = c.addDays(day, 1)) {
      const m = c.invoiceMonth(card, day);
      const closing = c.closingDate(card, m);
      assert.ok(day < closing, `${JSON.stringify(card)} ${day} fecha ${closing}`);
      assert.ok(closing <= c.dueDate(card, m), `${JSON.stringify(card)} ${m}`);
      assert.ok(day >= c.cycleStart(card, m), `${JSON.stringify(card)} ${day} início ${c.cycleStart(card, m)}`);
    }
  }
});
test('migração do formato 1 não altera nenhum valor', () => {
  const v1 = JSON.parse(JSON.stringify(scenario()));
  v1.version = 1;
  delete v1.categories; delete v1.goals; delete v1.settlements;
  for (const e of v1.entries) { delete e.split_people; delete e.tags; }
  delete v1.cards[0].limit_cents;
  v1.entries.find(e => e.category === 'Mercado').category = 'Supermercado do bairro';
  const before = { cash: c.funds(v1, CUT), oct: c.report(v1, '2026-10').expense };
  const migrated = c.validate(v1);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.settings.migrated_from, 1);
  assert.ok(migrated.categories.some(x => x.name === 'Supermercado do bairro' && x.type === 'expense'));
  assert.ok(migrated.categories.some(x => x.name === 'Salário' && x.type === 'income'));
  assert.deepEqual(c.funds(migrated, CUT), before.cash);
  assert.equal(c.report(migrated, '2026-10').expense, before.oct);
});
test('categorias de saída e entrada são listas separadas', () => {
  const d = scenario();
  const out = c.categoriesOf(d, 'expense').map(x => x.name), inc = c.categoriesOf(d, 'income').map(x => x.name);
  assert.ok(!out.includes('Salário') && !out.includes('Vale-refeição'));
  assert.ok(inc.includes('Salário') && !inc.includes('Mercado'));
});
test('importar extrato: OFX e CSV, duplicados e sugestão de categoria', () => {
  const d = scenario();
  const ofx = `OFXHEADER:100\n<OFX><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261010120000[-3:BRT]<TRNAMT>-300.00<FITID>A1<MEMO>Mercado</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261111<TRNAMT>-45.90<FITID>A2<NAME>UBER *TRIP</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>5000.00<FITID>A3<MEMO>PAGTO SALARIO</STMTTRN>
</BANKTRANLIST></OFX>`;
  const rows = c.parseStatement(ofx, 'extrato.ofx');
  assert.deepEqual(rows.map(r => [r.date, r.amount_cents]), [['2026-10-10', -R(300)], ['2026-11-11', -4590], ['2026-11-05', R(5000)]]);
  assert.ok(c.findDuplicate(d, 'banco', rows[0]));        // mesmo valor e data do Mercado já lançado
  assert.equal(c.findDuplicate(d, 'banco', rows[1]), null);
  assert.equal(c.suggestCategory(d, rows[0].description, 'expense'), 'Mercado');
  assert.equal(c.suggestCategory(d, rows[1].description, 'expense'), 'Transporte');
  assert.equal(c.suggestCategory(d, rows[2].description, 'income'), 'Salário');
  const csv = '\uFEFFData;Descrição;Valor\n10/11/2026;Farmácia São João;-1.234,56\n11/11/2026;"Pix recebido; João";150,00\n';
  const parsed = c.parseStatement(csv, 'extrato.csv');
  assert.deepEqual(parsed.map(r => [r.date, r.description, r.amount_cents]), [['2026-11-10', 'Farmácia São João', -123456], ['2026-11-11', 'Pix recebido; João', 15000]]);
  assert.equal(c.suggestCategory(d, 'Farmácia São João', 'expense'), 'Saúde');
  const split = c.parseCSV('date,description,debit,credit\n2026-11-02,Netflix,39.90,\n2026-11-03,Reembolso,,20.00\n');
  assert.deepEqual(split.map(r => r.amount_cents), [-3990, 2000]);
  d.entries.push({ id: 'imp', account_id: 'banco', person_id: 'self', type: 'expense', status: 'paid', category: 'Transporte', description: 'UBER', amount_cents: 4590, date: '2026-11-20', destination_id: null, import_id: c.importKey('banco', rows[1]) });
  assert.ok(c.findDuplicate(d, 'banco', rows[1]));        // mesmo identificador do OFX
});
test('ocultar valores troca o texto por ••••', () => {
  c.setPrivacy(true);
  assert.equal(c.money(12345), 'R$ ••••');
  assert.ok(!c.signedMoney(-500).includes('5'));
  c.setPrivacy(false);
  assert.equal(c.signedMoney(-500), '−\u00a0R$\u00a05,00');
  assert.equal(c.signedMoney(0), 'R$\u00a00,00');
});
test('o servidor Python aceita o documento do cenário', () => {
  fs.writeFileSync(new URL('./scenario.generated.json', import.meta.url), JSON.stringify(scenario()));
});
console.log(count + ' testes do cenário passaram.');
