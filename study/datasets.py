"""Evidence-only result registration and portable, vendor-neutral dataset manifests.

No solver is run and no CFD result is invented. Surrogate model import/conversion and
training remain unconfigured. Test fixtures can be stored but never admitted to
production dataset manifests.
"""
from __future__ import annotations
import json
import shutil
import time
import uuid
import zipfile
from pathlib import Path
from turboblade import blade_core as core
from turboblade import service
from . import store
from .models import RecordResult, DatasetRequest
from .planning import digest,sha_file

REQUIRED_CHECKS={'converged','mass_balance','metric_stability','mesh_accepted'}


def incoming_file(relative:str)->Path:
    if not isinstance(relative,str) or not relative or '\\' in relative:
        raise core.DesignError('Use a POSIX relative path under workspace/incoming')
    rel=Path(relative)
    if rel.is_absolute() or '..' in rel.parts or ':' in relative:
        raise core.DesignError('Path outside incoming directory')
    root=(service.WORKSPACE/'incoming').resolve();p=(root/rel).resolve()
    if not p.is_relative_to(root) or not p.is_file():raise core.DesignError('Staged evidence file missing or outside incoming')
    if p.stat().st_size>1024**3:raise core.DesignError('Single evidence file exceeds 1 GiB')
    return p


def record_result(study_id:str,data:dict)->dict:
    req=RecordResult.model_validate(data)
    case=store.get_case(study_id,req.case_index)
    if case['status']!='CAD_READY':raise core.DesignError('Result requires a CAD_READY case')
    if not REQUIRED_CHECKS<=set(req.checks):raise core.DesignError('Required quality checks: '+', '.join(sorted(REQUIRED_CHECKS)))
    if req.source=='external_cfd' and req.status=='PASS' and (not req.files or not req.metrics):
        raise core.DesignError('External PASS requires staged result evidence and measured metrics')
    if len(set(req.files))!=len(req.files):raise core.DesignError('Duplicate evidence files')
    paths=[incoming_file(n) for n in req.files]
    doc={**req.model_dump(mode='json'),'study_id':study_id,'case_id':case['case_id'],
        'geometry_id':case['geometry_id'],'build_id':case['build_id'],
        'evidence':[{'source_name':n,'sha256':sha_file(p),'bytes':p.stat().st_size} for n,p in zip(req.files,paths)],
        'verification_level':'external_report_and_file_hashes_only','solver_executed_by_this_app':False}
    rid=digest(doc);doc['result_id']=rid
    folder=store.workspace()/'results'/rid
    if not folder.exists():
        temp=store.workspace()/'results'/('tmp-'+uuid.uuid4().hex);temp.mkdir(parents=True)
        for i,p in enumerate(paths):shutil.copy2(p,temp/(str(i)+'.evidence'))
        # Recheck copied bytes, not just a mutable incoming file name.
        for i,e in enumerate(doc['evidence']):
            if sha_file(temp/(str(i)+'.evidence'))!=e['sha256']:
                shutil.rmtree(temp);raise core.DesignError('Evidence changed during import')
        service.write_json(temp/'record.json',doc)
        try:temp.rename(folder)
        except FileExistsError:shutil.rmtree(temp)
    with store.transaction() as c:
        inserted=c.execute('INSERT OR IGNORE INTO results VALUES(?,?,?,?,?)',
            (rid,study_id,req.case_index,store.dump(doc),time.time())).rowcount
        if inserted:store.event(c,'result_registered',{'result_id':rid,'source':req.source,'status':req.status,'index':req.case_index},study_id)
    return doc


def latest_results(study_id)->list[dict]:
    store.get_study(study_id)
    with store.read_connection() as c:
        rows=c.execute('SELECT idx,body FROM results WHERE study_id=? ORDER BY created DESC,rowid DESC',(study_id,)).fetchall()
    seen=set();out=[]
    for r in rows:
        if r['idx'] not in seen:out.append(store.load(r['body']));seen.add(r['idx'])
    return out


