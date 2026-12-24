"""CLI for the same deterministic services used by HTTP and MCP.

Examples: python -m study.cli capabilities
          python -m study.cli demo
          python -m study.cli start --study ID --request-key batch1 --max-cases 4
"""
from __future__ import annotations
import argparse,json,sys
from pathlib import Path
from . import engine,store,datasets
from .models import StudySpec,ProjectInput,RecordResult


def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))

def demo():
    from turboblade import blade_core as core
    d=core.preset('axial_turbine');d['design_point']['enabled']=False
    p=engine.create_project({'name':'EXAMPLE ONLY - study tutorial','design':d,
                            'description':'Software demonstration; not an engineered turbine or approved operating point.'})
    root=Path(__file__).resolve().parents[1]
    s=engine.create_study(p['project_id'],read(root/'examples/study/tutorial.study.json'))
    return {'project_id':p['project_id'],'study_id':s['study_id'],'summary':s['summary'],
            'note':'No CAD or CFD run. Start CAD explicitly with the next command.',
            'next_command':f"python -m study.cli start --study {s['study_id']} --request-key tutorial1 --max-cases 4"}


def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='action',required=True)
    sub.add_parser('capabilities');sub.add_parser('demo');sub.add_parser('projects')
    x=sub.add_parser('project-create');x.add_argument('--name',required=True);x.add_argument('--design',required=True)
    for name in ('project-export','variables'):
        x=sub.add_parser(name);x.add_argument('--project',required=True)
    x=sub.add_parser('project-import');x.add_argument('--file',required=True)
    for name in ('preview','create'):
        x=sub.add_parser(name);x.add_argument('--project',required=True);x.add_argument('--spec',required=True)
    sub.add_parser('studies')
    for name in ('get','cases','bundle','events','results','dataset'):
        x=sub.add_parser(name);x.add_argument('--study',required=True)
        if name=='cases':x.add_argument('--offset',type=int,default=0);x.add_argument('--limit',type=int,default=100)
    x=sub.add_parser('start');x.add_argument('--study',required=True);x.add_argument('--request-key',required=True);x.add_argument('--max-cases',type=int,default=32);x.add_argument('--retry-failed',action='store_true')
    for name in ('status','cancel'):
        x=sub.add_parser(name);x.add_argument('--job',required=True)
    x=sub.add_parser('jobs');x.add_argument('--study')
    x=sub.add_parser('recover');x.add_argument('--stale-seconds',type=int,default=60)
    x=sub.add_parser('result-register');x.add_argument('--study',required=True);x.add_argument('--file',required=True)
    sub.add_parser('schemas')
    a=p.parse_args(argv)
    try:
        if a.action=='capabilities':out=engine.capabilities()
        elif a.action=='demo':out=demo()
        elif a.action=='projects':out={'items':store.list_projects()}
        elif a.action=='project-create':out=engine.create_project({'name':a.name,'design':read(a.design)})
        elif a.action=='project-export':out=engine.export_project(a.project)
        elif a.action=='project-import':out=engine.import_project(read(a.file))
        elif a.action=='variables':
            from .planning import variable_catalog
            out={'items':variable_catalog(store.get_project(a.project)['design'])}
        elif a.action=='preview':out=engine.preview_study(a.project,read(a.spec))
        elif a.action=='create':out=engine.create_study(a.project,read(a.spec))
        elif a.action=='studies':out={'items':store.list_studies()}
        elif a.action=='get':out=store.get_study(a.study)
        elif a.action=='cases':out=store.list_cases(a.study,a.offset,a.limit)
        elif a.action=='bundle':out=datasets.study_bundle(a.study)
        elif a.action=='events':out=store.list_events(a.study)
        elif a.action=='results':out={'items':datasets.latest_results(a.study)}
        elif a.action=='dataset':out=datasets.dataset_export(a.study)
        elif a.action=='start':out=engine.start_job({'study_id':a.study,'request_key':a.request_key,'max_cases':a.max_cases,'retry_failed':a.retry_failed})
        elif a.action=='status':out=store.get_job(a.job)
        elif a.action=='cancel':out=engine.cancel_job(a.job)
        elif a.action=='jobs':out={'items':store.list_jobs(a.study)}
        elif a.action=='recover':out=engine.recover_stale_jobs(a.stale_seconds)
        elif a.action=='result-register':out=datasets.record_result(a.study,read(a.file))
        else:out={'project':ProjectInput.model_json_schema(),'study':StudySpec.model_json_schema(),'result':RecordResult.model_json_schema()}
        print(json.dumps(out,indent=2,ensure_ascii=True,allow_nan=False));return 0
    except Exception as exc:
        print(json.dumps({'success':False,'error':str(exc),'error_type':type(exc).__name__}),file=sys.stderr);return 2

if __name__=='__main__':raise SystemExit(main())
