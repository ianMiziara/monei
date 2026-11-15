from contextlib import closing
from contextlib import asynccontextmanager
from pathlib import Path
from datetime import date
import sqlite3
import re
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from app.database import Database
from app.finance import Finance

ROOT = Path(__file__).resolve().parent


def create_app(database=None):
    @asynccontextmanager
    async def lifespan(app):
        app.state.db = database or Database()
        app.state.finance = Finance(app.state.db)
        yield

    app = FastAPI(title='Personal Finance Analyzer', version='0.1.0', lifespan=lifespan)

    @app.exception_handler(ValueError)
    async def validation_error(request, exc):
        return JSONResponse(status_code=422, content={'detail': str(exc)})

    @app.exception_handler(KeyError)
    async def missing_field(request, exc):
        return JSONResponse(status_code=422, content={'detail': 'Campo obrigatório ausente: ' + str(exc)})

    @app.exception_handler(sqlite3.IntegrityError)
    async def integrity_error(request, exc):
        return JSONResponse(status_code=422, content={'detail': 'Dados incompatíveis com as regras do banco'})

    @app.middleware('http')
    async def local_only(request: Request, call_next):
        # Impede páginas externas de executar escritas no servidor local pelo navegador.
        host = request.headers.get('host', '')
        if host != 'testserver' and not re.fullmatch(r'(127\.0\.0\.1|localhost)(:[0-9]{1,5})?', host):
            return JSONResponse(status_code=400, content={'detail': 'Host não permitido'})
        if request.method not in ('GET', 'HEAD', 'OPTIONS'):
            origin = request.headers.get('origin')
            if origin and origin != 'http://' + host:
                return JSONResponse(status_code=403, content={'detail': 'Origem não permitida'})
            if request.headers.get('sec-fetch-site') == 'cross-site':
                return JSONResponse(status_code=403, content={'detail': 'Requisição externa bloqueada'})
        response = await call_next(request)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'"
        return response

    @app.get('/')
    def home():
        return FileResponse(ROOT / 'static' / 'index.html')

    @app.get('/static/{name}')
    def asset(name: str):
        if name not in ('app.js', 'style.css'):
            raise HTTPException(404)
        return FileResponse(ROOT / 'static' / name)

    @app.get('/api/accounts')
    def accounts():
        return app.state.finance.accounts()

    @app.post('/api/accounts')
    def account(payload: dict, x_idempotency_key: str = Header(...)):
        return app.state.finance.mutate(x_idempotency_key, 'account', payload)

    @app.post('/api/accounts/{identifier}/active')
    def active(identifier: int, payload: dict, x_idempotency_key: str = Header(...)):
        return app.state.finance.mutate(x_idempotency_key, 'active', {'id': identifier, 'is_active': payload['is_active']})

    @app.get('/api/transactions')
    def transactions():
        return app.state.finance.transactions()

    @app.post('/api/transactions')
    def transaction(payload: dict, x_idempotency_key: str = Header(...)):
        return app.state.finance.mutate(x_idempotency_key, 'transaction', payload)

    @app.post('/api/transactions/{identifier}/cancel')
    def cancel(identifier: int, x_idempotency_key: str = Header(...)):
        return app.state.finance.mutate(x_idempotency_key, 'cancel', {'id': identifier})

    @app.get('/api/summary')
    def summary(month: str = ''):
        return app.state.finance.summary(month or date.today().strftime('%Y-%m'))

    @app.get('/api/audit')
    def audit():
        with closing(app.state.db.connect()) as conn:
            return [dict(r) for r in conn.execute('SELECT * FROM audit_log ORDER BY id DESC')]

    @app.post('/api/backups')
    def backup():
        return {'filename': app.state.db.backup()}

    return app


app = create_app()
if __name__ == '__main__':
    import uvicorn
    uvicorn.run(app, host='127.0.0.1', port=8000)


