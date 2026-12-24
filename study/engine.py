"""Public application actions. Start is idempotent and returns a persistent job ID."""
from __future__ import annotations
import copy
import json
import os
import subprocess
import sys
import time
import uuid
from pathlib import Path
from turboblade import blade_core as core
from turboblade import service
from turboblade.version import APP_VERSION, PROJECT_SCHEMA_VERSION
from .models import ProjectInput, StudySpec, StartJob
from .planning import project_document, plan, variable_catalog, digest, environment, sha_file
from . import store

ACTIVE=('QUEUED','RUNNING','CANCEL_REQUESTED')


def create_project(data:dict)->dict:
    doc=project_document(ProjectInput.model_validate(data))
    with store.transaction() as c:
        inserted=c.execute('INSERT OR IGNORE INTO projects VALUES(?,?,?)',(doc['project_id'],store.dump(doc),time.time())).rowcount
        if inserted:store.event(c,'project_created',{'project_id':doc['project_id'],'name':doc['name']})
    return doc


def preview_study(project_id:str,spec:dict)->dict:
    return plan(store.get_project(project_id),StudySpec.model_validate(spec))


def create_study(project_id:str,spec:dict)->dict:
    doc=preview_study(project_id,spec)
    cases=doc.pop('cases')
    with store.transaction() as c:
        inserted=c.execute('INSERT OR IGNORE INTO studies VALUES(?,?,?,?)',
                           (doc['study_id'],project_id,store.dump(doc),time.time())).rowcount
        if inserted:
            c.executemany('INSERT INTO cases VALUES(?,?,?,?)',[(doc['study_id'],p['index'],p['status'],store.dump(p)) for p in cases])
            store.event(c,'study_created',{'spec':doc['spec'],'summary':doc['summary']},doc['study_id'])
    return store.get_study(doc['study_id'])


def export_project(project_id:str)->dict:
    project=store.get_project(project_id)
    with store.read_connection() as c:
        count=c.execute('SELECT COUNT(*) FROM studies WHERE project_id=?',(project_id,)).fetchone()[0]
    if count>200:raise core.DesignError('Project has more than 200 study definitions; export individual Study bundles or split the project. No truncated project was exported.')
    studies=store.list_studies(project_id,limit=200)
    body={'format':'turboblade-project','schema_version':PROJECT_SCHEMA_VERSION,
          'project':project,'study_specs':[s['spec'] for s in studies],
          'note':'Parameter source and study definitions, not a native CAD feature tree. Generated CAD and results are in study bundles.'}
    return {**body,'checksum':digest(body)}


def import_project(bundle:dict)->dict:
    if not isinstance(bundle,dict):raise core.DesignError('Project bundle must be an object')
    body={k:v for k,v in bundle.items() if k!='checksum'}
    if bundle.get('checksum')!=digest(body):raise core.DesignError('Project checksum mismatch')
    if body.get('format')!='turboblade-project' or body.get('schema_version')!=PROJECT_SCHEMA_VERSION:
        raise core.DesignError('Unsupported project format/schema')
    old=body['project']
    if len(body.get('study_specs',[]))>200:raise core.DesignError('Too many study specs')
    # Validate all plans before committing project import.
    data={'name':old['name'],'description':old.get('description',''),'design':old['design']}
    project=project_document(ProjectInput.model_validate(data))
    specs=[StudySpec.model_validate(s) for s in body.get('study_specs',[])]
    for s in specs:plan(project,s)
    project=create_project(data)
    studies=[create_study(project['project_id'],s.model_dump(mode='json')) for s in specs]
    return {'project':project,'studies':studies,'source_project_id':old['project_id'],
            'generator_changed':old.get('created_with')!=project['created_with'],
            'note':'Imported definitions are re-planned with this generator. Old generated CAD is not silently trusted.'}


