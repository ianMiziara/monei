from contextlib import closing as close_connection
import calendar
import hashlib
import json
from datetime import date, timedelta
from .database import audit
from .money import cents


def iso(value):
    return date.fromisoformat(value).isoformat()


def integer(value):
    if type(value) is not int or abs(value) > 9_000_000_000_000:
        raise ValueError('Informe centavos inteiros dentro do limite permitido')
    return value


class Finance:
    def __init__(self, db):
        self.db = db

    def mutate(self, key, kind, payload):
        if not isinstance(key, str) or not 8 <= len(key) <= 200:
            raise ValueError('Chave de idempotência obrigatória (8 a 200 caracteres)')
        digest = hashlib.sha256(json.dumps([kind, payload], sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        with self.db.write() as (conn, operation):
            previous = conn.execute('SELECT * FROM idempotency_keys WHERE key=?', (key,)).fetchone()
            if previous:
                if previous['request_hash'] != digest:
                    raise ValueError('Chave já usada com outro conteúdo')
                return json.loads(previous['result_json'])
            result = self._apply(conn, operation, kind, payload)
            conn.execute('INSERT INTO idempotency_keys VALUES(?,?,?)', (key, digest, json.dumps(result)))
            return result

    def _account(self, conn, identifier, active=False):
        if type(identifier) is not int:
            raise ValueError('Conta inválida')
        row = conn.execute('SELECT * FROM accounts WHERE id=?', (identifier,)).fetchone()
        if not row:
            raise ValueError('Conta não encontrada')
        if active and not row['is_active']:
            raise ValueError('Reative a conta antes de lançar movimentações')
        return dict(row)

    def _apply(self, conn, operation, kind, p):
        if kind == 'account':
            name = str(p.get('name', '')).strip()
            if not name or len(name) > 120:
                raise ValueError('Nome da conta obrigatório, até 120 caracteres')
            opening = integer(p.get('initial_balance_cents', 0))
            opening_date = iso(p['initial_balance_date'])
            account_type = p.get('type', 'checking')
            if account_type not in ('checking', 'savings', 'wallet', 'digital'):
                raise ValueError('Tipo de conta inválido')
            identifier = conn.execute('INSERT INTO accounts(name,institution,type,initial_balance_cents,initial_balance_date) VALUES(?,?,?,?,?)',
                                      (name, str(p.get('institution', '')), account_type, opening, opening_date)).lastrowid
            row = self._account(conn, identifier)
            audit(conn, operation, 'accounts', identifier, 'INSERT', new=row)
            return row
        if kind == 'active':
            old = self._account(conn, p['id'])
            if type(p['is_active']) is not bool:
                raise ValueError('Status inválido')
            conn.execute('UPDATE accounts SET is_active=? WHERE id=?', (int(p['is_active']), p['id']))
            row = self._account(conn, p['id'])
            audit(conn, operation, 'accounts', p['id'], 'UPDATE', old, row)
            return row
        if kind == 'cancel':
            old_row = conn.execute('SELECT * FROM transactions WHERE id=?', (p['id'],)).fetchone()
            if not old_row:
                raise ValueError('Lançamento não encontrado')
            old = dict(old_row)
            if old['status'] == 'cancelled':
                return old
            conn.execute("UPDATE transactions SET status='cancelled' WHERE id=?", (p['id'],))
            row = dict(conn.execute('SELECT * FROM transactions WHERE id=?', (p['id'],)).fetchone())
            audit(conn, operation, 'transactions', p['id'], 'UPDATE', old, row)
            return row
        if kind != 'transaction':
            raise ValueError('Operação desconhecida')
        source = self._account(conn, p['account_id'], True)
        amount = integer(p['amount_cents'])
        if amount <= 0:
            raise ValueError('Valor deve ser positivo')
        transaction_type = p['type']
        if transaction_type not in ('income', 'expense', 'transfer'):
            raise ValueError('Tipo inválido')
        destination = p.get('destination_account_id')
        accounts = [source]
        if transaction_type == 'transfer':
            if destination == source['id']:
                raise ValueError('Origem e destino devem ser diferentes')
            accounts.append(self._account(conn, destination, True))
        elif destination is not None:
            raise ValueError('Destino permitido apenas em transferência')
        status = p.get('status', 'paid')
        if status not in ('paid', 'pending'):
            raise ValueError('Status inválido')
        occurrence = iso(p['occurrence_date'])
        competence = iso(p.get('date', occurrence))
        due = iso(p['due_date']) if p.get('due_date') else None
        settlement = iso(p['settlement_date']) if p.get('settlement_date') else None
        if status == 'paid' and not settlement:
            raise ValueError('Data de liquidação obrigatória')
        if status == 'pending' and (settlement or not due):
            raise ValueError('Pendência exige vencimento e não pode ter liquidação')
        for account in accounts:
            if occurrence < account['initial_balance_date'] or (settlement and settlement < account['initial_balance_date']):
                raise ValueError('Movimentação anterior ao saldo de abertura')
        description = str(p.get('description', '')).strip()
        if not description or len(description) > 300:
            raise ValueError('Descrição obrigatória, até 300 caracteres')
        identifier = conn.execute('''INSERT INTO transactions(description,amount_cents,type,account_id,destination_account_id,
            occurrence_date,date,due_date,settlement_date,status) VALUES(?,?,?,?,?,?,?,?,?,?)''',
            (description, amount, transaction_type, source['id'], destination, occurrence, competence, due, settlement, status)).lastrowid
        row = dict(conn.execute('SELECT * FROM transactions WHERE id=?', (identifier,)).fetchone())
        audit(conn, operation, 'transactions', identifier, 'INSERT', new=row)
        return row

    @staticmethod
    def balance(conn, account, cutoff):
        if cutoff < account['initial_balance_date']:
            return 0
        effect = conn.execute('''SELECT COALESCE(SUM(CASE
            WHEN type='transfer' AND destination_account_id=? THEN amount_cents
            WHEN type='income' THEN amount_cents ELSE -amount_cents END),0)
            FROM transactions WHERE (account_id=? OR destination_account_id=?)
            AND status='paid' AND settlement_date BETWEEN ? AND ?''',
            (account['id'], account['id'], account['id'], account['initial_balance_date'], cutoff)).fetchone()[0]
        return account['initial_balance_cents'] + effect

    def accounts(self, cutoff=None):
        cutoff = iso(cutoff or date.today().isoformat())
        with close_connection(self.db.connect()) as conn:
            result = []
            for row in conn.execute('SELECT * FROM accounts ORDER BY id'):
                account = dict(row)
                account['balance_cents'] = self.balance(conn, account, cutoff)
                result.append(account)
            return result

    def transactions(self):
        with close_connection(self.db.connect()) as conn:
            return [dict(r) for r in conn.execute('SELECT * FROM transactions ORDER BY occurrence_date DESC,id DESC')]

    def summary(self, month):
        first = date.fromisoformat(month + '-01')
        last = first.replace(day=calendar.monthrange(first.year, first.month)[1])
        with close_connection(self.db.connect()) as conn:
            accounts = [dict(r) for r in conn.execute('SELECT * FROM accounts')]
            opening = sum(self.balance(conn, a, (first-timedelta(days=1)).isoformat()) for a in accounts)
            incorporations = sum(a['initial_balance_cents'] for a in accounts if first.isoformat() <= a['initial_balance_date'] <= last.isoformat())
            cash = conn.execute('''SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount_cents ELSE -amount_cents END),0)
                FROM transactions WHERE status='paid' AND type!='transfer' AND settlement_date BETWEEN ? AND ?''',
                (first.isoformat(), last.isoformat())).fetchone()[0]
            totals = conn.execute('''SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount_cents ELSE 0 END),0),
                COALESCE(SUM(CASE WHEN type='expense' THEN amount_cents ELSE 0 END),0)
                FROM transactions WHERE status!='cancelled' AND date BETWEEN ? AND ?''',
                (first.isoformat(),last.isoformat())).fetchone()
            closing = sum(self.balance(conn, a, last.isoformat()) for a in accounts)
            if closing != opening + incorporations + cash:
                raise RuntimeError('Falha na conciliação do consolidado')
            return dict(month=month, opening_cents=opening, incorporations_cents=incorporations,
                        cash_result_cents=cash, closing_cents=closing, income_cents=totals[0],
                        expense_cents=totals[1], accrual_result_cents=totals[0]-totals[1])


