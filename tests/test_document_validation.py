from copy import deepcopy
import pytest
from app.json_validation import validate

def fixture():
    return dict(format='personal-finance-json',version=1,
        accounts=[dict(id='a',name='Banco',balance_cents=100000,balance_date='2026-01-01',kind='bank',person_id='self')],
        cards=[dict(id='c',name='Cartão',person_id='self',opening_debt_cents=0,opening_month='2026-01',closing_day=10,due_day=17)],
        people=[dict(id='self',name='Eu',color='#123456')],rules=[],debts=[],entries=[],budgets=[],
        purchases=[dict(id='p1',group_id='g',card_id='c',person_id='self',description='Compra',category='Compras',date='2026-01-01',amount_cents=5000,installments=2,installment=1,invoice_month='2026-01'),
                   dict(id='p2',group_id='g',card_id='c',person_id='self',description='Compra',category='Compras',date='2026-01-01',amount_cents=5000,installments=2,installment=2,invoice_month='2026-02')])

def test_complete_document_and_legacy_blank():
    d=fixture();assert validate(d) is d
    assert validate(dict(format='personal-finance-json',version=1,accounts=[],entries=[],rules=[],debts=[]))

@pytest.mark.parametrize('field,value',[('installment',1),('installments',3),('invoice_month','2026-04'),('card_id','missing'),('person_id','missing'),('amount_cents',True),('amount_cents',-1),('date','2026-02-30')])
def test_inconsistent_installments(field,value):
    d=fixture();d['purchases'][1][field]=value
    with pytest.raises(ValueError):validate(d)

def test_missing_installment():
    d=fixture();d['purchases'].pop()
    with pytest.raises(ValueError):validate(d)

def test_invoice_overpayment():
    d=fixture();d['entries']=[dict(id='e',account_id='a',person_id='self',type='card_payment',status='paid',card_id='c',invoice_month='2026-01',amount_cents=5001,description='Pagamento',date='2026-01-17')]
    with pytest.raises(ValueError):validate(d)
    d['entries'][0]['amount_cents']=5000;validate(d)

def test_budget_duplicate():
    d=fixture();d['budgets']=[dict(id='b',month='2026-01',category='Compras',limit_cents=5000)]
    validate(d);d['budgets'].append({**d['budgets'][0],'id':'b2'})
    with pytest.raises(ValueError):validate(d)

def test_global_limit_and_opening_date():
    d=fixture();d['accounts'][0]['balance_cents']=9_000_000_000_000
    with pytest.raises(ValueError):validate(d)
    d=fixture();d['accounts'][0]['balance_date']='2026-02-30'
    with pytest.raises(ValueError):validate(d)
