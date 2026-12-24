import json,os,subprocess,sys
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from turboblade import blade_core as core
from app import app
from study import engine,store
import mcp_server as mcp
ROOT=Path(__file__).resolve().parents[2]


def test_http_project_study_parity(project,spec):
    with TestClient(app) as client:
        r=client.post('/api/study/studies',json={'project_id':project['project_id'],'spec':spec})
        assert r.status_code==200,r.text
        s=r.json()
        assert s['study_id']==engine.create_study(project['project_id'],spec)['study_id']
        r=client.get('/api/study/studies/'+s['study_id']+'/cases')
        assert r.status_code==200 and r.json()['total']==4
        assert client.get('/api/study/schemas').json()['study']['additionalProperties'] is False


def test_http_bad_origin():
    with TestClient(app) as c:
        assert c.get('/api/study/projects',headers={'origin':'https://evil.example'}).status_code==403


def test_http_bad_input(project,spec):
    with TestClient(app) as c:
        spec['samples']=2000
        assert c.post('/api/study/preview',json={'project_id':project['project_id'],'spec':spec}).status_code==422
        assert c.get('/api/study/studies/not-an-id').status_code==422
        assert c.get('/api/study/cache/'+'f'*64+'/mcp_server.py').status_code==422


def test_mcp_schemas_and_annotations():
    assert len(mcp.TOOLS)>=32
    names={t['name'] for t in mcp.TOOLS}
    assert len(names)==len(mcp.TOOLS)
    for t in mcp.TOOLS:
        assert all(k in t['annotations'] for k in ('readOnlyHint','destructiveHint','idempotentHint','openWorldHint'))
        assert t['inputSchema'].get('additionalProperties') is False
    assert {'study_start','study_cancel','study_job_get','project_import','study_dataset_export'}<=names


def test_mcp_strict_nested_validation(project,spec):
    bad=json.loads(json.dumps(spec));bad['variables'][0]['bindings'][0]['shell']='touch /tmp/bad'
    with pytest.raises(core.DesignError,match='Invalid tool arguments'):
        mcp.dispatch('study_preview',{'project_id':project['project_id'],'spec':bad})
    with pytest.raises(core.DesignError):mcp.dispatch('study_start',{'study_id':project['project_id'],'request_key':'x','max_cases':'100'})


def test_mcp_service_parity(project,spec):
    via=mcp.dispatch('study_create',{'project_id':project['project_id'],'spec':spec})
    direct=engine.create_study(project['project_id'],spec)
    assert via==direct
    p=mcp.dispatch('study_preview',{'project_id':project['project_id'],'spec':spec})
    assert 'cases' not in p and len(p['case_preview'])==4

@pytest.mark.protocol
def test_actual_stdio_roundtrip(workspace):
    requests=[
        {'jsonrpc':'2.0','id':1,'method':'initialize','params':{'protocolVersion':'2025-06-18','capabilities':{},'clientInfo':{'name':'test','version':'0'}}},
        {'jsonrpc':'2.0','method':'notifications/initialized'},
        {'jsonrpc':'2.0','id':2,'method':'tools/list'},
        {'jsonrpc':'2.0','id':3,'method':'tools/call','params':{'name':'study_capabilities','arguments':{}}},
        {'jsonrpc':'2.0','id':4,'method':'resources/list'},
        {'jsonrpc':'2.0','id':5,'method':'resources/read','params':{'uri':'turboblade://schemas/study-spec'}},
        {'jsonrpc':'2.0','id':6,'method':'prompts/list'},
        {'jsonrpc':'2.0','id':7,'method':'tools/call','params':{'name':'study_start','arguments':{'max_cases':99999}}},
        {'jsonrpc':'2.0','id':8,'method':'ping'},
    ]
    p=subprocess.run([sys.executable,str(ROOT/'mcp_server.py')],input='\n'.join(json.dumps(r) for r in requests)+'\n',
                     text=True,capture_output=True,timeout=20,env=os.environ.copy())
    assert p.returncode==0,p.stderr
    replies=[json.loads(x) for x in p.stdout.splitlines()]
    assert len(replies)==8
    by={r['id']:r for r in replies}
    assert by[1]['result']['serverInfo']['version']=='0.1.0'
    assert len(by[2]['result']['tools'])>=32
    assert by[3]['result']['structuredContent']['cfd_adapter']=='not_configured'
    assert by[7]['result']['isError'] is True
    assert by[8]['result']=={}

