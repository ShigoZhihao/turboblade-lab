"""Small JSON-Schema-validated MCP stdio transport. No LLM/solver included.
Implements newline JSON-RPC tools, resources, prompts and both protocol eras:
legacy revisions negotiated with initialize, and the stateless 2026-07-28 revision
where every request carries its version in _meta (see docs/MCP.md).
Every command of the shared registry (web/commands.json) is a tool. Page commands
are forwarded over loopback HTTP to the running app, which hands them to the open page.
The host supplies the agent/harness/model. Legacy blade exports remain synchronous; use study_start/job_get/cancel for durable, cancellable batch work.
"""
from __future__ import annotations
import json,os,sys,traceback
import urllib.error,urllib.parse,urllib.request
from turboblade import blade_core as core
from turboblade import commands
from turboblade import service

STR={'type':'string'}
def schema(properties,required=()):return {'type':'object','properties':properties,'required':list(required),'additionalProperties':False}
TOOLS=[
 {'name':'blade_presets','description':'Read available seed designs and exact angle/thickness conventions. No aerodynamic validity is implied.','inputSchema':schema({})},
 {'name':'blade_create','description':'Create an immutable design from one of the example geometry seeds (pumps, turbines, fans, inducers, compressors). Returns full design and content hash.','inputSchema':schema({'preset_name':{'type':'string','enum':list(core.PRESETS)},'name':STR})},
 {'name':'blade_get','description':'Read a design by its exact ID; required before modifying an existing design.','inputSchema':schema({'design_id':STR},['design_id'])},
 {'name':'blade_patch','description':'Apply checked replace operations to a new immutable design. Original remains unchanged. Each path is an exact JSON pointer, e.g. /beta/2/4.','inputSchema':schema({'design_id':STR,'changes':{'type':'array','minItems':1,'maxItems':100,'items':schema({'path':STR,'value':{}},['path','value'])},'reason':STR},['design_id','changes'])},
 {'name':'blade_validate','description':'Run geometric parameter checks only. Not a CAD solid certificate, collision proof or CFD evaluation.','inputSchema':schema({'design_id':STR},['design_id'])},
 {'name':'blade_export','description':'Generate STEP B-rep, re-import and validate; returns paths, solid count, volume, hashes, and preview. fluid is an extended 360-degree passage, no mesh/solver. Export choices periodic_* (one passage) and full_* (360 degrees) write the fluid, the solid or both as named STEP bodies.','inputSchema':schema({'design_id':STR,'kind':{'type':'string','enum':list(core.CAD_KINDS)}},['design_id'])},
 {'name':'blade_clearance','description':'Compute CAD minimum distance for same/adjacent unfilleted blade sets. Not a flow-normal throat area or global collision proof.','inputSchema':schema({'design_id':STR},['design_id'])},
 {'name':'blade_compare','description':'Return exact field differences and geometry screening. Never ranks hydraulic performance.','inputSchema':schema({'first_id':STR,'second_id':STR},['first_id','second_id'])},
 {'name':'blade_triangles','description':'Calculate assumed incompressible LE/TE velocity triangles from explicit Q,n,H,efficiency and swirl closure. Not achieved performance or CFD. Disabled unless design_point.enabled is true.','inputSchema':schema({'design_id':STR},['design_id'])},
 {'name':'blade_fit_edges','description':'Explicitly change main-blade LE/TE beta to the assumed flow angles minus supplied flow-minus-metal targets. Creates a new immutable design and reports exact changes; other inputs remain unchanged. Requires enabled design point, beta mode and untrimmed main blade.','inputSchema':schema({'design_id':STR,'reason':STR},['design_id','reason'])},
]

def legacy_dispatch(name:str,args:dict):
    spec=next((t for t in TOOLS if t['name']==name),None)
    if spec is None:raise core.DesignError('Unknown tool')
    if not isinstance(args,dict):raise core.DesignError('arguments must be an object')
    s=spec['inputSchema']
    if set(args)-set(s['properties']) or set(s['required'])-set(args):raise core.DesignError('Unknown/missing tool arguments')
    if name=='blade_presets':return {'presets':core.PRESETS,'conventions':core.validate(core.preset())}
    if name=='blade_create':return service.create_design(**args)
    if name=='blade_get':return {'design_id':args['design_id'],'design':service.get_design(args['design_id'])}
    if name=='blade_patch':return service.patch_design(**args)
    if name=='blade_validate':return core.validate(service.get_design(args['design_id']))
    if name=='blade_export':return service.export_design(**args)
    if name=='blade_clearance':return service.clearance_check(**args)
    if name=='blade_compare':return service.compare_designs(**args)
    if name=='blade_triangles':return service.velocity_triangles(**args)
    if name=='blade_fit_edges':return service.fit_edge_angles(**args)
    raise core.DesignError('Unknown tool')

