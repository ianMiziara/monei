"""Financial invariants for the local JSON API (integer cents only)."""
from datetime import date
from collections import defaultdict
import calendar
import re

LIMIT = 9_000_000_000_000
COLLECTIONS = ('accounts', 'entries', 'rules', 'debts', 'cards', 'purchases', 'people', 'budgets')

def check(condition, message):
    if not condition:
        raise ValueError(message)

def amount(value, positive=True):
    return type(value) is int and abs(value) <= LIMIT and (not positive or value > 0)

def text(value):
    return isinstance(value, str) and bool(value.strip()) and len(value) <= 500

def day(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        return False
    try:
        return date.fromisoformat(value).year >= 1900
    except ValueError:
        return False

def month(value):
    return isinstance(value, str) and bool(re.fullmatch(r'\d{4}-(0[1-9]|1[0-2])', value)) and int(value[:4]) >= 1900

def month_number(value):
    return int(value[:4]) * 12 + int(value[5:7])

def validate(doc):
    check(isinstance(doc, dict) and doc.get('format') == 'personal-finance-json' and type(doc.get('version')) is int and doc['version'] == 1, 'JSON financeiro incompatível.')
    check('settings' not in doc or isinstance(doc['settings'],dict), 'Configurações inválidas.')
    indexes = {}
    gross = 0
    for key in COLLECTIONS:
        rows = doc.get(key, [] if key in ('cards','purchases','people','budgets') else None)
        check(isinstance(rows, list) and len(rows) <= 100000, 'Coleção inválida: ' + key)
        index = {}
        for row in rows:
            check(isinstance(row, dict) and text(row.get('id')), 'Identificador inválido em ' + key)
            check(row['id'] not in index, 'Identificador duplicado em ' + key)
            index[row['id']] = row
            for field, value in row.items():
                if field.endswith('_cents'):
                    check(amount(value, False), 'Valor monetário inválido: ' + field)
                    gross += abs(value)
                if field in ('name','description','owner','category'):
                    check(isinstance(value,str) and len(value)<=500, 'Texto inválido: '+field)
        indexes[key] = index
    check(gross <= LIMIT, 'A soma dos valores excede o limite seguro do documento.')
    accounts, cards, rules, debts = (indexes[k] for k in ('accounts','cards','rules','debts'))
    people = indexes['people']
    if 'people' in doc:
        check(bool(people), 'Mantenha ao menos uma pessoa.')
        names=set()
        for p in people.values():
            check(text(p.get('name')) and len(p['name'])<=60 and isinstance(p.get('color'),str) and re.fullmatch(r'#[0-9a-fA-F]{6}',p['color']), 'Pessoa inválida.')
            name=p['name'].strip().lower()
            check(name not in names, 'Nome de pessoa repetido.')
            names.add(name)
    for key in ('accounts','cards','entries','rules','purchases'):
        for row in indexes[key].values():
            if row.get('person_id') is not None:
                check(row['person_id'] in people, 'Pessoa não encontrada.')
    for a in accounts.values():
        check(text(a.get('name')) and amount(a.get('balance_cents'),False) and day(a.get('balance_date')) and a.get('kind','bank') in ('bank','cash','benefit'), 'Conta inválida.')
    totals, paid = defaultdict(int), defaultdict(int)
    for c in cards.values():
        check(text(c.get('name')) and amount(c.get('opening_debt_cents'),False) and c['opening_debt_cents']>=0 and month(c.get('opening_month')), 'Cartão inválido.')
        for field in ('closing_day','due_day'):
            check(type(c.get(field)) is int and 1<=c[field]<=31, 'Dia do cartão inválido.')
        if c.get('last_four'):
            check(isinstance(c['last_four'],str) and re.fullmatch(r'\d{4}',c['last_four']), 'Final do cartão inválido.')
        if c.get('payment_account_id'):
            check(c['payment_account_id'] in accounts and accounts[c['payment_account_id']].get('kind')!='benefit', 'Conta da fatura inválida.')
        totals[(c['id'],c['opening_month'])] += c['opening_debt_cents']
    groups=defaultdict(list)
    for p in indexes['purchases'].values():
        check(p.get('card_id') in cards and text(p.get('description')) and day(p.get('date')) and month(p.get('invoice_month')) and amount(p.get('amount_cents')) and text(p.get('group_id')), 'Compra inválida.')
        check(type(p.get('installments')) is int and 1<=p['installments']<=120 and type(p.get('installment')) is int and 1<=p['installment']<=p['installments'], 'Parcela inválida.')
        totals[(p['card_id'],p['invoice_month'])] += p['amount_cents']
        groups[p['group_id']].append(p)
    for rows in groups.values():
        rows.sort(key=lambda p:p['installment'])
        first=rows[0]
        check(len(rows)==first['installments'], 'Compra com parcelas faltantes.')
        for n,p in enumerate(rows,1):
            check(p['installment']==n and all(p.get(k)==first.get(k) for k in ('card_id','person_id','date','description','category','installments')) and month_number(p['invoice_month'])==month_number(first['invoice_month'])+n-1, 'Grupo de parcelas inconsistente.')
    for r in rules.values():
        check(r.get('account_id') in accounts and text(r.get('name')) and amount(r.get('amount_cents')) and r.get('type') in ('income','expense') and day(r.get('start_date')), 'Recorrência inválida.')
        check(r['start_date']>=accounts[r['account_id']]['balance_date'], 'Recorrência anterior ao saldo inicial.')
        check(not r.get('end_date') or day(r['end_date']) and r['end_date']>=r['start_date'], 'Intervalo de recorrência inválido.')
    debt_payments=defaultdict(int)
    occurrences=set()
    for e in indexes['entries'].values():
        check(e.get('account_id') in accounts and text(e.get('description')) and amount(e.get('amount_cents')) and day(e.get('date')) and e.get('type') in ('income','expense','transfer','card_payment') and e.get('status') in ('paid','planned'), 'Lançamento inválido.')
        a=accounts[e['account_id']]
        check(e['date']>=a['balance_date'], 'Lançamento anterior ao saldo inicial.')
        if e['type']=='transfer':
            check(e.get('destination_id') in accounts and e['destination_id']!=e['account_id'] and e['date']>=accounts[e['destination_id']]['balance_date'], 'Transferência inválida.')
        if e['type']=='card_payment':
            check(e.get('card_id') in cards and month(e.get('invoice_month')) and e['status']=='paid' and a.get('kind')!='benefit', 'Pagamento de fatura inválido.')
            paid[(e['card_id'],e['invoice_month'])]+=e['amount_cents']
        if e.get('debt_id'):
            check(e['debt_id'] in debts and e['type']=='expense', 'Vínculo de dívida inválido.')
            debt_payments[e['debt_id']]+=e['amount_cents']
        if e.get('rule_id'):
            check(e['rule_id'] in rules and day(e.get('scheduled_date')), 'Vínculo de recorrência inválido.')
            r=rules[e['rule_id']]; when=date.fromisoformat(e['scheduled_date'])
            check(e['type']==r['type'] and e['scheduled_date']>=r['start_date'] and (not r.get('end_date') or e['scheduled_date']<=r['end_date']) and when.day==min(int(r['start_date'][8:]),calendar.monthrange(when.year,when.month)[1]), 'Ocorrência fora da regra cadastrada.')
            key=(e['rule_id'],e['scheduled_date'])
            check(key not in occurrences, 'Ocorrência repetida.')
            occurrences.add(key)
    for d in debts.values():
        check(text(d.get('name')) and amount(d.get('principal_cents')) and amount(d.get('monthly_cents')) and day(d.get('due_date')), 'Dívida inválida.')
        check(debt_payments[d['id']]<=d['principal_cents'], 'Pagamentos excedem a dívida.')
    check(all(value<=totals[key] for key,value in paid.items()), 'Pagamento excede a fatura.')
    budget_keys=set()
    for b in indexes['budgets'].values():
        check(month(b.get('month')) and text(b.get('category')) and amount(b.get('limit_cents')), 'Orçamento inválido.')
        key=(b['month'],b['category'])
        check(key not in budget_keys, 'Orçamento repetido para categoria e mês.')
        budget_keys.add(key)
    return doc
