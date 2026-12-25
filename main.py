"""Servidor local de arquivos JSON. Sem login e sem banco de dados."""
from pathlib import Path
import json
import os
import re
import tempfile
import threading
from datetime import date, datetime
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

ROOT = Path(__file__).resolve().parent
app = FastAPI(title='MONEI — Finanças da casa', version='2.2.0')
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
    return {'app': 'personal-finance-json', 'version': '2.2.0', 'edition': 'restructured', 'format_version': 2}

def _candidate_roots():
    home = Path.home()
    candidates = [
        home / 'Documents' / 'MONEI',
        home / 'OneDrive' / 'Documents' / 'MONEI',
        home / 'Documents',
        home / 'OneDrive' / 'Documents',
        home / 'Desktop',
        home / 'OneDrive' / 'Desktop',
        home,
    ]
    seen = set()
    result = []
    for item in candidates:
        resolved = str(item)
        if resolved in seen:
            continue
        if item.is_dir() or item.name == 'MONEI' and item.parent.is_dir():
            seen.add(resolved)
            result.append(item)
    return result

@app.get('/api/storage-info')
def storage_info():
    home = Path.home()
    docs = home / 'OneDrive' / 'Documents' if (home / 'OneDrive' / 'Documents').is_dir() else (home / 'Documents' if (home / 'Documents').is_dir() else home)
    default_dir = docs / 'MONEI'
    suggested = default_dir / 'financas-da-casa.json'
    quick_dirs = []
    files = []
    seen_files = set()
    for folder in _candidate_roots():
        if folder.is_dir():
            quick_dirs.append({'name': folder.name or str(folder), 'path': str(folder)})
            try:
                for entry in sorted(folder.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
                    if entry.is_file() and entry.suffix.lower() == '.json' and not entry.name.startswith('.'):
                        key = str(entry)
                        if key not in seen_files:
                            seen_files.add(key)
                            files.append({'name': entry.name, 'path': key, 'size': entry.stat().st_size})
            except OSError:
                continue
    return {
        'default_dir': str(default_dir),
        'suggested_path': str(suggested),
        'quick_dirs': quick_dirs[:6],
        'recent_files': files[:15],
    }

@app.post('/api/browse-dir')
async def browse_dir(request: Request):
    try:
        raw = await request.body()
        body = json.loads(raw) if raw else {}
        if not isinstance(body, dict):
            raise ValueError('Requisição inválida.')
        raw_dir = body.get('dir')
        if raw_dir:
            current = Path(str(raw_dir)).expanduser()
        else:
            home = Path.home()
            current = home / 'OneDrive' / 'Documents' if (home / 'OneDrive' / 'Documents').is_dir() else (home / 'Documents' if (home / 'Documents').is_dir() else home)
        if not current.is_dir():
            raise ValueError('Pasta não encontrada.')
        dirs, files = [], []
        for entry in sorted(current.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
            if entry.name.startswith('.'):
                continue
            if entry.is_dir():
                dirs.append({'name': entry.name, 'path': str(entry)})
            elif entry.is_file() and entry.suffix.lower() == '.json':
                files.append({'name': entry.name, 'path': str(entry), 'size': entry.stat().st_size})
        parent = str(current.parent) if current.parent != current else None
        return {'dir': str(current), 'parent': parent, 'dirs': dirs[:200], 'files': files[:200]}
    except (ValueError, KeyError, TypeError, OSError) as exc:
        raise HTTPException(422, str(exc)) from exc

@app.post('/api/ensure-dir')
async def ensure_dir(request: Request):
    try:
        body = json.loads(await request.body())
        if not isinstance(body, dict) or not isinstance(body.get('dir'), str):
            raise ValueError('Informe o caminho da pasta.')
        folder = Path(body['dir']).expanduser()
        if not folder.is_absolute():
            raise ValueError('Informe um caminho absoluto.')
        if not folder.parent.is_dir():
            raise ValueError('A pasta pai não existe.')
        folder.mkdir(exist_ok=True)
        return {'dir': str(folder)}
    except (ValueError, KeyError, TypeError, OSError) as exc:
        raise HTTPException(422, str(exc)) from exc

@app.post('/api/open-file')
async def open_file(request: Request):
    try:
        body = json.loads(await request.body())
        if not isinstance(body, dict):
            raise ValueError('Informe o caminho do arquivo.')
        target = target_path(body.get('path'))
        if not target.is_file():
            raise ValueError('Arquivo não encontrado.')
        if target.stat().st_size > MAX_BYTES:
            raise ValueError('Arquivo excede 25 MB.')
        with SAVE_LOCK:
            data = target.read_bytes()
            document = validate_document(json.loads(data.decode('utf-8-sig')))
            etag = hashlib.sha256(data).hexdigest()
        return {'path': str(target), 'etag': etag, 'document': document}
    except (ValueError, KeyError, TypeError, OSError, json.JSONDecodeError) as exc:
        raise HTTPException(422, str(exc)) from exc

@app.get('/')
def index():
    return FileResponse(ROOT / 'static' / 'index.html')

@app.get('/static/{name}')
def static(name: str):
    if name not in ('app.js', 'core.js', 'style.css'):
        raise HTTPException(404)
    return FileResponse(ROOT / 'static' / name)

@app.get('/static/fonts/{name}')
def font(name: str):
    if name not in ('schibsted-grotesk-latin.woff2', 'schibsted-grotesk-latin-ext.woff2'):
        raise HTTPException(404)
    return FileResponse(ROOT / 'static' / 'fonts' / name, media_type='font/woff2')


from app.json_validation import validate as validate_document
import hashlib

def target_path(value):
    if not isinstance(value, str):
        raise ValueError('Informe o caminho do arquivo.')
    target = Path(value).expanduser()
    if not target.is_absolute() or target.suffix.lower() != '.json' or not target.parent.is_dir():
        raise ValueError('Informe um caminho completo .json em uma pasta existente.')
    return target

BACKUP_DIR = 'MONEI-backups'
KEEP_RECENT = 30
KEEP_DAYS = 60

def atomic_write(path, data):
    descriptor, temporary = tempfile.mkstemp(prefix='.pfa-', suffix='.tmp', dir=path.parent)
    try:
        with os.fdopen(descriptor, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)

def keep_old_format(target, previous, version):
    """Guarda, uma única vez, o arquivo no formato antigo antes da primeira gravação no formato novo."""
    old = target.with_name(f'{target.stem}.formato-antigo-v{version}.json')
    if not old.exists():
        atomic_write(old, previous)

def dated_backup(target, encoded):
    """Cópia datada a cada salvamento em MONEI-backups/. Mantém as 30 mais recentes e uma por dia por 60 dias."""
    try:
        folder = target.parent / BACKUP_DIR
        folder.mkdir(exist_ok=True)
        stamp = datetime.now().strftime('%Y-%m-%d_%H%M%S')
        backup = folder / f'{target.stem}-{stamp}.json'
        atomic_write(backup, encoded.encode('utf-8'))
        prune_backups(folder, target.stem)
        return str(backup)
    except OSError:
        return None

def prune_backups(folder, stem):
    pattern = backup_pattern(stem)
    items = sorted((p for p in folder.iterdir() if pattern.match(p.name)), key=lambda p: p.name, reverse=True)
    keep, days = set(items[:KEEP_RECENT]), set()
    today = date.today()
    for item in items:
        day = pattern.match(item.name).group(1)
        try:
            age = (today - date.fromisoformat(day)).days
        except ValueError:
            continue
        if day not in days and age <= KEEP_DAYS:
            days.add(day)
            keep.add(item)
    for item in items:
        if item not in keep:
            try:
                item.unlink()
            except OSError:
                pass

def backup_pattern(stem):
    return re.compile(re.escape(stem) + r'-(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(\d{2})\.json$')

@app.post('/api/backups')
async def list_backups(request: Request):
    """Cópias datadas de um arquivo, da mais nova para a mais antiga."""
    try:
        body = json.loads(await request.body())
        if not isinstance(body, dict):
            raise ValueError('Informe o caminho do arquivo.')
        target = target_path(body.get('path'))
        folder, pattern, found = target.parent / BACKUP_DIR, backup_pattern(target.stem), []
        for item in folder.iterdir() if folder.is_dir() else []:
            match = pattern.match(item.name)
            if match and item.is_file():
                day, hour, minute, second = match.groups()
                found.append({'name': item.name, 'path': str(item), 'saved_at': f'{day}T{hour}:{minute}:{second}'})
        return {'backups': sorted(found, key=lambda b: b['saved_at'], reverse=True)}
    except (ValueError, KeyError, TypeError, OSError) as exc:
        raise HTTPException(422, str(exc)) from exc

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
                    previous_doc = validate_document(json.loads(previous.decode('utf-8-sig')))
                    if previous_doc.get('version') != document.get('version'):
                        keep_old_format(target, previous, previous_doc.get('version'))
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
                backup_path = dated_backup(target, encoded)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
        return {'saved': True, 'path': str(target), 'etag': hashlib.sha256(encoded.encode('utf-8')).hexdigest(),
                'saved_at': datetime.now().isoformat(timespec='seconds'), 'backup': backup_path,
                'backup_dir': str(target.parent / BACKUP_DIR)}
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