@pytest.mark.protocol
def test_malformed_protocol_recovers():
    inp='not json\n'+json.dumps({'jsonrpc':'2.0','id':1,'method':'initialize','params':{}})+'\n'+json.dumps({'jsonrpc':'2.0','id':2,'method':'ping'})+'\n'
    p=subprocess.run([sys.executable,str(ROOT/'mcp_server.py')],input=inp,text=True,capture_output=True,timeout=20)
    rows=[json.loads(x) for x in p.stdout.splitlines()]
    assert rows[0]['error']['code']==-32700 and rows[-1]['result']=={}


def test_resources_for_saved_study(project,spec):
    s=engine.create_study(project['project_id'],spec)
    r=mcp.read_resource('turboblade://study/'+s['study_id'])
    assert json.loads(r['contents'][0]['text'])['study_id']==s['study_id']
    with pytest.raises(core.DesignError):mcp.read_resource('file:///etc/passwd')


def test_prompt_reference(project):
    p=mcp.get_prompt({'name':'plan_blade_study','arguments':{'project_id':project['project_id'],'goal':'Explore TE geometry'}})
    text=p['messages'][0]['content']['text']
    assert 'Never silently' in text and 'No solver' in text


def test_http_nonfinite_input_is_structured_error(project,spec):
    spec['variables'][0]['low']=float('nan')
    raw=json.dumps({'project_id':project['project_id'],'spec':spec})
    with TestClient(app) as c:
        r=c.post('/api/study/preview',content=raw,headers={'content-type':'application/json'})
        assert r.status_code==422
        assert r.json()['detail']


def test_job_listing_cross_service(project,spec):
    s=engine.create_study(project['project_id'],spec)
    j=engine.start_job({'study_id':s['study_id'],'request_key':'list-test','max_cases':1},spawn=False)
    with TestClient(app) as c:
        h=c.get('/api/study/jobs',params={'study_id':s['study_id']}).json()
    m=mcp.dispatch('study_jobs',{'study_id':s['study_id']})
    assert h==m and h['items'][0]['job_id']==j['job_id']


@pytest.mark.protocol
@pytest.mark.cad
def test_actual_mcp_to_cad_job(workspace,project):
    """Actual stdio calls -> persisted supervisor -> CAD child -> STEP evidence."""
    import queue,threading,time
    proc=subprocess.Popen([sys.executable,str(ROOT/'mcp_server.py')],stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1,env=os.environ.copy())
    q=queue.Queue()
    def reader():
        for line in proc.stdout:q.put(line)
    threading.Thread(target=reader,daemon=True).start()
    counter=0
    def rpc(method,params):
        nonlocal counter
        counter+=1
        proc.stdin.write(json.dumps({'jsonrpc':'2.0','id':counter,'method':method,'params':params})+'\n');proc.stdin.flush()
        r=json.loads(q.get(timeout=25));assert r['id']==counter and 'error' not in r,r
        return r['result']
    def call(name,args):
        r=rpc('tools/call',{'name':name,'arguments':args});assert not r['isError'],r
        return r['structuredContent']
    try:
        rpc('initialize',{'protocolVersion':'2025-06-18','capabilities':{},'clientInfo':{'name':'acceptance','version':'1'}})
        spec={'name':'TEST ONLY - actual MCP CAD','method':'grid','samples':2,
              'operating':{'speed_rpm':1000},'variables':[{'name':'speed','domain':'operating',
              'low':1000,'high':1100,'levels':2,'bindings':[{'path':'/speed_rpm'}]}]}
        s=call('study_create',{'project_id':project['project_id'],'spec':spec})
        job=call('study_start',{'study_id':s['study_id'],'request_key':'mcp-cad-test','max_cases':2})
        deadline=time.monotonic()+120
        while job['status'] in ('QUEUED','RUNNING','CANCEL_REQUESTED') and time.monotonic()<deadline:
            time.sleep(.2);job=call('study_job_get',{'job_id':job['job_id']})
        assert job['status']=='COMPLETED' and job['cad_ready']==2 and job['cache_hits']==1,job
        case=call('study_case_get',{'study_id':s['study_id'],'index':1})
        assert case['artifact']['metrics']['brep_valid'] is True
        assert case['artifact']['metrics']['relative_volume_error']<1e-5
        assert case['artifact']['cfd_run'] is False
        jobs=call('study_jobs',{'study_id':s['study_id']})
        assert jobs['items'][0]['job_id']==job['job_id']
    finally:
        proc.stdin.close()
        try:proc.wait(timeout=5)
        except subprocess.TimeoutExpired:proc.kill();proc.wait()


# ---- Dual-era MCP (legacy initialize + stateless 2026-07-28) and registry tools ----
import socket,threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from turboblade import commands
MODERN='2026-07-28'
META={'io.modelcontextprotocol/protocolVersion':MODERN,'io.modelcontextprotocol/clientCapabilities':{},
      'io.modelcontextprotocol/clientInfo':{'name':'test','version':'0'}}


