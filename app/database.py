from contextlib import closing
import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from uuid import uuid4

SCHEMA = """
CREATE TABLE accounts(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK(length(trim(name))>0),
 institution TEXT NOT NULL DEFAULT '',
 type TEXT NOT NULL CHECK(type IN ('checking','savings','wallet','digital')),
 initial_balance_cents INTEGER NOT NULL CHECK(typeof(initial_balance_cents)='integer'),
 initial_balance_date TEXT NOT NULL,
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))
);
CREATE TABLE transactions(
 id INTEGER PRIMARY KEY, description TEXT NOT NULL CHECK(length(trim(description))>0),
 amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 type TEXT NOT NULL CHECK(type IN ('income','expense','transfer')),
 account_id INTEGER NOT NULL REFERENCES accounts(id),
 destination_account_id INTEGER REFERENCES accounts(id),
 occurrence_date TEXT NOT NULL, date TEXT NOT NULL, due_date TEXT,
 settlement_date TEXT,
 status TEXT NOT NULL CHECK(status IN ('paid','pending','cancelled')),
 CHECK((type='transfer' AND destination_account_id IS NOT NULL AND destination_account_id!=account_id)
    OR (type!='transfer' AND destination_account_id IS NULL)),
 CHECK(status!='paid' OR settlement_date IS NOT NULL)
);
CREATE INDEX transaction_dates ON transactions(settlement_date,account_id);
CREATE INDEX transaction_competence ON transactions(date,type,status);
CREATE TABLE audit_log(
 id INTEGER PRIMARY KEY, operation_id TEXT NOT NULL, table_name TEXT NOT NULL,
 record_id INTEGER NOT NULL, action TEXT NOT NULL, old_values TEXT, new_values TEXT,
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE idempotency_keys(
 key TEXT PRIMARY KEY, request_hash TEXT NOT NULL, result_json TEXT NOT NULL
);
"""


def data_directory():
    # Dados privados ficam fora da pasta do código e do OneDrive por padrão.
    return Path(os.environ.get('PFA_DATA_DIR', str(Path(os.environ.get('LOCALAPPDATA', str(Path.cwd()))) / 'PersonalFinanceAnalyzer')))


class Database:
    def __init__(self, path=None):
        self.path = Path(path) if path else data_directory() / 'pfa_database.db'
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as conn:
            version = conn.execute('PRAGMA user_version').fetchone()[0]
            if version == 0:
                if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='accounts'").fetchone():
                    raise RuntimeError('Banco legado detectado. Use uma pasta de dados nova; migração requer revisão.')
                conn.executescript('BEGIN IMMEDIATE;\n' + SCHEMA + '\nPRAGMA user_version=1;\nCOMMIT;')
            elif version != 1:
                raise RuntimeError('Versão de banco não suportada')

    def connect(self):
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute('PRAGMA foreign_keys=ON')
        return conn

    @contextmanager
    def write(self):
        conn = self.connect()
        try:
            conn.execute('BEGIN IMMEDIATE')
            yield conn, str(uuid4())
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def backup(self):
        directory = self.path.parent / 'backups'
        directory.mkdir(exist_ok=True)
        target = directory / ('pfa_' + datetime.now().strftime('%Y%m%d_%H%M%S_%f') + '.db')
        with closing(self.connect()) as source, closing(sqlite3.connect(target)) as destination:
            source.backup(destination)
            if destination.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise RuntimeError('Falha na verificação do backup')
        return target.name


def audit(conn, operation, table, record, action, old=None, new=None):
    conn.execute('INSERT INTO audit_log(operation_id,table_name,record_id,action,old_values,new_values) VALUES(?,?,?,?,?,?)',
                 (operation, table, record, action, json.dumps(old, ensure_ascii=False) if old else None,
                  json.dumps(new, ensure_ascii=False) if new else None))

