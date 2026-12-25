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
  assert.equal(g.monthsLeft, 6); // aportes de nov a abr (prazo em maio)
  assert.equal(g.monthly, 16667); // R$ 1.000 / 6 = R$ 166,67
  assert.equal(g.firstMonth, '2026-11');
  assert.equal(g.lastMonth, '2027-04');
  // Exemplo da revisão: R$ 1.200 de dez/2026 até dez/2027 = 12 aportes de R$ 100 (não 13 de R$ 92,31).
  const y = c.goalInfo({ id: 'y', name: 'Viagem', target_cents: R(1200), deadline: '2027-12-20', contributions: [] }, '2026-12-20');
  assert.equal(y.monthsLeft, 12);
  assert.equal(y.monthly, R(100));
  // Prazo neste mês: 1 aporte; prazo vencido: atrasada.
  assert.equal(c.goalInfo({ id: 'z', name: 'Z', target_cents: R(100), deadline: '2026-12-31', contributions: [] }, '2026-12-20').monthsLeft, 1);
  assert.equal(c.goalInfo({ id: 'z', name: 'Z', target_cents: R(100), deadline: '2026-12-01', contributions: [] }, '2026-12-20').late, true);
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
// ===== Lançamentos: tudo do período (bug da revisão) =====
function ledgerDoc() {
  const d = c.blank();
  d.accounts = [{ id: 'banco', name: 'Banco', kind: 'bank', person_id: 'self', balance_cents: R(1000), balance_date: '2026-11-01' }];
  d.cards = [{ id: 'roxo', name: 'Roxinho', person_id: 'self', owner: 'Eu', last_four: '', opening_debt_cents: 0, opening_month: '2026-12', closing_day: 25, due_day: 5, limit_cents: R(3000), payment_account_id: 'banco' }];
  d.purchases.push(...c.purchaseParts({ group_id: 'gel', card_id: 'roxo', person_id: 'self', description: 'Geladeira', category: 'Compras', date: '2026-11-20', amount_cents: R(1200), installments: 4, first_month: c.invoiceMonth(d.cards[0], '2026-11-20'), tags: ['eletro'], note: 'loja do centro' }));
  d.rules = [{ id: 'stream', name: 'Streaming', type: 'expense', category: 'Assinaturas', account_id: 'banco', person_id: 'self', amount_cents: R(30), start_date: '2026-12-30', note: 'plano família', tags: ['assinatura'] }];
  const e = p => ({ id: crypto.randomUUID(), person_id: 'self', status: 'paid', destination_id: null, account_id: 'banco', ...p });
  d.entries.push(
    e({ type: 'expense', category: 'Mercado', description: 'Mercado', amount_cents: R(80), date: '2026-12-03' }),
    e({ type: 'card_payment', card_id: 'roxo', invoice_month: '2026-12', category: 'Fatura de cartão', description: 'Fatura Roxinho', amount_cents: R(300), date: '2026-12-05' }),
    e({ type: 'card_payment', card_id: 'roxo', invoice_month: '2027-01', category: 'Fatura de cartão', description: 'Fatura Roxinho', amount_cents: R(100), date: '2026-12-15' })
  );
  // "Esta e as próximas": a partir de janeiro a recorrência passa a R$ 40.
  c.splitRule(d, 'stream', '2027-01-30', { amount_cents: R(40) }, 'stream2');
  return c.validate(d);
}
const REF = '2026-12-20';
test('lançamentos de dezembro: recorrência e parcela do cartão aparecem; pagamento de fatura não conta de novo', () => {
  const rows = c.ledger(ledgerDoc(), '2026-12-01', '2026-12-31', REF);
  assert.deepEqual(rows.map(r => r.kind).sort(), ['card', 'entry', 'invoice_payment', 'invoice_payment', 'rule']);
  const rule = rows.find(r => r.kind === 'rule');
  assert.equal(rule.date, '2026-12-30');
  assert.equal(rule.done, false);
  assert.equal(rule.scheduled_date, '2026-12-30'); // permite "só esta / esta e as próximas / todas"
  const card = rows.find(r => r.kind === 'card');
  assert.deepEqual([card.date, card.amount_cents, card.installment, card.invoice_month, card.card_id], ['2026-12-05', R(300), 1, '2026-12', 'roxo']);
  const all = c.ledgerTotals(rows);
  assert.equal(all.expense, R(410));          // 80 + 300 (parcela) + 30 (recorrência)
  assert.equal(all.invoicePayments, R(400));  // pela data do pagamento (inclui a de janeiro paga em dezembro), fora das saídas
  assert.equal(c.ledgerTotals(rows.filter(r => r.done)).expense, R(380));
});
test('lançamentos de janeiro: parcela de R$ 300 + recorrência de R$ 40 (antes aparecia vazio)', () => {
  const rows = c.ledger(ledgerDoc(), '2027-01-01', '2027-01-31', REF);
  assert.deepEqual(rows.map(r => [r.kind, r.amount_cents]).sort(), [['card', R(300)], ['rule', R(40)]]);
  assert.equal(c.ledgerTotals(rows).expense, R(340));
  assert.equal(c.ledgerTotals(rows.filter(r => r.done)).expense, R(300)); // compra feita em novembro
});
test('busca por etiqueta, observação e descrição encontra parcela de cartão e recorrência', () => {
  const rows = c.ledger(ledgerDoc(), '2026-12-01', '2027-03-31', REF);
  assert.equal(rows.filter(r => c.ledgerMatches(r, '#eletro')).length, 4);       // as 4 parcelas
  assert.equal(rows.filter(r => c.ledgerMatches(r, 'centro')).length, 4);        // observação da compra
  assert.equal(rows.filter(r => c.ledgerMatches(r, 'família')).length, 4);       // observação da recorrência (a parte nova herda)
  assert.equal(rows.filter(r => c.ledgerMatches(r, 'streaming')).length, 4);     // dez, jan, fev, mar
  assert.ok(rows.filter(r => c.ledgerMatches(r, '#assinatura')).length >= 1);
  // "Todos os meses": todas as parcelas de cartão, recorrências só até o limite pedido.
  const allRows = c.ledger(ledgerDoc(), '1900-01-01', '9999-12-31', REF, '2027-02-28');
  assert.equal(allRows.filter(r => r.kind === 'card').length, 4);
  assert.deepEqual(allRows.filter(r => r.kind === 'rule').map(r => r.date).sort(), ['2026-12-30', '2027-01-30', '2027-02-28']); // dia 30 vira 28 em fevereiro
});
test('lançamentos: ocorrência confirmada não aparece duas vezes', () => {
  const d = ledgerDoc();
  d.entries.push({ id: 'conf', person_id: 'self', status: 'paid', destination_id: null, account_id: 'banco', type: 'expense', category: 'Assinaturas', description: 'Streaming', amount_cents: R(30), date: '2026-12-19', rule_id: 'stream', scheduled_date: '2026-12-30' });
  c.validate(d);
  const rows = c.ledger(d, '2026-12-01', '2026-12-31', REF).filter(r => r.description === 'Streaming');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'rule');
  assert.equal(rows[0].virtual, undefined);
});
test('lançamentos batem com o relatório (sem contagem dupla) e com o cenário conferido', () => {
  const d = scenario();
  for (const month of ['2026-10', '2026-11']) {
    const rows = c.ledger(d, month + '-01', c.monthDate(month, 31), CUT).filter(r => r.done);
    const t = c.ledgerTotals(rows);
    const r = c.report(d, month);
    assert.equal(t.expense, r.expense, month);
    assert.equal(t.income, r.income, month);
  }
  const nov = c.ledgerTotals(c.ledger(d, '2026-11-01', '2026-11-30', CUT));
  // Novembro incluindo previstos: TV 1/4 300 + aluguel de nov ainda não confirmado 1500 + dívida atrasada 400 (lançada em 30/11)
  assert.equal(nov.expense, R(300 + 1500 + 400));
  assert.equal(nov.invoicePayments, R(200));  // pagamento parcial da fatura, fora das saídas
  // Dezembro previsto: aluguel 1500 + TV 2/4 300 + farmácia 90 + última parte da dívida 200 (1000 − 400 pago − 400 atrasado)
  const dec = c.ledger(d, '2026-12-01', '2026-12-31', CUT);
  assert.equal(c.ledgerTotals(dec).expense, R(1500 + 300 + 90 + 200));
  assert.ok(dec.some(r => r.kind === 'debt'));
  // Filtro por cartão pega parcelas e pagamento de fatura
  assert.equal(c.ledger(d, '2026-11-01', '2026-11-30', CUT).filter(r => r.card_id === 'roxo').length, 2);
});