def modern(rid,method,params=None,meta=META):
    return {'jsonrpc':'2.0','id':rid,'method':method,'params':dict(params or {},_meta=meta)}


def stdio(requests,env=None):
    p=subprocess.run([sys.executable,str(ROOT/'mcp_server.py')],input='\n'.join(json.dumps(r) for r in requests)+'\n',
                     text=True,capture_output=True,timeout=60,env=env or os.environ.copy())
    assert p.returncode==0,p.stderr
    return {r['id']:r for r in map(json.loads,p.stdout.splitlines())}


def closed_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0));return s.getsockname()[1]


class FakeApp:
    """Stands in for app.py: answers POST /api/commands/{id} like ui_bridge.run_command."""
    def __init__(self):
        self.calls=[];outer=self
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*a):pass
            def do_POST(self):
                cid=self.path.rsplit('/',1)[-1]
                args=json.loads(self.rfile.read(int(self.headers['Content-Length'])) or b'{}')
                outer.calls.append((self.path,args))
                if cid=='history_undo':status,body=409,{'detail':'No open TurboBlade page'}
                else:status,body=200,{'id':cid,'kind':'page','result':{'echo':args,'pitch':90}}
                raw=json.dumps(body).encode()
                self.send_response(status);self.send_header('Content-Type','application/json')
                self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
        self.server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        self.url='http://127.0.0.1:%d'%self.server.server_address[1]
    def __enter__(self):
        threading.Thread(target=self.server.serve_forever,daemon=True).start();return self
    def __exit__(self,*a):self.server.shutdown();self.server.server_close()


@pytest.mark.protocol
def test_legacy_revisions_negotiate_and_keep_first_33_tools():
    published=json.loads((ROOT/'schemas'/'mcp-tools.json').read_text(encoding='utf-8'))['tools']
    assert len(published)==33
    for version in ('2024-11-05','2025-03-26','2025-06-18'):
        by=stdio([{'jsonrpc':'2.0','id':1,'method':'initialize','params':{'protocolVersion':version,'capabilities':{},'clientInfo':{'name':'t','version':'0'}}},
                  {'jsonrpc':'2.0','method':'notifications/initialized'},
                  {'jsonrpc':'2.0','id':2,'method':'tools/list'},
                  {'jsonrpc':'2.0','id':3,'method':'tools/call','params':{'name':'study_capabilities','arguments':{}}}])
        assert by[1]['result']['protocolVersion']==version and 'resultType' not in by[1]['result']
        tools=by[2]['result']['tools']
        assert len(tools)==len(commands.commands()) and 'ttlMs' not in by[2]['result']
        for old,new in zip(published,tools[:33]):
            assert (new['name'],new['description'],new['inputSchema'])==(old['name'],old['description'],old['inputSchema'])
        assert by[3]['result']['isError'] is False
        assert ('structuredContent' in by[3]['result'])==(version=='2025-06-18')


@pytest.mark.protocol
def test_modern_exchange_without_initialize():
    old_version=dict(META,**{'io.modelcontextprotocol/protocolVersion':'1900-01-01'})
    by=stdio([modern(1,'server/discover'),modern(2,'tools/list'),
              modern(3,'tools/call',{'name':'study_capabilities','arguments':{}}),
              modern(4,'tools/list',meta=old_version),
              modern(5,'tools/list',meta={'io.modelcontextprotocol/protocolVersion':MODERN}),
              modern(6,'ping'),modern(7,'tools/call',{'name':'no_such_tool','arguments':{}}),
              modern(8,'resources/read',{'uri':'turboblade://capabilities'}),
              modern(9,'resources/read',{'uri':'file:///etc/passwd'}),
              {'jsonrpc':'2.0','id':10,'method':'tools/list'},
              {'jsonrpc':'2.0','id':11,'method':'initialize','params':{'protocolVersion':'2025-06-18','capabilities':{}}},
              {'jsonrpc':'2.0','id':12,'method':'tools/list'}])
    server={'name':'turboblade-lab','version':core.VERSION}
    d=by[1]['result']
    assert d['resultType']=='complete' and d['supportedVersions'][0]==MODERN
    assert {'2024-11-05','2025-03-26','2025-06-18'}<=set(d['supportedVersions'])
    assert d['capabilities']['tools']=={'listChanged':False} and d['ttlMs']>0 and d['cacheScope']=='public'
    assert d['_meta']['io.modelcontextprotocol/serverInfo']==server
    t=by[2]['result']
    assert t['resultType']=='complete' and len(t["tools"])==len(commands.commands()) and t['ttlMs']>0 and t['cacheScope']=='public'
    c=by[3]['result']
    assert c['resultType']=='complete' and c['isError'] is False and c['_meta']['io.modelcontextprotocol/serverInfo']==server
    assert c['structuredContent']['cfd_adapter']=='not_configured'
    assert json.loads(c['content'][0]['text'])==c['structuredContent']
    assert by[4]['error']=={'code':-32022,'message':'Unsupported protocol version',
                            'data':{'supported':d['supportedVersions'],'requested':'1900-01-01'}}
    assert by[5]['error']['code']==-32602   # clientCapabilities is required
    assert by[6]['error']['code']==-32601   # ping is removed in 2026-07-28
    assert by[7]['error']['code']==-32602 and 'no_such_tool' in by[7]['error']['message']
    r=by[8]['result'];assert r['resultType']=='complete' and r['ttlMs']==0 and r['cacheScope']=='private'
    assert by[9]['error']['code']==-32602 and by[9]['error']['data']['uri']=='file:///etc/passwd'
    assert by[10]['error']['message']=='Initialize first'   # legacy requests still need initialize
    assert by[11]['result']['protocolVersion']=='2025-06-18' and len(by[12]['result']["tools"])==len(commands.commands())