from jsonschema import Draft202012Validator
from study import mcp_tools,engine,store
from study.models import StudySpec,ProjectInput
from study.planning import clean_json
from pydantic import ValidationError

for tool in TOOLS:
    ro=tool['name'] in ('blade_presets','blade_get','blade_validate','blade_compare','blade_triangles')
    tool['annotations']={'readOnlyHint':ro,'destructiveHint':False,'idempotentHint':ro,'openWorldHint':False}
    tool['outputSchema']={'type':'object','additionalProperties':True}
TOOLS+=mcp_tools.TOOLS
VALIDATORS={t['name']:Draft202012Validator(t['inputSchema']) for t in TOOLS}
for t in TOOLS:Draft202012Validator.check_schema(t['inputSchema'])


def dispatch(name:str,args:dict):
    if name not in VALIDATORS:raise core.DesignError('Unknown tool')
    clean_json(args)
    errors=sorted(VALIDATORS[name].iter_errors(args),key=lambda e:str(e.path))
    if errors:raise core.DesignError('Invalid tool arguments: '+errors[0].message)
    if any(t['name']==name for t in mcp_tools.TOOLS):return mcp_tools.dispatch(name,args)
    return legacy_dispatch(name,args)

# Registry tools. TOOLS and VALIDATORS stay the 33 in-process tools: commands.py and
# ui_bridge.py treat them as the MCP twins of service commands. LIST_TOOLS adds every
# other registry command, after the 33, in registry order, so old clients see the
# same first 33 entries.
REGISTRY=commands.resolve(commands.load_raw(),TOOLS)
REGISTRY_COMMANDS={c['id']:c for c in REGISTRY['commands'] if c['id'] not in VALIDATORS}
REGISTRY_VALIDATORS={k:Draft202012Validator(c['input_schema']) for k,c in REGISTRY_COMMANDS.items()}
PAGE_NOTE=' Runs in the open TurboBlade page: needs the app (python app.py) and the page open in a browser.'


def registry_tool(c):
    a=c['annotations']
    text=c.get('description') or c['title']+'.'
    if c['kind']=='page':text+=PAGE_NOTE
    return {'name':c['id'],'description':text,'inputSchema':c['input_schema'],
            'annotations':{'title':c['title'],'readOnlyHint':a['readOnly'],'destructiveHint':a['destructive'],
                           'idempotentHint':a['idempotent'],'openWorldHint':False}}
LIST_TOOLS=TOOLS+[registry_tool(c) for c in REGISTRY['commands'] if c['id'] in REGISTRY_COMMANDS]

# Forwarding to the app. Loopback only: design data must not leave the workstation.
APP_URL_ENV='TURBOBLADE_APP_URL'
DEFAULT_APP_URL='http://127.0.0.1:8765'
FORWARD_TIMEOUT_S=20.0   # the app waits 10 s for the page (ui_bridge.TIMEOUT_S)
MAX_REPLY_BYTES=20_000_000


class AppNotRunning(RuntimeError):retryable=True
class NoOpenPage(RuntimeError):retryable=True
class PageTimeout(RuntimeError):retryable=True
class PageCommandError(RuntimeError):retryable=False


def app_url():
    url=(os.environ.get(APP_URL_ENV) or DEFAULT_APP_URL).strip().rstrip('/')
    p=urllib.parse.urlsplit(url)
    if p.scheme!='http' or p.hostname not in ('127.0.0.1','localhost','::1') or p.path or p.query or p.fragment:
        raise core.DesignError(APP_URL_ENV+' must be a loopback http://host:port address, got '+url)
    return url


