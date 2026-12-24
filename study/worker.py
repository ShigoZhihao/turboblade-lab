"""Single local CAD worker, transaction-fenced commits and per-case subprocesses.

Cancellation kills only the child this worker started. A recovered/obsolete job
cannot publish its output. Completed cases survive interruption/restart.
"""
from __future__ import annotations
import json
import os
import shutil
import subprocess
import sys
import time
import traceback
import uuid
from pathlib import Path
from turboblade import blade_core as core
from turboblade import service
from . import store
from .planning import environment, sha_file

TERMINAL={'COMPLETED','COMPLETED_WITH_ERRORS','PARTIAL','CANCELLED','FAILED','INTERRUPTED'}


def heartbeat(job_id):
    with store.transaction() as c:
        r=c.execute('SELECT status,cancel FROM jobs WHERE id=?',(job_id,)).fetchone()
        if not r or r['status'] in TERMINAL:return 'FENCED'
        c.execute('UPDATE jobs SET heartbeat=? WHERE id=?',(time.time(),job_id))
        return 'CANCEL' if r['cancel'] else 'CONTINUE'


def update_case(job_id,case):
    with store.transaction() as c:
        r=c.execute('SELECT status,study_id FROM jobs WHERE id=?',(job_id,)).fetchone()
        if r['status'] in TERMINAL:return False
        store.write_case(c,r['study_id'],case)
        store.event(c,'case_'+case['status'].lower(),{'index':case['index'],'case_id':case['case_id'],
                    'errors':case['errors']},r['study_id'],job_id)
    return True


def finish(job_id,status,error=None):
    with store.transaction() as c:
        r=c.execute('SELECT * FROM jobs WHERE id=?',(job_id,)).fetchone()
        if not r or r['status'] in TERMINAL:return
        b=store.load(r['body']);b['finished_utc']=service.now();b['error']=error
        b['remaining_planned']=c.execute("SELECT COUNT(*) FROM cases WHERE study_id=? AND status='PLANNED'",(r['study_id'],)).fetchone()[0]
        c.execute('UPDATE jobs SET status=?,heartbeat=?,body=? WHERE id=?',(status,time.time(),store.dump(b),job_id))
        store.event(c,'job_'+status.lower(),{'error':error},r['study_id'],job_id)


def artifact_url(build_id,filename):return '/api/study/cache/'+build_id+'/'+filename


def cached(build_id):
    with store.read_connection() as c:r=c.execute('SELECT body FROM cache WHERE id=?',(build_id,)).fetchone()
    if not r:return None
    b=store.load(r['body']);folder=store.workspace()/'cache'/build_id
    valid=all((folder/name).is_file() and sha_file(folder/name)==sha for name,sha in b['file_hashes'].items())
    if valid:return b
    with store.transaction() as c:
        c.execute('DELETE FROM cache WHERE id=?',(build_id,))
        store.event(c,'cache_integrity_failed',{'build_id':build_id})
    if folder.exists():
        quarantine=store.workspace()/'quarantine';quarantine.mkdir(exist_ok=True)
        folder.rename(quarantine/(build_id+'-'+uuid.uuid4().hex))
    return None