def start_job(data:dict,*,spawn=True)->dict:
    req=StartJob.model_validate(data)
    header=store.get_study(req.study_id)
    if header['generator']!=environment():
        raise core.DesignError('Generator/runtime changed. Clone/re-plan the study; do not reuse an old build ID.')
    job_id=uuid.uuid4().hex
    signature=digest(req.model_dump(mode='json'))
    with store.transaction() as c:
        old=c.execute('SELECT id,body FROM jobs WHERE study_id=? AND request_key=?',(req.study_id,req.request_key)).fetchone()
        if old:
            b=store.load(old['body'])
            if b['request_signature']!=signature:raise core.DesignError('Idempotency key already used with different arguments')
            return store.get_job(old['id'])
        active=c.execute("SELECT id FROM jobs WHERE status IN ('QUEUED','RUNNING','CANCEL_REQUESTED') LIMIT 1").fetchone()
        if active:raise core.DesignError('CAD worker busy; inspect job '+active['id']+' or explicitly recover a stale job')
        statuses=['PLANNED','INTERRUPTED','CANCELLED']+(['CAD_FAILED','SCREEN_FAILED'] if req.retry_failed else [])
        marks=','.join('?' for _ in statuses)
        rows=c.execute(f'SELECT idx FROM cases WHERE study_id=? AND status IN ({marks}) ORDER BY idx LIMIT ?',
                       [req.study_id]+statuses+[req.max_cases]).fetchall()
        if not rows:raise core.DesignError('No eligible cases. Failed cases require retry_failed=true.')
        b={'job_id':job_id,'study_id':req.study_id,'request_key':req.request_key,
           'request_signature':signature,'created_utc':service.now(),'created':time.time(),
           'case_indices':[r['idx'] for r in rows],'processed':0,'cad_ready':0,'failed':0,
           'cache_hits':0,'current_index':None,'max_cases':req.max_cases,'retry_failed':req.retry_failed,
           'pid':None,'cfd_run':False,'physics_ai_trained':False,'worker_policy':'one CAD subprocess at a time'}
        c.execute('INSERT INTO jobs VALUES(?,?,?,?,?,?,?)',(job_id,req.study_id,req.request_key,'QUEUED',0,time.time(),store.dump(b)))
        store.event(c,'job_queued',{'case_indices':b['case_indices'],'max_cases':req.max_cases},req.study_id,job_id)
    if spawn:
        try:
            root=Path(__file__).resolve().parents[1]
            env=os.environ.copy();env['TURBOBLADE_WORKSPACE']=str(service.WORKSPACE)
            logs=store.workspace()/'logs';logs.mkdir(exist_ok=True)
            kw={'cwd':str(root),'env':env,'stdin':subprocess.DEVNULL}
            if os.name=='nt':kw['creationflags']=subprocess.CREATE_NEW_PROCESS_GROUP
            else:kw['start_new_session']=True
            with (logs/(job_id+'.log')).open('ab') as log:
                proc=subprocess.Popen([sys.executable,'-m','study.worker',job_id],stdout=log,stderr=log,**kw)
            with store.transaction() as c:
                r=c.execute('SELECT body FROM jobs WHERE id=?',(job_id,)).fetchone()
                b=store.load(r['body']);b['pid']=proc.pid
                c.execute('UPDATE jobs SET body=? WHERE id=?',(store.dump(b),job_id))
        except Exception as exc:
            with store.transaction() as c:
                c.execute('UPDATE jobs SET status=? WHERE id=?',('FAILED',job_id))
                store.event(c,'worker_launch_failed',{'error':str(exc)},req.study_id,job_id)
            raise core.DesignError('Worker launch failed: '+str(exc)) from exc
    return store.get_job(job_id)


def cancel_job(job_id:str)->dict:
    store.checked_id(job_id,32)
    with store.transaction() as c:
        r=c.execute('SELECT * FROM jobs WHERE id=?',(job_id,)).fetchone()
        if not r:raise core.DesignError('Job not found')
        if r['status'] in ACTIVE:
            c.execute("UPDATE jobs SET cancel=1,status='CANCEL_REQUESTED' WHERE id=?",(job_id,))
            store.event(c,'cancel_requested',{},r['study_id'],job_id)
    return store.get_job(job_id)


def recover_stale_jobs(stale_seconds:int=60)->dict:
    if type(stale_seconds) is not int or not 30<=stale_seconds<=86400:raise core.DesignError('stale_seconds must be 30..86400')
    recovered=[]
    with store.transaction() as c:
        rows=c.execute("SELECT * FROM jobs WHERE status IN ('QUEUED','RUNNING','CANCEL_REQUESTED') AND heartbeat<?",(time.time()-stale_seconds,)).fetchall()
        for r in rows:
            c.execute("UPDATE jobs SET status='INTERRUPTED' WHERE id=?",(r['id'],))
            for row in c.execute("SELECT body FROM cases WHERE study_id=? AND status IN ('SCREENING','BUILDING')",(r['study_id'],)).fetchall():
                case=store.load(row['body']);case['status']='INTERRUPTED';case['errors']=['Worker heartbeat expired; explicit recovery. Re-run with a new request key.']
                store.write_case(c,r['study_id'],case)
            store.event(c,'job_recovered',{'stale_seconds':stale_seconds},r['study_id'],r['id']);recovered.append(r['id'])
    return {'recovered_job_ids':recovered,'note':'Stale workers are fenced from commit. Inspect OS processes after a machine/worker crash; recovery does not kill unrelated processes.'}


def capabilities()->dict:
    return {'version':APP_VERSION,'project_schema':PROJECT_SCHEMA_VERSION,
        'methods':['lhs','random','sobol','grid','manual'],'max_planned_cases':1024,
        'max_cases_per_job':1024,'concurrent_cad_workers':1,
        'cancellation':'terminates the current CAD child; checked results already committed remain',
        'geometry_regeneration':True,'native_feature_tree':False,'cfd_adapter':'not_configured',
        'physics_ai_adapter':'not_configured','host_runtime_verified':False,
        'result_import':'user-staged external evidence only; no automatic synthetic CFD',
        'dataset_export':'portable manifest, not vendor-native training format'}