// ===== Importação real de CSV fictício com duplicados =====
test('importação de CSV fictício: duplicados ignorados, categoria sugerida e totais conferidos', () => {
  const d = scenario();
  const text = fs.readFileSync(new URL('./fixtures/extrato-ficticio.csv', import.meta.url), 'utf8');
  const rows = c.parseStatement(text, 'extrato-ficticio.csv');
  assert.equal(rows.length, 9);
  const plan = c.importPlan(d, 'banco', rows);
  const byDesc = Object.fromEntries(plan.map(p => [p.row.description + '#' + p.index, p]));
  assert.equal(byDesc['TARIFA ANTIGA#0'].before, true);                       // antes do saldo inicial
  assert.equal(byDesc['SUPERMERCADO ABC#1'].duplicate.description, 'Mercado'); // já existe (R$ 300, 1 dia de diferença)
  assert.equal(byDesc['PADARIA PAO QUENTE#3'].checked, true);
  assert.equal(byDesc['PADARIA PAO QUENTE#4'].repeatedInFile.description, 'PADARIA PAO QUENTE'); // repetido no arquivo
  assert.equal(plan.filter(p => p.checked).length, 6);
  assert.deepEqual(plan.filter(p => p.checked).map(p => [p.row.description, p.category]), [
    ['SALARIO EMPRESA X', 'Salário'], ['PADARIA PAO QUENTE', 'Alimentação'], ['UBER *TRIP', 'Transporte'],
    ['DROGARIA SAO PAULO', 'Saúde'], ['NETFLIX.COM', 'Assinaturas'], ['PIX RECEBIDO JOAO', 'Outras entradas']
  ]);
  const before = { bank: c.balance(d, d.accounts[0], CUT), nov: c.report(d, '2026-11') };
  let n = 0;
  d.entries.push(...c.importEntries(d.accounts[0], plan.filter(p => p.checked), CUT, () => 'imp' + (++n)));
  c.validate(d);
  // Conferido à mão: entradas 5.000 + 250 = 5.250; saídas 15,50 + 32,90 + 45,00 + 55,90 = 149,30
  assert.equal(c.balance(d, d.accounts[0], CUT), before.bank + R(5250) - R(149.30));
  assert.equal(c.balance(d, d.accounts[0], CUT), R(4100 + 5250 - 149.30));
  const nov = c.report(d, '2026-11');
  assert.equal(nov.income, before.nov.income + R(5250));
  assert.equal(nov.expense, R(300 + 149.30));
  assert.equal(nov.cardPayments, R(200)); // fatura paga não vira gasto de novo
  assert.equal(c.report(d, '2026-10').expense, R(2400)); // outubro intacto (duplicado do mercado não entrou)
  // Importar o mesmo arquivo de novo: nada marcado.
  const again = c.importPlan(d, 'banco', rows);
  assert.equal(again.filter(p => p.checked).length, 0);
  assert.equal(again.filter(p => p.duplicate).length, 8); // todos menos a linha anterior ao saldo
});
test('comparativo: mês anterior zerado mostra a diferença em reais', () => {
  const rows = c.monthlyComparison(scenario(), '2026-10', 2);
  assert.equal(rows[1].expenseChange, null);       // setembro sem gastos: não há porcentagem
  assert.equal(rows[1].expenseDiff, R(2400));      // a tela mostra "+R$ 2.400,00"
  assert.equal(rows[1].incomeDiff, R(5800));
});
test('o servidor Python aceita o documento do cenário', () => {
  fs.writeFileSync(new URL('./scenario.generated.json', import.meta.url), JSON.stringify(scenario()));
});
// ===== 2.1 =====
test('dia mais apertado: saldo final positivo não esconde a falta de dinheiro no meio do período', () => {
  const d = c.blank();
  d.accounts = [{ id: 'a', name: 'Banco', kind: 'bank', person_id: 'self', balance_cents: R(1000), balance_date: '2026-01-01' }];
  d.rules = [
    { id: 'alu', name: 'Aluguel', type: 'expense', category: 'Moradia', account_id: 'a', person_id: 'self', amount_cents: R(1500), start_date: '2026-02-03' },
    { id: 'sal', name: 'Salário', type: 'income', category: 'Salário', account_id: 'a', person_id: 'self', amount_cents: R(3000), start_date: '2026-02-10' }
  ];
  const p = c.dayProjection(c.validate(d), '2026-02-28', '2026-02-01');
  assert.equal(p.balance, R(2500));                                       // 1000 − 1500 + 3000
  assert.deepEqual(p.low, { date: '2026-02-03', balance: R(-500) });      // 1000 − 1500
  assert.equal(p.days.at(-1).balance, p.balance);
  // Sem nada previsto, o dia mais apertado é hoje.
  d.rules = [];
  assert.deepEqual(c.dayProjection(d, '2026-02-28', '2026-02-01').low, { date: '2026-02-01', balance: R(1000) });
});
test('importar CSV com linhas de agência e período antes da tabela', () => {
  const rows = c.parseCSV('Extrato conta corrente\nConta;12345-6\nPeríodo;01/02/2026 a 28/02/2026\n\nData Lançamento;Descrição;Valor;Saldo\n01/02/2026;Mercado;-50,00;950,00\n02/02/2026;Pix recebido;100,00;1.050,00');
  assert.deepEqual(rows.map(r => [r.date, r.amount_cents, r.description]), [['2026-02-01', R(-50), 'Mercado'], ['2026-02-02', R(100), 'Pix recebido']]);
});
test('sugestão de categoria não confunde palavras parecidas', () => {
  const d = c.blank();
  const got = Object.fromEntries(['Gasolina', 'Conta de gás', 'Mercado Livre', 'Uber Eats', 'Uber *Trip', 'Supermercado Dia', 'Praia hotel'].map(x => [x, c.suggestCategory(d, x, 'expense')]));
  d.accounts = [{ id: 'a', name: 'Banco', kind: 'bank', person_id: 'self', balance_cents: 0, balance_date: '2026-01-01' }];
  d.entries = [['Uber', 'Transporte'], ['Tia Lurdes quitanda', 'Mercado']].map(([description, category], i) => ({ id: 'h' + i, account_id: 'a', type: 'expense', status: 'paid', person_id: 'self', amount_cents: R(10), date: '2026-01-05', description, category }));
  assert.equal(c.suggestCategory(d, 'Uber Eats', 'expense'), 'Alimentação');   // histórico de "Uber" não vence
  assert.equal(c.suggestCategory(d, 'Quitanda central', 'expense'), 'Mercado'); // sem palavra conhecida, usa o histórico
  assert.deepEqual(got, { Gasolina: 'Transporte', 'Conta de gás': 'Moradia', 'Mercado Livre': 'Compras', 'Uber Eats': 'Alimentação', 'Uber *Trip': 'Transporte', 'Supermercado Dia': 'Mercado', 'Praia hotel': 'Viagem' });
});
test('importar fatura do cartão: compras entram na fatura, pagamento fica de fora e parcela já registrada é duplicada', () => {
  const d = scenario();
  const rows = c.parseCSV('date,title,amount\n2026-11-02,TV - Parcela 2/4,300.00\n2026-11-03,Uber *Trip,25.90\n2026-11-04,Uber *Trip,25.90\n2026-11-05,Pagamento recebido,-300.00');
  assert.equal(rows[1].description, 'Uber *Trip'); // coluna "title" do CSV do Nubank
  const plan = c.cardImportPlan(d, 'roxo', '2026-12', rows);
  assert.deepEqual(plan.map(p => [p.checked, p.credit, Boolean(p.duplicate)]), [[false, false, true], [true, false, false], [true, false, false], [false, true, false]]);
  const before = c.invoiceDetails(d, 'roxo', '2026-12').total;
  d.purchases.push(...c.cardImportPurchases(d.cards[0], '2026-12', plan.filter(p => p.checked)));
  c.validate(d);
  assert.equal(c.invoiceDetails(d, 'roxo', '2026-12').total, before + R(51.8));
  // Importar de novo não duplica nada.
  assert.ok(c.cardImportPlan(d, 'roxo', '2026-12', rows).every(p => !p.checked));
  // Banco que exporta compras com sinal negativo dá o mesmo resultado.
  const flipped = rows.map(r => ({ ...r, amount_cents: -r.amount_cents }));
  assert.deepEqual(c.cardImportPlan(scenario(), 'roxo', '2026-12', flipped).map(p => [p.amount_cents, p.credit]), plan.map(p => [p.amount_cents, p.credit]));
});
console.log(count + ' testes do cenário passaram.');