def run(job_id:str):
    job=store.get_job(job_id);header=store.get_study(job['study_id'])
    with store.transaction() as c:
        r=c.execute('SELECT status FROM jobs WHERE id=?',(job_id,)).fetchone()
        if r['status']!='QUEUED':
            if r['status']=='CANCEL_REQUESTED':finish_after=True
            else:return
        else:finish_after=False
        if not finish_after:
            c.execute("UPDATE jobs SET status='RUNNING',heartbeat=? WHERE id=?",(time.time(),job_id))
            store.event(c,'job_running',{'pid':os.getpid()},job['study_id'],job_id)
    if finish_after:finish(job_id,'CANCELLED');return
    if header['generator']!=environment():finish(job_id,'FAILED','Generator/runtime changed');return
    for index in job['case_indices']:
        state=heartbeat(job_id)
        if state!='CONTINUE':
            if state=='CANCEL':finish(job_id,'CANCELLED')
            return
        case=store.get_case(job['study_id'],index)
        case.update(status='SCREENING',errors=[],artifact=None)
        if not update_case(job_id,case):return
        try:
            case['screen']=core.validate(case['design'])
        except Exception as exc:
            case.update(status='SCREEN_FAILED',errors=[str(exc)])
            update_case(job_id,case);count_case(job_id,case,False);continue
        hit=cached(case['build_id'])
        if hit:
            case.update(status='CAD_READY',artifact=hit,cache_hit=True)
            if not update_case(job_id,case):return
            count_case(job_id,case,True);continue
        case['status']='BUILDING'
        if not update_case(job_id,case):return
        attempt=store.workspace()/'attempts'/job_id/(str(index)+'-'+uuid.uuid4().hex)
        attempt.mkdir(parents=True)
        service.write_json(attempt/'request.json',{'design':case['design'],'kind':header['spec']['cad']['kind'],'build_id':case['build_id']})
        root=Path(__file__).resolve().parents[1]
        deadline=time.monotonic()+header['spec']['cad']['timeout_seconds']
        cause=None
        with (attempt/'cad.log').open('wb') as log:
            proc=subprocess.Popen([sys.executable,'-m','study.cad_child',str(attempt)],cwd=root,
                                  stdin=subprocess.DEVNULL,stdout=log,stderr=log)
            try:
                while proc.poll() is None:
                    state=heartbeat(job_id)
                    if state!='CONTINUE':cause=state;break
                    if time.monotonic()>deadline:cause='TIMEOUT';break
                    time.sleep(.2)
                if cause:
                    proc.terminate()
                    try:proc.wait(timeout=3)
                    except subprocess.TimeoutExpired:proc.kill();proc.wait(timeout=3)
                if cause=='FENCED':return
                if cause=='CANCEL':
                    case.update(status='CANCELLED',errors=['Explicit cancellation; CAD child terminated'])
                    update_case(job_id,case);finish(job_id,'CANCELLED');return
                if cause=='TIMEOUT':raise core.DesignError('CAD timeout; configured radius/features were NOT changed')
                result=json.loads((attempt/'outcome.json').read_text())
                if not result.get('ok'):raise core.DesignError(result.get('error','CAD failed'))
                if proc.returncode!=0:raise core.DesignError('CAD child exited with status '+str(proc.returncode))
                # The same cancel/fence rule applies after the child has exited.
                state=heartbeat(job_id)
                if state=='FENCED':return
                if state=='CANCEL':
                    case.update(status='CANCELLED',errors=['Cancelled before result commit'])
                    update_case(job_id,case);finish(job_id,'CANCELLED');return
                files=['geometry.step','preview.json']
                hashes={n:sha_file(attempt/n) for n in files}
                artifact={'build_id':case['build_id'],'geometry_id':case['geometry_id'],
                    'kind':header['spec']['cad']['kind'],'metrics':result['metrics'],'file_hashes':hashes,
                    'step_url':artifact_url(case['build_id'],'geometry.step'),
                    'preview_url':artifact_url(case['build_id'],'preview.json'),
                    'generator':header['generator'],'validated_utc':service.now(),
                    'cfd_run':False,'source':'local_CAD_kernel'}
                final=store.workspace()/'cache'/case['build_id']
                final.parent.mkdir(exist_ok=True)
                # Hold the job fence while publishing files+DB. File publication is
                # atomic at folder level; a crash before DB commit leaves an orphan
                # that is never trusted without the database record.
                with store.transaction() as c:
                    r=c.execute('SELECT status,cancel FROM jobs WHERE id=?',(job_id,)).fetchone()
                    if r['status'] in TERMINAL or r['cancel']:continue_commit=False
                    else:
                        if final.exists():
                            quarantine=store.workspace()/'quarantine';quarantine.mkdir(exist_ok=True)
                            final.rename(quarantine/(case['build_id']+'-'+uuid.uuid4().hex))
                        published=attempt/'published';published.mkdir()
                        for n in files:shutil.copy2(attempt/n,published/n)
                        service.write_json(published/'manifest.json',artifact)
                        published.rename(final)
                        c.execute('INSERT OR REPLACE INTO cache VALUES(?,?,?)',(case['build_id'],store.dump(artifact),time.time()))
                        case.update(status='CAD_READY',artifact=artifact,cache_hit=False)
                        store.write_case(c,job['study_id'],case)
                        store.event(c,'case_cad_ready',{'index':index,'build_id':case['build_id']},job['study_id'],job_id)
                        continue_commit=True
                if not continue_commit:
                    if heartbeat(job_id)=='CANCEL':
                        case.update(status='CANCELLED',errors=['Cancelled at commit fence']);update_case(job_id,case);finish(job_id,'CANCELLED')
                    return
                count_case(job_id,case,False)
            except Exception as exc:
                if proc.poll() is None:
                    proc.kill();proc.wait(timeout=3)
                case.update(status='CAD_FAILED',errors=[str(exc)],attempt_relative=str(attempt.relative_to(store.workspace())))
                update_case(job_id,case);count_case(job_id,case,False)
    current=store.get_job(job_id)
    state=heartbeat(job_id)
    if state=='CANCEL':finish(job_id,'CANCELLED');return
    if state=='FENCED':return
    with store.read_connection() as c:
        remain=c.execute("SELECT COUNT(*) FROM cases WHERE study_id=? AND status='PLANNED'",(job['study_id'],)).fetchone()[0]
    finish(job_id,'PARTIAL' if remain else 'COMPLETED_WITH_ERRORS' if current['failed'] else 'COMPLETED')


def count_case(job_id,case,hit):
    with store.transaction() as c:
        r=c.execute('SELECT * FROM jobs WHERE id=?',(job_id,)).fetchone()
        if r['status'] in TERMINAL:return
        b=store.load(r['body']);b['processed']+=1;b['current_index']=case['index']
        b['cad_ready']+=int(case['status']=='CAD_READY');b['failed']+=int(case['status'] in ('CAD_FAILED','SCREEN_FAILED'))
        b['cache_hits']+=int(hit)
        c.execute('UPDATE jobs SET body=? WHERE id=?',(store.dump(b),job_id))

if __name__=='__main__':
    job_id=sys.argv[1]
    try:run(job_id)
    except Exception as exc:
        traceback.print_exc();finish(job_id,'FAILED',str(exc))
        # Leave in-flight cases explicitly resumable rather than BUILDING forever.
        with store.transaction() as c:
            j=store.get_job(job_id)
            for row in c.execute("SELECT body FROM cases WHERE study_id=? AND status IN ('SCREENING','BUILDING')",(j['study_id'],)).fetchall():
                case=store.load(row['body']);case.update(status='INTERRUPTED',errors=[str(exc)]);store.write_case(c,j['study_id'],case)
        raise
