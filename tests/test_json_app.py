import json
from fastapi.testclient import TestClient
from main import app

def document():
    return dict(format='personal-finance-json',version=1,accounts=[],entries=[],rules=[],debts=[])

def test_json_save_and_backup(tmp_path):
    target=tmp_path/'financas.json'
    with TestClient(app) as client:
        doc=document()
        first=client.post('/api/save',json={'path':str(target),'document':doc})
        assert first.status_code==200
        assert json.loads(target.read_text(encoding='utf-8'))==doc
        doc['updated_at']='2026-11-14'
        assert client.post('/api/save',json={'path':str(target),'document':doc,'expected_etag':first.json()['etag']}).status_code==200
        assert json.loads(target.with_suffix('.json.bak').read_text(encoding='utf-8'))==document()

def test_do_not_overwrite_unrelated_json(tmp_path):
    target=tmp_path/'other.json'
    target.write_text('{"other":true}')
    with TestClient(app) as client:
        assert client.post('/api/save',json={'path':str(target),'document':document()}).status_code==422
    assert target.read_text()=='{"other":true}'

def test_no_database_or_login_required(tmp_path):
    with TestClient(app) as client:
        assert client.get('/').status_code==200
        assert client.get('/static/core.js').status_code==200
        assert client.post('/api/save',json={'path':'relative.json','document':document()}).status_code==422
        assert client.post('/api/save',json={'path':str(tmp_path/'x.json'),'document':document()},headers={'Origin':'https://other.example'}).status_code==403

def test_reject_monetary_float(tmp_path):
    doc=document()
    doc['accounts']=[{'id':'1','balance_cents':1.25}]
    with TestClient(app) as client:
        assert client.post('/api/save',json={'path':str(tmp_path/'x.json'),'document':doc}).status_code==422

def test_browser_script_has_no_module_dependency():
    from pathlib import Path
    root = Path(__file__).resolve().parents[1]
    html = (root/'static/index.html').read_text(encoding='utf-8-sig')
    js = (root/'static/app.js').read_text(encoding='utf-8-sig')
    assert 'type="module"' not in html
    assert "from './core.js'" not in js
    assert js.startswith('(()=>{')
    with TestClient(app) as client:
        assert client.get('/api/version').json()['version']=='2.2.0'

def test_stale_tab_cannot_overwrite(tmp_path):
    target=tmp_path/'shared.json'
    with TestClient(app) as client:
        first=client.post('/api/save',json={'path':str(target),'document':document()}).json()
        changed={**document(),'updated_at':'new'}
        second=client.post('/api/save',json={'path':str(target),'document':changed,'expected_etag':first['etag']})
        assert second.status_code==200
        stale=client.post('/api/save',json={'path':str(target),'document':document(),'expected_etag':first['etag']})
        assert stale.status_code==409
        assert json.loads(target.read_text())==changed
        assert client.post('/api/file-status',json={'path':str(target)}).json()['etag']==second.json()['etag']

def test_external_edit_and_existing_file_require_fingerprint(tmp_path):
    target=tmp_path/'finance.json'
    target.write_text(json.dumps(document()))
    with TestClient(app) as client:
        assert client.post('/api/save',json={'path':str(target),'document':document()}).status_code==409
        assert client.post('/api/file-status',json=[]).status_code==422
        assert client.post('/api/file-status',json={'path':str(tmp_path/'new.json')}).json()=={'exists':False,'etag':None}

def test_invalid_request_shapes():
    with TestClient(app) as client:
        for body in (None, [], 'text', {'path': 42}, {'path':'/x.json','document':[]}):
            assert client.post('/api/save',json=body).status_code == 422

def test_stream_limit_without_content_length(monkeypatch):
    import main
    monkeypatch.setattr(main, 'MAX_BYTES', 12)
    with TestClient(app) as client:
        response=client.post('/api/save',content=iter([b'{"document":', b'"larger than limit"}']))
        assert response.status_code==413

def test_broken_reference_is_rejected(tmp_path):
    doc=document()
    doc['entries']=[dict(id='e',account_id='missing',amount_cents=100,type='expense',status='paid',date='2026-11-14')]
    with TestClient(app) as client:
        assert client.post('/api/save',json={'path':str(tmp_path/'x.json'),'document':doc}).status_code==422
    assert not (tmp_path/'x.json').exists()