def dataset_manifest(study_id:str,options:dict|None=None)->dict:
    opts=DatasetRequest.model_validate(options or {})
    header=store.get_study(study_id)
    accepted=[];excluded=[]
    for r in latest_results(study_id):
        if r['source']!='external_cfd' or r['status']!='PASS':
            excluded.append({'result_id':r['result_id'],'reason':'fixture_or_failed'});continue
        case=store.get_case(study_id,r['case_index'])
        if case['status']!='CAD_READY':excluded.append({'result_id':r['result_id'],'reason':'CAD_not_ready'});continue
        for i,e in enumerate(r['evidence']):
            p=store.workspace()/'results'/r['result_id']/(str(i)+'.evidence')
            if not p.is_file() or sha_file(p)!=e['sha256']:raise core.DesignError('Stored evidence integrity failure: '+r['result_id'])
        accepted.append({'case_index':r['case_index'],'case_id':case['case_id'],'geometry_id':case['geometry_id'],
            'build_id':case['build_id'],'operating':case['operating'],'simulation':case['simulation'],
            'values':case['values'],'result':r})
    if not accepted:raise core.DesignError('No eligible external CFD results. CAD files or fixtures are not training labels.')
    metric_units=accepted[0]['result']['units']
    op_keys=set(accepted[0]['operating'])
    for x in accepted:
        if x['result']['units']!=metric_units:raise core.DesignError('Metric names/units must match across accepted cases')
        if set(x['operating'])!=op_keys:raise core.DesignError('Operating input keys must match')
    groups=sorted({x['geometry_id'] for x in accepted},key=lambda g:digest({'seed':opts.seed,'geometry_id':g}))
    minimum=3 if opts.validation_fraction>0 else 2
    if len(groups)<minimum:raise core.DesignError(f'At least {minimum} independent geometry groups required for a nonempty holdout split')
    nt=max(1,min(len(groups)-(minimum-1),int(len(groups)*opts.train_fraction)))
    nv=max(1,min(len(groups)-nt-1,int(len(groups)*opts.validation_fraction))) if opts.validation_fraction>0 else 0
    assignment={g:'train' if i<nt else 'validation' if i<nt+nv else 'test' for i,g in enumerate(groups)}
    for row in accepted:row['split']=assignment[row['geometry_id']]
    doc={'format':'turboblade-dataset-manifest','schema_version':'1.0.0','study_id':study_id,
        'generator':header['generator'],'split_policy':'geometry_grouped_holdout',
        'split_options':opts.model_dump(),'geometry_group_counts':{s:sum(v==s for v in assignment.values()) for s in ('train','validation','test')},
        'requested_fractions':opts.model_dump(),'actual_case_counts':{s:sum(x['split']==s for x in accepted) for s in ('train','validation','test')},
        'cases':accepted,'excluded':excluded,'physics_ai_adapter_validated':False,'physics_ai_trained':False,
        'notice':'Vendor-neutral evidence manifest. Does not decode or convert CFD fields, validate mesh element support, or constitute a surrogate model training file. External PASS checks are supplied by the importer, not independently solved here.'}
    return {**doc,'dataset_id':digest(doc)}


def dataset_export(study_id:str,options:dict|None=None)->dict:
    doc=dataset_manifest(study_id,options)
    folder=store.workspace()/'datasets'/doc['dataset_id'];folder.mkdir(parents=True,exist_ok=True)
    service.write_json(folder/'dataset.json',doc)
    with store.transaction() as c:store.event(c,'dataset_manifest_exported',{'dataset_id':doc['dataset_id'],'case_count':len(doc['cases'])},study_id)
    return {'dataset_id':doc['dataset_id'],'manifest':doc,'download_url':'/api/study/datasets/'+doc['dataset_id'],
            'path':str(folder/'dataset.json')}


def study_bundle(study_id:str)->dict:
    """Portable project/spec/case/CAD evidence. No arbitrary filesystem export."""
    from .engine import export_project
    header=store.get_study(study_id)
    cases=[];offset=0
    while True:
        batch=store.list_cases(study_id,offset,200,True);cases+=batch['items']
        if batch['next_offset'] is None:break
        offset=batch['next_offset']
    bundle_id=uuid.uuid4().hex;folder=store.workspace()/'bundles';folder.mkdir(exist_ok=True)
    target=folder/(bundle_id+'.zip');temp=target.with_suffix('.tmp')
    records=latest_results(study_id)
    hashes={};size=0
    with zipfile.ZipFile(temp,'w',zipfile.ZIP_DEFLATED) as z:
        def add_json(name,data):
            raw=(json.dumps(data,indent=2,ensure_ascii=True,allow_nan=False)+'\n').encode()
            import hashlib
            hashes[name]=hashlib.sha256(raw).hexdigest();z.writestr(name,raw)
        def add_file(name,path):
            nonlocal size
            size+=path.stat().st_size
            if size>2*1024**3:raise core.DesignError('Bundle exceeds 2 GiB; split the study')
            hashes[name]=sha_file(path);z.write(path,name)
        add_json('project.tbproj.json',export_project(header['project_id']))
        add_json('study.json',header)
        add_json('cases.json',cases)
        for case in cases:
            prefix='cases/'+f"{case['index']:04d}"+'/'
            add_json(prefix+'design.json',case['design'])
            add_json(prefix+'operating.json',case['operating'])
            add_json(prefix+'simulation.json',case['simulation'])
        done=set()
        for case in cases:
            bid=case['build_id']
            if case['status']!='CAD_READY' or bid in done:continue
            done.add(bid);cache=store.workspace()/'cache'/bid
            artifact=case['artifact']
            for filename,sha in artifact['file_hashes'].items():
                p=cache/filename
                if not p.is_file() or sha_file(p)!=sha:raise core.DesignError('CAD cache integrity failure')
                add_file('cad/'+bid+'/'+filename,p)
            add_json('cad/'+bid+'/manifest.json',artifact)
        for r in records:
            add_json('results/'+r['result_id']+'/record.json',r)
            for i,e in enumerate(r['evidence']):
                p=store.workspace()/'results'/r['result_id']/(str(i)+'.evidence')
                if sha_file(p)!=e['sha256']:raise core.DesignError('Result evidence integrity failure')
                add_file('results/'+r['result_id']+'/'+str(i)+'.evidence',p)
        add_json('bundle_manifest.json',{'bundle_id':bundle_id,'study_id':study_id,
                 'files_sha256':hashes.copy(),'cfd_run_by_this_app':False,'physics_ai_trained':False,
                 'note':'Definitions + generated artifacts. Application source is distributed separately. Import project.tbproj.json to re-plan; this release does not restore case history/cache from ZIP.'})
    temp.replace(target)
    return {'bundle_id':bundle_id,'path':str(target),'sha256':sha_file(target),'bytes':target.stat().st_size,
            'download_url':'/api/study/bundles/'+bundle_id}