def test_tool_list_equals_registry():
    reg={c['id']:c for c in commands.resolve(commands.load_raw(),mcp.TOOLS)['commands']}
    assert len(mcp.LIST_TOOLS)==len(reg)
    assert [t['name'] for t in mcp.LIST_TOOLS[:33]]==[t['name'] for t in mcp.TOOLS]
    assert {t['name'] for t in mcp.LIST_TOOLS}==set(reg)
    for t in mcp.LIST_TOOLS:
        c=reg[t['name']];a=t['annotations']
        assert t['inputSchema']==c['input_schema']
        assert (a['readOnlyHint'],a['destructiveHint'],a['idempotentHint'])==tuple(c['annotations'][k] for k in ('readOnly','destructive','idempotent'))
        assert ('open TurboBlade page' in t['description'])==(c['kind']=='page')
    assert mcp.VALIDATORS.keys()=={t['name'] for t in mcp.TOOLS}   # ui_bridge routes service calls by this


def test_page_tool_without_app_is_clear_tool_error(monkeypatch):
    monkeypatch.setenv('TURBOBLADE_APP_URL','http://127.0.0.1:%d'%closed_port())
    call={'name':'ui_state_get','arguments':{}}
    for request,state in ((modern(1,'tools/call',call),{'initialized':False,'protocol':'2025-06-18'}),
                          ({'jsonrpc':'2.0','id':1,'method':'tools/call','params':call},{'initialized':True,'protocol':'2025-06-18'})):
        r=mcp.handle(request,state)['result']
        e=r['structuredContent']
        assert r['isError'] is True and e['error_code']=='AppNotRunning'
        assert 'python app.py' in e['error'] and e['retryable'] is True
    monkeypatch.setenv('TURBOBLADE_APP_URL','http://example.com:8765')
    r=mcp.handle(modern(2,'tools/call',call),{})['result']
    assert r['isError'] is True and 'loopback' in r['structuredContent']['error']


def test_page_tool_arguments_checked_before_forwarding(monkeypatch):
    with FakeApp() as fake:
        monkeypatch.setenv('TURBOBLADE_APP_URL',fake.url)
        r=mcp.handle(modern(1,'tools/call',{'name':'view_set','arguments':{'preset':'nope'}}),{})['result']
        assert r['isError'] is True and 'Invalid tool arguments' in r['structuredContent']['error'] and fake.calls==[]


@pytest.mark.protocol
def test_page_tool_forwarded_to_fake_app():
    with FakeApp() as fake:
        env=os.environ.copy();env['TURBOBLADE_APP_URL']=fake.url
        by=stdio([modern(1,'tools/call',{'name':'view_set','arguments':{'preset':'top'}}),
                  modern(2,'tools/call',{'name':'history_undo','arguments':{}})],env=env)
    r=by[1]['result']
    assert r['isError'] is False and r['structuredContent']=={'echo':{'preset':'top'},'pitch':90}
    assert fake.calls[0]==('/api/commands/view_set',{'preset':'top'})
    e=by[2]['result']['structuredContent']
    assert by[2]['result']['isError'] is True and e['error_code']=='NoOpenPage' and 'No open TurboBlade page' in e['error']


def test_registry_service_tool_runs_in_process():
    r=mcp.handle(modern(1,'tools/call',{'name':'design_preview','arguments':{'design':core.preset('axial_turbine')}}),{})['result']
    assert r['isError'] is False and r['structuredContent']
