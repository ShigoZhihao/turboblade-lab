"""Declarative tools and structured arguments. No generic shell/filesystem tool."""
from __future__ import annotations
from .models import ProjectInput,StudySpec,StartJob,RecordResult,DatasetRequest
from . import engine,store,datasets
from .planning import variable_catalog

STR={'type':'string'}
ID={'type':'string','pattern':'^[0-9a-f]{64}$'}
JOB={'type':'string','pattern':'^[0-9a-f]{32}$'}

def schema(props,required=()):return {'type':'object','properties':props,'required':list(required),'additionalProperties':False}

def embedded(model):
    # Pydantic refs point at the surrounding root: use self-contained refs after
    # relocating definitions into the parent schema via make().
    return model.model_json_schema()

def make(name,description,inputs,read=False,destructive=False,idempotent=False):
    # Hoist definitions out of nested model properties for Draft202012 validation.
    defs={}
    def walk(node):
        if isinstance(node,dict):
            if '$defs' in node:
                defs.update(node.pop('$defs'))
            for x in list(node.values()):walk(x)
        elif isinstance(node,list):
            for x in node:walk(x)
    walk(inputs)
    if defs:inputs['$defs']=defs
    return {'name':name,'description':description,'inputSchema':inputs,
            'annotations':{'title':name.replace('_',' ').title(),'readOnlyHint':read,
                           'destructiveHint':destructive,'idempotentHint':idempotent or read,'openWorldHint':False},
            'outputSchema':{'type':'object','additionalProperties':True}}

TOOLS=[
 make('study_capabilities','Read limits and integration status. No CFD/surrogate model adapter is configured.',schema({}),True),
 make('project_create','Create immutable, normalized project from actual design JSON. Do not replace user geometry with a seed.',embedded(ProjectInput),idempotent=True),
 make('project_list','List projects in this workspace.',schema({}),True),
 make('project_get','Read full immutable project including design and source/runtime fingerprints.',schema({'project_id':ID},['project_id']),True),
 make('project_export','Export checksummed project and study definitions as portable JSON. No native CAD feature tree.',schema({'project_id':ID},['project_id']),True),
 make('project_import','Import checksummed definitions; re-plan under current generator. Does not restore result/cache history.',schema({'bundle':{'type':'object'}},['bundle']),idempotent=True),
 make('study_variables','Read existing scalar geometry paths and unit hints; inspect before creating bindings.',schema({'project_id':ID},['project_id']),True),
 make('study_preview','Deterministically preview bounded DOE and rejected/duplicate points, without saving a study. PLANNED is not CAD validity.',schema({'project_id':ID,'spec':embedded(StudySpec)},['project_id','spec']),True),
 make('study_create','Persist reproducible DOE cases. Existing identical study is returned. Does not build CAD or run CFD.',schema({'project_id':ID,'spec':embedded(StudySpec)},['project_id','spec']),idempotent=True),
 make('study_list','List studies, optional project filter.',schema({'project_id':ID}),True),
 make('study_get','Read current study summary and status counts.',schema({'study_id':ID},['study_id']),True),
 make('study_cases','Read paginated cases; designs omitted by default to limit context.',schema({'study_id':ID,'offset':{'type':'integer','minimum':0},'limit':{'type':'integer','minimum':1,'maximum':200}},['study_id']),True),
 make('study_case_get','Read one case, exact design, operating assumptions, simulation metadata and CAD evidence.',schema({'study_id':ID,'index':{'type':'integer','minimum':0}},['study_id','index']),True),
 make('study_start','Start a bounded CAD-only subprocess job; return immediately. request_key is idempotent for identical arguments. One job active per workspace. Never launches a solver.',embedded(StartJob),idempotent=True),
 make('study_jobs','List durable jobs, including across browser/MCP restarts.',schema({'study_id':ID}),True),
 make('study_job_get','Read durable job status, counters and heartbeat. Does not restart jobs.',schema({'job_id':JOB},['job_id']),True),
 make('study_cancel','Request cancellation; terminates current CAD child and preserves committed cases. Poll job for acknowledgement.',schema({'job_id':JOB},['job_id']),destructive=True,idempotent=True),
 make('study_recover','Explicitly fence stale jobs and mark in-flight cases INTERRUPTED. Does not kill unrelated processes; inspect local OS after crashes.',schema({'stale_seconds':{'type':'integer','minimum':30,'maximum':86400}}),destructive=True,idempotent=True),
 make('study_events','Read structured audit events incrementally.',schema({'study_id':ID,'after':{'type':'integer','minimum':0},'limit':{'type':'integer','minimum':1,'maximum':200}},['study_id']),True),
 make('study_bundle','Write a portable ZIP of parameters, CAD and evidence in this workspace. No arbitrary path access.',schema({'study_id':ID},['study_id'])),
 make('study_result_register','Register external, user-staged evidence under workspace/incoming. Reports supplied checks, does not execute CFD. Fixtures are never admitted to training manifests.',schema({'study_id':ID,'result':embedded(RecordResult)},['study_id','result']),idempotent=True),
 make('study_results','Read latest registered result per case, including explicit source/quality.',schema({'study_id':ID},['study_id']),True),
 make('study_dataset_export','Export vendor-neutral, geometry-grouped dataset manifest using external PASS evidence only. Fails with no CFD data; not a native surrogate model file.',schema({'study_id':ID,'options':embedded(DatasetRequest)},['study_id'])),
]


def dispatch(name,args):
    if name=='study_capabilities':return engine.capabilities()
    if name=='project_create':return engine.create_project(args)
    if name=='project_list':return {'items':store.list_projects()}
    if name=='project_get':return store.get_project(**args)
    if name=='project_export':return engine.export_project(**args)
    if name=='project_import':return engine.import_project(**args)
    if name=='study_variables':return {'items':variable_catalog(store.get_project(args['project_id'])['design'])}
    if name=='study_preview':
        p=engine.preview_study(**args)
        p['case_preview']=[{k:v for k,v in x.items() if k not in ('design','screen')} for x in p.pop('cases')[:20]]
        p['preview_limit']=20
        return p
    if name=='study_create':return engine.create_study(**args)
    if name=='study_list':return {'items':store.list_studies(**args)}
    if name=='study_get':return store.get_study(**args)
    if name=='study_cases':return store.list_cases(**args)
    if name=='study_case_get':return store.get_case(**args)
    if name=='study_start':return engine.start_job(args)
    if name=='study_jobs':return {'items':store.list_jobs(**args)}
    if name=='study_job_get':return store.get_job(**args)
    if name=='study_cancel':return engine.cancel_job(**args)
    if name=='study_recover':return engine.recover_stale_jobs(**args)
    if name=='study_events':return store.list_events(**args)
    if name=='study_bundle':return datasets.study_bundle(**args)
    if name=='study_result_register':return datasets.record_result(args['study_id'],args['result'])
    if name=='study_results':return {'items':datasets.latest_results(**args)}
    if name=='study_dataset_export':return datasets.dataset_export(**args)
    raise ValueError('Unknown study tool')
