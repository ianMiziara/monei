"""Servidor local de arquivos JSON. Sem login e sem banco de dados."""
from pathlib import Path
import json
import os
import re
import tempfile
import threading
from datetime import date
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

ROOT = Path(__file__).resolve().parent
app = FastAPI(title='MONEI — Finanças da casa', version='1.1.0')
SAVE_LOCK = threading.Lock()
MAX_BYTES = 25_000_000

@app.middleware('http')
async def local_requests(request: Request, call_next):
    host = request.headers.get('host', '')
    if host != 'testserver' and not re.fullmatch(r'(127\.0\.0\.1|localhost)(:[0-9]{1,5})?', host):
        return JSONResponse(status_code=400, content={'detail': 'Acesso somente local.'})
    if request.method not in ('GET', 'HEAD'):
        origin = request.headers.get('origin')
        if (origin and origin != 'http://' + host) or request.headers.get('sec-fetch-site') == 'cross-site':
            return JSONResponse(status_code=403, content={'detail': 'Origem externa bloqueada.'})
    response = await call_next(request)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'"
    return response

@app.get('/api/version')
def version():
    return {'app': 'personal-finance-json', 'version': '1.1.0'}

@app.get('/')
def index():
    return FileResponse(ROOT / 'static' / 'index.html')

@app.get('/static/{name}')
def static(name: str):
    if name not in ('app.js','core.js','style.css','redesign.css'):
        raise HTTPException(404)
    return FileResponse(ROOT / 'static' / name)


from app.json_validation import validate as validate_document
import hashlib

def target_path(value):
    if not isinstance(value, str):
        raise ValueError('Informe o caminho do arquivo.')
    target = Path(value).expanduser()
    if not target.is_absolute() or target.suffix.lower() != '.json' or not target.parent.is_dir():
        raise ValueError('Informe um caminho completo .json em uma pasta existente.')
    return target

def fingerprint(target):
    if not target.exists():
        return None
    if target.stat().st_size > MAX_BYTES:
        raise ValueError('Arquivo existente excede 25 MB.')
    data = target.read_bytes()
    validate_document(json.loads(data.decode('utf-8-sig')))
    return hashlib.sha256(data).hexdigest()

@app.post('/api/file-status')
async def file_status(request: Request):
    try:
        raw=bytearray()
        async for chunk in request.stream():
            if len(raw)+len(chunk)>16384:
                raise HTTPException(413,'Caminho de arquivo muito longo.')
            raw.extend(chunk)
        body = json.loads(raw)
        target = target_path(body['path'])
        with SAVE_LOCK:
            etag = fingerprint(target)
        return {'exists': etag is not None, 'etag': etag}
    except (ValueError, KeyError, TypeError, OSError) as exc:
        raise HTTPException(422, str(exc)) from exc

@app.post('/api/save')
async def save(request: Request):
    try:
        chunks = bytearray()
        async for chunk in request.stream():
            if len(chunks) + len(chunk) > MAX_BYTES:
                raise HTTPException(413, 'O arquivo excede 25 MB.')
            chunks.extend(chunk)
        body = json.loads(chunks)
        if not isinstance(body, dict) or not isinstance(body.get('path'), str):
            raise ValueError('Informe um objeto com documento e caminho de arquivo.')
        document = validate_document(body['document'])
        target = target_path(body['path'])
        if not target.is_absolute() or target.suffix.lower() != '.json':
            raise ValueError('Informe um caminho completo terminado em .json.')
        if not target.parent.is_dir():
            raise ValueError('A pasta não existe. Crie-a ou escolha uma pasta existente.')
        encoded = json.dumps(document, ensure_ascii=False, indent=2)
        descriptor, temporary = tempfile.mkstemp(prefix='.pfa-', suffix='.tmp', dir=target.parent)
        try:
            with os.fdopen(descriptor, 'w', encoding='utf-8', newline='\n') as stream:
                stream.write(encoded)
                stream.flush()
                os.fsync(stream.fileno())
            with SAVE_LOCK:
                current = fingerprint(target)
                if current != body.get('expected_etag'):
                    raise HTTPException(409, 'O arquivo foi alterado por outra aba ou programa. Salve uma cópia e abra a versão mais recente antes de continuar.')
                if target.exists():
                    previous = target.read_bytes()
                    validate_document(json.loads(previous.decode('utf-8-sig')))
                    backup = target.with_suffix('.json.bak')
                    backup_fd, backup_temp = tempfile.mkstemp(prefix='.pfa-backup-',suffix='.tmp',dir=target.parent)
                    try:
                        with os.fdopen(backup_fd,'wb') as stream:
                            stream.write(previous)
                            stream.flush()
                            os.fsync(stream.fileno())
                        os.replace(backup_temp, backup)
                    finally:
                        if os.path.exists(backup_temp):
                            os.unlink(backup_temp)
                os.replace(temporary, target)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
        return {'saved': True, 'path': str(target), 'etag': hashlib.sha256(encoded.encode('utf-8')).hexdigest()}
    except (ValueError, KeyError, TypeError, OSError) as exc:
        raise HTTPException(422, str(exc)) from exc

if __name__ == '__main__':
    import socket
    import threading
    import webbrowser
    import uvicorn
    # Não encerra processos alheios: se a versão antiga ocupa a porta, usa outra.
    port = None
    for candidate in range(8000, 8021):
        with socket.socket() as probe:
            try:
                probe.bind(('127.0.0.1', candidate))
            except OSError:
                continue
            port = candidate
            break
    if port is None:
        raise SystemExit('Nenhuma porta livre entre 8000 e 8020. Feche uma execução anterior.')
    url = f'http://127.0.0.1:{port}'
    print(f'ABRA ESTA VERSAO: {url}', flush=True)
    threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    uvicorn.run(app, host='127.0.0.1', port=port)