def test_new_design_is_served():
    with TestClient(app) as client:
        assert client.get('/static/style.css').status_code==200
        assert client.get('/static/fonts/schibsted-grotesk-latin.woff2').headers['content-type']=='font/woff2'
        assert client.get('/static/fonts/LICENSE.txt').status_code==404

def test_storage_browse_and_open_file(tmp_path):
    target = tmp_path / 'casa.json'
    doc = document()
    with TestClient(app) as client:
        info = client.get('/api/storage-info')
        assert info.status_code == 200
        assert 'suggested_path' in info.json()
        assert client.post('/api/save', json={'path': str(target), 'document': doc}).status_code == 200
        listed = client.post('/api/browse-dir', json={'dir': str(tmp_path)})
        assert listed.status_code == 200
        assert [f['name'] for f in listed.json()['files']] == ['casa.json']
        opened = client.post('/api/open-file', json={'path': str(target)})
        assert opened.status_code == 200
        assert opened.json()['document'] == doc
        assert opened.json()['etag']
        sub = tmp_path / 'MONEI'
        assert client.post('/api/ensure-dir', json={'dir': str(sub)}).status_code == 200
        assert sub.is_dir()

def test_dated_backup_on_every_save_and_old_format_kept(tmp_path):
    target = tmp_path / 'casa.json'
    v1 = document()
    with TestClient(app) as client:
        first = client.post('/api/save', json={'path': str(target), 'document': v1}).json()
        assert first['backup'] and first['saved_at']
        v2 = {**document(), 'version': 2, 'categories': [], 'goals': [], 'settlements': []}
        second = client.post('/api/save', json={'path': str(target), 'document': v2, 'expected_etag': first['etag']})
        assert second.status_code == 200
        old = tmp_path / 'casa.formato-antigo-v1.json'
        assert json.loads(old.read_text(encoding='utf-8')) == v1
        backups = sorted((tmp_path / 'MONEI-backups').glob('casa-*.json'))
        assert len(backups) >= 1
        assert json.loads(backups[-1].read_text(encoding='utf-8'))['version'] == 2
        # Um novo salvamento v2 não sobrescreve a cópia do formato antigo.
        third = client.post('/api/save', json={'path': str(target), 'document': {**v2, 'updated_at': 'x'}, 'expected_etag': second.json()['etag']})
        assert third.status_code == 200
        assert json.loads(old.read_text(encoding='utf-8')) == v1

def test_backup_pruning_keeps_recent_and_daily(tmp_path):
    import main
    folder = tmp_path / 'MONEI-backups'
    folder.mkdir()
    for i in range(40):
        (folder / f'casa-2026-12-20_{i:06d}.json').write_text('{}')
    (folder / 'casa-2020-01-01_000000.json').write_text('{}')
    (folder / 'outro-2026-12-20_000000.json').write_text('{}')
    main.prune_backups(folder, 'casa')
    kept = sorted(p.name for p in folder.glob('casa-*.json'))
    assert len(kept) == 30
    assert 'casa-2020-01-01_000000.json' not in kept
    assert (folder / 'outro-2026-12-20_000000.json').exists()

def test_list_backups_of_one_file_newest_first(tmp_path):
    target = tmp_path / 'casa.json'
    folder = tmp_path / 'MONEI-backups'
    with TestClient(app) as client:
        assert client.post('/api/backups', json={'path': str(target)}).json() == {'backups': []}
        folder.mkdir()
        for name in ('casa-2026-12-01_080000.json', 'casa-2026-12-20_213045.json', 'outro-2026-12-21_000000.json', 'casa-notas.json'):
            (folder / name).write_text(json.dumps(document()))
        backups = client.post('/api/backups', json={'path': str(target)}).json()['backups']
        assert [b['saved_at'] for b in backups] == ['2026-12-20T21:30:45', '2026-12-01T08:00:00']
        assert client.post('/api/open-file', json={'path': backups[0]['path']}).json()['document'] == document()
        for body in ([], {}, {'path': 'relativo.json'}):
            assert client.post('/api/backups', json=body).status_code == 422
