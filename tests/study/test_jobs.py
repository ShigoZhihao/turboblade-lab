import copy,json,os,sys,time,subprocess
import pytest
from turboblade import blade_core as core
from study import engine,store
from study.worker import run


def wait_job(job_id,timeout=90):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
        j=store.get_job(job_id)
        if j['status'] not in ('QUEUED','RUNNING','CANCEL_REQUESTED'):return j
        time.sleep(.1)
    raise AssertionError('Worker did not finish before test deadline: '+json.dumps(j))


def test_request_idempotency_and_mismatch(project,spec):
    s=engine.create_study(project['project_id'],spec)
    args={'study_id':s['study_id'],'request_key':'same','max_cases':2}
    a=engine.start_job(args,spawn=False);b=engine.start_job(args,spawn=False)
    assert a['job_id']==b['job_id']
    with pytest.raises(core.DesignError,match='different arguments'):engine.start_job({**args,'max_cases':3},spawn=False)
    with pytest.raises(core.DesignError,match='busy'):engine.start_job({**args,'request_key':'other'},spawn=False)


def test_queued_cancellation(project,spec):
    s=engine.create_study(project['project_id'],spec)
    j=engine.start_job({'study_id':s['study_id'],'request_key':'cancel'},spawn=False)
    engine.cancel_job(j['job_id']);run(j['job_id'])
    assert store.get_job(j['job_id'])['status']=='CANCELLED'
    assert store.get_study(s['study_id'])['status_counts']=={'PLANNED':4}


def test_explicit_stale_recovery_fences_worker(project,spec):
    s=engine.create_study(project['project_id'],spec)
    j=engine.start_job({'study_id':s['study_id'],'request_key':'stale'},spawn=False)
    with store.transaction() as c:c.execute('UPDATE jobs SET heartbeat=? WHERE id=?',(time.time()-120,j['job_id']))
    r=engine.recover_stale_jobs()
    assert r['recovered_job_ids']==[j['job_id']]
    run(j['job_id'])
    assert store.get_job(j['job_id'])['status']=='INTERRUPTED'
    assert store.get_study(s['study_id'])['status_counts']=={'PLANNED':4}


def test_live_job_not_recovered(project,spec):
    s=engine.create_study(project['project_id'],spec)
    engine.start_job({'study_id':s['study_id'],'request_key':'live'},spawn=False)
    assert engine.recover_stale_jobs()['recovered_job_ids']==[]


def test_generator_drift_refused(project,spec,monkeypatch):
    s=engine.create_study(project['project_id'],spec)
    monkeypatch.setattr(engine,'environment',lambda:{'changed':True})
    with pytest.raises(core.DesignError,match='changed'):engine.start_job({'study_id':s['study_id'],'request_key':'drift'},spawn=False)

@pytest.mark.cad
def test_actual_step_job_cache_and_bundle(project,workspace):
    from study.datasets import study_bundle
    from zipfile import ZipFile
    import cadquery as cq
    s=engine.create_study(project['project_id'],{'name':'TEST actual STEP','method':'grid','samples':2,
        'operating':{'speed_rpm':1000},'variables':[{'name':'rpm','domain':'operating','low':900,'high':1100,'levels':2,'bindings':[{'path':'/speed_rpm'}]}]})
    j=engine.start_job({'study_id':s['study_id'],'request_key':'real','max_cases':2})
    result=wait_job(j['job_id']);assert result['status']=='COMPLETED',result
    assert result['cad_ready']==2 and result['cache_hits']==1
    cases=store.list_cases(s['study_id'])['items']
    for c in cases:
        assert c['status']=='CAD_READY' and c['artifact']['metrics']['all_shells_closed']
        assert not c['cfd_run'] and not c['physics_ai_trained']
    assert cases[0]['build_id']==cases[1]['build_id'] and cases[0]['case_id']!=cases[1]['case_id']
    path=store.workspace()/'cache'/cases[0]['build_id']/'geometry.step'
    shape=cq.importers.importStep(str(path)).val();assert shape.isValid() and len(shape.Solids())==1
    bundle=study_bundle(s['study_id'])
    with ZipFile(bundle['path']) as z:
        assert 'project.tbproj.json' in z.namelist()
        assert len([x for x in z.namelist() if x.endswith('.step')])==1
        m=json.loads(z.read('bundle_manifest.json'));assert not m['cfd_run_by_this_app']
        import hashlib
        assert all(hashlib.sha256(z.read(n)).hexdigest()==sha for n,sha in m['files_sha256'].items())

@pytest.mark.cad
def test_actual_job_budget_and_resume(project,spec):
    spec['samples']=2
    s=engine.create_study(project['project_id'],spec)
    a=wait_job(engine.start_job({'study_id':s['study_id'],'request_key':'first','max_cases':1})['job_id'])
    assert a['status']=='PARTIAL' and a['cad_ready']==1
    b=wait_job(engine.start_job({'study_id':s['study_id'],'request_key':'resume','max_cases':1})['job_id'])
    assert b['status']=='COMPLETED' and store.get_study(s['study_id'])['status_counts']=={'CAD_READY':2}

@pytest.mark.cad
def test_cancel_actual_cad_child(project,spec):
    s=engine.create_study(project['project_id'],spec)
    j=engine.start_job({'study_id':s['study_id'],'request_key':'cancel-running'})
    until=time.monotonic()+30
    while time.monotonic()<until:
        if store.get_case(s['study_id'],0)['status']=='BUILDING':break
        time.sleep(.03)
    else:raise AssertionError('No running CAD child observed')
    engine.cancel_job(j['job_id'])
    r=wait_job(j['job_id'],15)
    assert r['status']=='CANCELLED'
    assert store.get_case(s['study_id'],0)['status']=='CANCELLED'


def test_timeout_control_with_explicit_sleeper_fixture(project,spec,monkeypatch):
    # Process-control fixture only, not a CAD/CFD performance test.
    import study.worker as worker
    real_popen=subprocess.Popen
    def sleeper(*args,**kw):return real_popen([sys.executable,'-c','import time; time.sleep(30)'],**kw)
    spec['samples']=1;spec['cad']={'timeout_seconds':5}
    s=engine.create_study(project['project_id'],spec)
    j=engine.start_job({'study_id':s['study_id'],'request_key':'timeout'},spawn=False)
    monkeypatch.setattr(worker.subprocess,'Popen',sleeper)
    worker.run(j['job_id'])
    assert store.get_job(j['job_id'])['status']=='COMPLETED_WITH_ERRORS'
    assert 'timeout' in store.get_case(s['study_id'],0)['errors'][0]


def test_failed_cases_need_explicit_retry(project,spec):
    s=engine.create_study(project['project_id'],spec)
    with store.transaction() as c:
        for row in c.execute('SELECT body FROM cases WHERE study_id=?',(s['study_id'],)).fetchall():
            case=store.load(row['body']);case['status']='CAD_FAILED';store.write_case(c,s['study_id'],case)
    with pytest.raises(core.DesignError,match='retry_failed'):engine.start_job({'study_id':s['study_id'],'request_key':'no'},spawn=False)
    j=engine.start_job({'study_id':s['study_id'],'request_key':'yes','retry_failed':True},spawn=False)
    assert len(j['case_indices'])==4