def forward(name,args):
    base=app_url()
    req=urllib.request.Request(base+'/api/commands/'+urllib.parse.quote(name,safe=''),method='POST',
        data=json.dumps(args,ensure_ascii=True,allow_nan=False).encode('utf-8'),
        headers={'Content-Type':'application/json','Accept':'application/json'})
    # No proxy: a system proxy setting must not intercept loopback traffic.
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req,timeout=FORWARD_TIMEOUT_S) as r:raw=r.read(MAX_REPLY_BYTES)
    except urllib.error.HTTPError as exc:
        try:detail=json.loads(exc.read(100_000)).get('detail')
        except Exception:detail=None
        detail=detail if isinstance(detail,str) else json.dumps(detail) if detail else exc.reason
        if exc.code==409:raise NoOpenPage('No open TurboBlade page: open '+base+' in a browser, then retry. ('+str(detail)+')') from None
        if exc.code==504:raise PageTimeout('The TurboBlade page did not answer in time: '+str(detail)) from None
        raise PageCommandError('The app answered HTTP %d: %s'%(exc.code,detail)) from None
    except OSError as exc:
        reason=getattr(exc,'reason',exc)
        raise AppNotRunning('TurboBlade app is not reachable at '+base+' ('+str(reason)+'). Start it with "python app.py", '
                            'open the page, or set '+APP_URL_ENV+'.') from None
    try:body=json.loads(raw)
    except ValueError:body=None
    if not isinstance(body,dict) or 'result' not in body:raise PageCommandError('The app sent an unexpected reply')
    return body['result']


def call_tool(name,args):
    """Run one tool of LIST_TOOLS. Returns a JSON object (structuredContent must be one)."""
    if name in VALIDATORS:return dispatch(name,args)
    c=REGISTRY_COMMANDS.get(name)
    if c is None:raise core.DesignError('Unknown tool')
    if not isinstance(args,dict):raise core.DesignError('arguments must be an object')
    clean_json(args)
    errors=sorted(REGISTRY_VALIDATORS[name].iter_errors(args),key=lambda e:str(e.path))
    if errors:raise core.DesignError('Invalid tool arguments: '+errors[0].message)
    if c['kind']=='service':
        # app.py owns these functions (shared with its HTTP routes); importing it
        # registers them without starting a server.
        import app
        from turboblade import ui_bridge
        if name not in ui_bridge.LOCAL_SERVICES:raise core.DesignError('Service command has no handler: '+name)
        data=ui_bridge.LOCAL_SERVICES[name](args)
    else:data=forward(name,args)
    return data if isinstance(data,dict) else {'result':data}

RESOURCES=[
 {'uri':'turboblade://capabilities','name':'Runtime capabilities','mimeType':'application/json'},
 {'uri':'turboblade://schemas/study-spec','name':'Study input schema','mimeType':'application/json'},
 {'uri':'turboblade://schemas/project','name':'Project input schema','mimeType':'application/json'},
]
TEMPLATES=[{'uriTemplate':'turboblade://'+k+'/{id}','name':k.title(),'mimeType':'application/json'} for k in ('project','study','job')]


def read_resource(uri):
    if uri=='turboblade://capabilities':obj=engine.capabilities()
    elif uri=='turboblade://schemas/study-spec':obj=StudySpec.model_json_schema()
    elif uri=='turboblade://schemas/project':obj=ProjectInput.model_json_schema()
    else:
        import re
        match=re.fullmatch(r'turboblade://(project|study|job)/([a-f0-9]+)',str(uri))
        if not match:raise core.DesignError('Unknown resource URI')
        kind,id_=match.groups()
        obj={'project':store.get_project,'study':store.get_study,'job':store.get_job}[kind](id_)
    return {'contents':[{'uri':uri,'mimeType':'application/json','text':json.dumps(obj,ensure_ascii=True,allow_nan=False)}]}

PROMPTS=[{'name':'plan_blade_study','description':'A constrained, evidence-preserving DOE/CAD workflow; never fabricate CFD.',
          'arguments':[{'name':'project_id','required':True},{'name':'goal','required':True}]}]


def get_prompt(params):
    if params.get('name')!='plan_blade_study':raise core.DesignError('Unknown prompt')
    args=params.get('arguments',{})
    if set(args)!={'project_id','goal'} or not all(isinstance(v,str) for v in args.values()):raise core.DesignError('project_id and goal required')
    store.checked_id(args['project_id'])
    if len(args['goal'])>3000:raise core.DesignError('Goal too long')
    text=('Project: '+args['project_id']+'\nUser goal: '+args['goal']+'\n'
          'Read project_get and study_variables first. Preserve user geometry. State units and ranges; '
          'keep operating values separate from target head/assumed efficiency. Preview explicit bindings '
          'and constraints, inspect rejects, then create a study. Start only the user-authorized number '
          'of CAD cases with an idempotency key; poll study_job_get and inspect failures. Never silently '
          'reduce fillets or omit a feature. Use study_cancel to stop and study_recover only after '
          'checking stale jobs. CAD_READY is not CFD convergence. No solver or surrogate model training '
          'adapter is configured. Export actual parameters and evidence, never invented results.')
    return {'description':'TurboBlade Study workflow','messages':[{'role':'user','content':{'type':'text','text':text}}]}


