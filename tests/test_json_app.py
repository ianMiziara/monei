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
        assert client.get('/api/version').json()['version']=='1.1.0'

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
        assert client.get('/static/redesign.css').status_code==200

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
