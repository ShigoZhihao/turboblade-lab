"""HTTP boundary, calling the same actions exposed by MCP and CLI."""
from __future__ import annotations
from typing import Any
from pathlib import Path
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import Field
from .models import StrictModel,ProjectInput,StudySpec,StartJob,RecordResult,DatasetRequest
from . import engine,store,datasets
from .planning import variable_catalog,sha_file
from turboblade import blade_core as core

router=APIRouter(prefix='/api/study',tags=['Study'])
class PlanBody(StrictModel):
    project_id:str
    spec:StudySpec
class ProjectBundle(StrictModel):
    bundle:dict[str,Any]
class ResultBody(StrictModel):
    result:RecordResult
class RecoverBody(StrictModel):
    stale_seconds:int=Field(default=60,ge=30,le=86400)

@router.get('/capabilities')
def capabilities():return engine.capabilities()
@router.get('/projects')
def projects():return {'items':store.list_projects()}
@router.post('/projects')
def project_create(body:ProjectInput):return engine.create_project(body.model_dump())
@router.get('/projects/{project_id}')
def project_get(project_id:str):return store.get_project(project_id)
@router.get('/projects/{project_id}/variables')
def variables(project_id:str):return {'items':variable_catalog(store.get_project(project_id)['design'])}
@router.get('/projects/{project_id}/export')
def project_export(project_id:str):return engine.export_project(project_id)
@router.post('/projects/import')
def project_import(body:ProjectBundle):return engine.import_project(body.bundle)
@router.post('/preview')
def preview(body:PlanBody):return engine.preview_study(body.project_id,body.spec.model_dump())
@router.post('/studies')
def study_create(body:PlanBody):return engine.create_study(body.project_id,body.spec.model_dump())
@router.get('/studies')
def studies(project_id:str|None=None):return {'items':store.list_studies(project_id)}
@router.get('/studies/{study_id}')
def study_get(study_id:str):return store.get_study(study_id)
@router.get('/studies/{study_id}/cases')
def cases(study_id:str,offset:int=0,limit:int=100):return store.list_cases(study_id,offset,limit)
@router.get('/studies/{study_id}/cases/{index}')
def case(study_id:str,index:int):return store.get_case(study_id,index)
@router.get('/studies/{study_id}/events')
def events(study_id:str,after:int=0,limit:int=100):return store.list_events(study_id,after,limit)
@router.post('/jobs')
def start(body:StartJob):return engine.start_job(body.model_dump())
@router.get('/jobs')
def jobs(study_id:str|None=None):return {'items':store.list_jobs(study_id)}
@router.get('/jobs/{job_id}')
def job(job_id:str):return store.get_job(job_id)
@router.post('/jobs/{job_id}/cancel')
def cancel(job_id:str):return engine.cancel_job(job_id)
@router.post('/recover')
def recover(body:RecoverBody):return engine.recover_stale_jobs(body.stale_seconds)
@router.get('/cache/{build_id}/{filename}')
def cache(build_id:str,filename:str):
    store.checked_id(build_id)
    if filename not in ('geometry.step','preview.json','manifest.json'):raise core.DesignError('Unsupported artifact')
    with store.read_connection() as c:r=c.execute('SELECT body FROM cache WHERE id=?',(build_id,)).fetchone()
    if not r:raise core.DesignError('CAD build not found')
    meta=store.load(r['body']);path=store.workspace()/'cache'/build_id/filename
    if not path.is_file():raise core.DesignError('Artifact missing')
    if filename in meta['file_hashes'] and sha_file(path)!=meta['file_hashes'][filename]:
        raise core.DesignError('CAD artifact checksum mismatch')
    return FileResponse(path,filename=filename if filename.endswith('.step') else None)
@router.post('/studies/{study_id}/bundle')
def bundle(study_id:str):return datasets.study_bundle(study_id)
@router.get('/bundles/{bundle_id}')
def bundle_download(bundle_id:str):
    store.checked_id(bundle_id,32);p=store.workspace()/'bundles'/(bundle_id+'.zip')
    if not p.is_file():raise core.DesignError('Bundle not found')
    return FileResponse(p,filename='TurboBlade_Study_'+bundle_id[:8]+'.zip')
@router.post('/studies/{study_id}/results')
def result(study_id:str,body:ResultBody):return datasets.record_result(study_id,body.result.model_dump())
@router.get('/studies/{study_id}/results')
def results(study_id:str):return {'items':datasets.latest_results(study_id)}
@router.post('/studies/{study_id}/dataset')
def dataset(study_id:str,body:DatasetRequest):return datasets.dataset_export(study_id,body.model_dump())
@router.get('/datasets/{dataset_id}')
def dataset_download(dataset_id:str):
    store.checked_id(dataset_id);p=store.workspace()/'datasets'/dataset_id/'dataset.json'
    if not p.is_file():raise core.DesignError('Dataset not found')
    return FileResponse(p,filename='dataset_'+dataset_id[:8]+'.json')
@router.get('/schemas')
def schemas():return {'project':ProjectInput.model_json_schema(),'study':StudySpec.model_json_schema(),
                       'job':StartJob.model_json_schema(),'result':RecordResult.model_json_schema(),'dataset':DatasetRequest.model_json_schema()}