# Protocol eras. Legacy: initialize selects one revision for the whole stdio process.
# Modern (2026-07-28): no handshake; each request carries version and client capabilities
# in params._meta and is served on its own. The specification pages are cited in docs/MCP.md.
LEGACY_VERSIONS=['2024-11-05','2025-03-26','2025-06-18']
MODERN_VERSIONS=['2026-07-28']
SUPPORTED_VERSIONS=MODERN_VERSIONS+LEGACY_VERSIONS[::-1]
META_VERSION='io.modelcontextprotocol/protocolVersion'
META_CAPABILITIES='io.modelcontextprotocol/clientCapabilities'
META_SERVER='io.modelcontextprotocol/serverInfo'
UNSUPPORTED_VERSION=-32022
LIST_TTL_MS=3_600_000    # tool/resource/prompt lists only change with a new server release
SERVER_INFO={'name':'turboblade-lab','version':core.VERSION}
CAPABILITIES={'tools':{'listChanged':False},'resources':{'subscribe':False,'listChanged':False},'prompts':{'listChanged':False}}
INSTRUCTIONS=('Use Study tools for bounded, durable CAD jobs. Actual CFD and surrogate model adapters are not configured. '
              'Native CAD validity is not physical validation.')


class RpcError(Exception):
    def __init__(self,code,message,data=None):
        super().__init__(message);self.code=code;self.data=data


def tool_result(name,args,protocol,modern=False):
    # Modern revision: unknown tool and malformed arguments are protocol errors.
    if modern and (not isinstance(name,str) or (name not in VALIDATORS and name not in REGISTRY_COMMANDS)):
        raise RpcError(-32602,'Unknown tool: '+str(name))
    if modern and not isinstance(args,dict):raise RpcError(-32602,'arguments must be an object')
    try:
        data=call_tool(name,args)
        clean_json(data)
        result={'content':[{'type':'text','text':json.dumps(data,ensure_ascii=True,allow_nan=False)}],'isError':False}
    except Exception as exc:
        data={'success':False,'error':str(exc),'error_code':type(exc).__name__,'retryable':bool(getattr(exc,'retryable',False))}
        result={'content':[{'type':'text','text':json.dumps(data)}],'isError':True}
    if protocol>='2025-06-18':result['structuredContent']=data
    return result


def modern_version(params):
    """Return the request's modern revision, None for a legacy request, or raise."""
    meta=params.get('_meta')
    if not isinstance(meta,dict) or META_VERSION not in meta:return None
    version=meta[META_VERSION]
    if not isinstance(version,str):raise RpcError(-32602,'Invalid params: _meta '+META_VERSION+' must be a string')
    if version in LEGACY_VERSIONS:return None   # a legacy revision keeps its initialize semantics
    if version not in MODERN_VERSIONS:
        raise RpcError(UNSUPPORTED_VERSION,'Unsupported protocol version',{'supported':SUPPORTED_VERSIONS,'requested':version})
    if not isinstance(meta.get(META_CAPABILITIES),dict):
        raise RpcError(-32602,'Invalid params: _meta '+META_CAPABILITIES+' is required')
    return version


def cacheable(result,ttl_ms,scope):
    result['ttlMs']=ttl_ms;result['cacheScope']=scope
    return result


def handle_modern(method,params,version):
    if method=='server/discover':
        result=cacheable({'supportedVersions':SUPPORTED_VERSIONS,'capabilities':CAPABILITIES,'instructions':INSTRUCTIONS},LIST_TTL_MS,'public')
    elif method=='tools/list':result=cacheable({'tools':LIST_TOOLS},LIST_TTL_MS,'public')
    elif method=='resources/list':result=cacheable({'resources':RESOURCES},LIST_TTL_MS,'public')
    elif method=='resources/templates/list':result=cacheable({'resourceTemplates':TEMPLATES},LIST_TTL_MS,'public')
    elif method=='prompts/list':result=cacheable({'prompts':PROMPTS},LIST_TTL_MS,'public')
    elif method=='resources/read':
        uri=params.get('uri')
        try:result=read_resource(uri)
        except Exception as exc:raise RpcError(-32602,'Resource not found',{'uri':uri,'reason':str(exc)}) from None
        # Workspace records (jobs, studies) change at any time and belong to this workstation.
        result=cacheable(result,0,'private')
    elif method=='prompts/get':
        try:result=get_prompt(params)
        except Exception as exc:raise RpcError(-32602,'Invalid params: '+str(exc)) from None
    elif method=='tools/call':result=tool_result(params.get('name'),params.get('arguments',{}),version,modern=True)
    else:raise RpcError(-32601,'Method not found')
    result['resultType']='complete'
    result['_meta']={META_SERVER:SERVER_INFO}
    return result


