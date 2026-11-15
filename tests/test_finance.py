import sqlite3
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from app.database import Database
from app.finance import Finance
from app.money import cents, installments
from legacy_main import create_app

@pytest.fixture
def finance(tmp_path):
    return Finance(Database(tmp_path / 'finance.db'))

def account(f, amount=10000, opening='2026-01-01'):
    return f.mutate(str(uuid4()),'account',dict(name='Conta',initial_balance_cents=amount,initial_balance_date=opening))['id']

def tx(f,a,**kwargs):
    p=dict(description='Teste',amount_cents=3000,type='expense',account_id=a,
           occurrence_date='2026-01-15',date='2026-01-15',settlement_date='2026-01-15',status='paid')
    p.update(kwargs)
    return f.mutate(str(uuid4()),'transaction',p)

def test_transfer_conservation_and_initial_balance(finance):
    a,b=account(finance),account(finance,20000)
    tx(finance,a,type='transfer',destination_account_id=b)
    rows=finance.accounts('2026-01-31')
    assert [r['balance_cents'] for r in rows]==[7000,23000]
    assert rows[0]['initial_balance_cents']==10000
    s=finance.summary('2026-01')
    assert s['cash_result_cents']==s['accrual_result_cents']==0
    assert s['closing_cents']==30000

def test_competence_and_liquidation_in_different_months(finance):
    a=account(finance)
    tx(finance,a,settlement_date='2026-02-10')
    assert finance.summary('2026-01')['expense_cents']==3000
    assert finance.summary('2026-01')['cash_result_cents']==0
    assert finance.summary('2026-02')['expense_cents']==0
    assert finance.summary('2026-02')['cash_result_cents']==-3000

def test_pending_cancellation_and_inactive_account(finance):
    a=account(finance)
    row=tx(finance,a,status='pending',settlement_date=None,due_date='2026-01-20')
    assert finance.accounts('2026-01-31')[0]['balance_cents']==10000
    assert finance.summary('2026-01')['expense_cents']==3000
    finance.mutate(str(uuid4()),'cancel',{'id':row['id']})
    finance.mutate(str(uuid4()),'active',{'id':a,'is_active':False})
    assert finance.summary('2026-01')['expense_cents']==0
    assert finance.summary('2026-01')['closing_cents']==10000
    with pytest.raises(ValueError):tx(finance,a)

def test_opening_inside_month(finance):
    account(finance,10000,'2026-01-15')
    assert finance.summary('2025-12')['closing_cents']==0
    s=finance.summary('2026-01')
    assert (s['opening_cents'],s['incorporations_cents'],s['income_cents'],s['closing_cents'])==(0,10000,0,10000)

def test_idempotency_concurrent_and_after_restart(finance):
    a=account(finance)
    payload=dict(description='Receita',amount_cents=5000,type='income',account_id=a,
                 occurrence_date='2026-01-10',date='2026-01-10',settlement_date='2026-01-10',status='paid')
    key=str(uuid4())
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(lambda _:finance.mutate(key,'transaction',payload),range(2)))
    assert results[0]==results[1]
    restarted=Finance(Database(finance.db.path))
    assert restarted.mutate(key,'transaction',payload)==results[0]
    assert len(restarted.transactions())==1
    with pytest.raises(ValueError):restarted.mutate(key,'transaction',dict(payload,amount_cents=6000))

def test_audit_failure_rolls_back_transaction_and_key(finance):
    a=account(finance)
    with finance.db.connect() as conn:
        conn.execute("CREATE TRIGGER fail_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'simulated audit failure'); END")
    with pytest.raises(sqlite3.IntegrityError):tx(finance,a)
    assert finance.transactions()==[]
    assert finance.accounts('2026-01-31')[0]['balance_cents']==10000

def test_backup_integrity(finance):
    account(finance)
    name=finance.db.backup()
    with sqlite3.connect(finance.db.path.parent/'backups'/name) as conn:
        assert conn.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
        assert conn.execute('SELECT COUNT(*) FROM accounts').fetchone()[0]==1

@pytest.mark.parametrize('value',['12,50','12.50'])
def test_exact_conversion(value):assert cents(value)==1250
@pytest.mark.parametrize('value',[12.5,True,'NaN','1.234','1e3'])
def test_invalid_money(value):
    with pytest.raises(ValueError):cents(value)

def test_installment_conservation():
    assert installments(100,6)==[17,17,17,17,16,16]
    for total in range(1,100):
        for count in range(1,min(total,12)+1):
            assert sum(installments(total,count))==total

def test_api_and_local_origin(finance):
    with TestClient(create_app(finance.db)) as client:
        assert client.get('/').status_code==200
        p=dict(name='Conta API',initial_balance_cents=10000,initial_balance_date='2026-01-01')
        assert client.post('/api/accounts',json=p,headers={'X-Idempotency-Key':str(uuid4())}).status_code==200
        assert client.get('/api/accounts').json()[0]['name']=='Conta API'
        assert client.get('/api/summary?month=invalid').status_code==422
        assert client.post('/api/accounts',json=p,headers={'Origin':'https://external.example','X-Idempotency-Key':str(uuid4())}).status_code==403
        assert client.get('/static/unknown').status_code==404