def handle_legacy(method,params,state):
    if method=='initialize':
        requested=params.get('protocolVersion',LEGACY_VERSIONS[-1])
        state['protocol']=requested if requested in LEGACY_VERSIONS else LEGACY_VERSIONS[-1]
        state['initialized']=True
        return {'protocolVersion':state['protocol'],'capabilities':CAPABILITIES,'serverInfo':SERVER_INFO,'instructions':INSTRUCTIONS}
    if method=='ping':return {}
    if method=='server/discover':
        raise RpcError(-32602,'Invalid params: server/discover needs _meta '+META_VERSION+' and '+META_CAPABILITIES)
    if not state['initialized']:raise ValueError('Initialize first')
    if method=='tools/list':return {'tools':LIST_TOOLS}
    if method=='resources/list':return {'resources':RESOURCES}
    if method=='resources/templates/list':return {'resourceTemplates':TEMPLATES}
    if method=='resources/read':return read_resource(params.get('uri'))
    if method=='prompts/list':return {'prompts':PROMPTS}
    if method=='prompts/get':return get_prompt(params)
    if method=='tools/call':return tool_result(params.get('name'),params.get('arguments',{}),state['protocol'])
    raise RpcError(-32601,'Method not found')


def handle(request,state):
    """Answer one parsed JSON-RPC message; None for notifications."""
    rid=None
    try:
        if not isinstance(request,dict) or request.get('jsonrpc')!='2.0' or not isinstance(request.get('method'),str):
            raise ValueError('Invalid JSON-RPC request')
        if 'id' not in request:
            # MCP initialization/cancel notifications have no response. Durable
            # jobs are cancelled explicitly through study_cancel, not RPC IDs.
            return None
        rid=request['id']
        if isinstance(rid,(dict,list,bool)) or rid is None:raise ValueError('Invalid request ID')
        method=request['method'];params=request.get('params',{})
        if not isinstance(params,dict):raise ValueError('params must be an object')
        version=None if method=='initialize' else modern_version(params)
        result=handle_modern(method,params,version) if version else handle_legacy(method,params,state)
        return {'jsonrpc':'2.0','id':rid,'result':result}
    except RpcError as exc:
        error={'code':exc.code,'message':str(exc)}
        if exc.data is not None:error['data']=exc.data
        return {'jsonrpc':'2.0','id':rid,'error':error}
    except Exception as exc:return {'jsonrpc':'2.0','id':rid,'error':{'code':-32600,'message':str(exc)}}


def main():
    # Native CAD libraries may print to stdout. Preserve a separate protocol FD.
    output=os.fdopen(os.dup(sys.stdout.fileno()),'w',encoding='utf-8',buffering=1)
    os.dup2(sys.stderr.fileno(),sys.stdout.fileno())
    state={'initialized':False,'protocol':LEGACY_VERSIONS[-1]}
    while True:
        raw=sys.stdin.buffer.readline(2_000_001)
        if not raw:break
        if len(raw)>2_000_000:
            while not raw.endswith(b'\n'):
                raw=sys.stdin.buffer.readline(2_000_001)
                if not raw:break
            reply={'jsonrpc':'2.0','id':None,'error':{'code':-32600,'message':'Message exceeds 2 MB'}}
        else:
            try:request=json.loads(raw,parse_constant=lambda value: (_ for _ in ()).throw(ValueError('Nonfinite JSON number')))
            except (json.JSONDecodeError,UnicodeDecodeError,ValueError):
                output.write(json.dumps({'jsonrpc':'2.0','id':None,'error':{'code':-32700,'message':'Invalid JSON'}})+'\n');continue
            reply=handle(request,state)
            if reply is None:continue
        output.write(json.dumps(reply,ensure_ascii=True,allow_nan=False)+'\n');output.flush()

if __name__=='__main__':main()
