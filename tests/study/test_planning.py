import copy,json,math
import pytest
from pydantic import ValidationError
from turboblade import blade_core as core
from turboblade.version import APP_VERSION,GEOMETRY_SCHEMA_VERSION
from study import engine,store
from study.models import StudySpec
from study.planning import digest,identities,environment,variable_catalog,get_path


def test_version_schema_decoupled():
    assert APP_VERSION=='0.1.0' and GEOMETRY_SCHEMA_VERSION=='0.3.0'
    assert core.normalize(core.preset())['schema_version']=='0.3.0'

@pytest.mark.parametrize('method',['lhs','random','sobol','grid'])
def test_doe_reproducible(project,spec,method):
    spec['method']=method
    a=engine.preview_study(project['project_id'],spec)
    b=engine.preview_study(project['project_id'],spec)
    assert a==b and all(x['status']=='PLANNED' for x in a['cases'])
    assert all(-40<=c['values']['te_beta']<=-36 for c in a['cases'])


def test_no_unrelated_changes(project,spec):
    a=engine.preview_study(project['project_id'],spec)
    for c in a['cases']:
        d=copy.deepcopy(c['design']);d['beta'][2][4]=project['design']['beta'][2][4]
        assert d==project['design']


def test_seed_changes_points(project,spec):
    a=engine.preview_study(project['project_id'],spec)
    spec['seed']=8;b=engine.preview_study(project['project_id'],spec)
    assert [c['values'] for c in a['cases']]!=[c['values'] for c in b['cases']]


def test_project_export_import(project,spec):
    study=engine.create_study(project['project_id'],spec)
    bundle=engine.export_project(project['project_id'])
    r=engine.import_project(json.loads(json.dumps(bundle)))
    assert r['project']['project_id']==project['project_id']
    assert r['studies'][0]['study_id']==study['study_id']
    assert not r['generator_changed']


def test_project_checksum_rejects_tamper(project):
    b=engine.export_project(project['project_id']);b['project']['design']['beta'][0][0]+=1
    with pytest.raises(core.DesignError,match='checksum'):engine.import_project(b)


def test_idempotent_project_and_study(project,spec):
    p=engine.create_project({'name':project['name'],'design':project['design']})
    assert p['project_id']==project['project_id']
    a=engine.create_study(p['project_id'],spec);b=engine.create_study(p['project_id'],spec)
    assert a==b and store.list_cases(a['study_id'])['total']==4


def test_geometry_build_case_ids(project):
    d=project['design'];env=environment()
    a=identities(d,{'n':1000},{},'blade',env)
    d2=copy.deepcopy(d);d2['name']='Renamed';d2['design_point']['speed_rpm']=1200
    b=identities(d2,{'n':1000},{},'blade',env)
    assert a['geometry_id']==b['geometry_id'] and a['build_id']==b['build_id'] and a['case_id']==b['case_id']
    c=identities(d,{'n':1200},{},'blade',env)
    assert a['build_id']==c['build_id'] and a['case_id']!=c['case_id']
    d2['chord_samples']=81
    e=identities(d2,{'n':1200},{},'blade',env)
    assert e['geometry_id']==a['geometry_id'] and e['build_id']!=a['build_id']
    f=identities(d,{}, {},'row',env)
    assert f['build_id']!=a['build_id']


def test_numeric_hash_canonicalization():
    assert digest({'x':1,'y':-0.0})==digest({'x':1.,'y':0})
    assert digest({'x':True})!=digest({'x':1})


def test_operating_does_not_touch_design(project):
    s={'method':'grid','samples':2,'operating':{'speed_rpm':1000},'variables':[{'name':'rpm','domain':'operating','kind':'int','low':900,'high':1100,'levels':2,'bindings':[{'path':'/speed_rpm'}]}]}
    a=engine.preview_study(project['project_id'],s)
    assert a['summary']['unique_builds']==1
    assert all(c['design']==project['design'] for c in a['cases'])
    assert a['cases'][0]['case_id']!=a['cases'][1]['case_id']


def test_linked_add_and_scale(project):
    s={'samples':2,'variables':[{'name':'delta','low':-1,'high':1,'bindings':[{'path':'/beta/0/4','operation':'add'},{'path':'/beta/2/4','operation':'add','factor':.5}]}]}
    for c in engine.preview_study(project['project_id'],s)['cases']:
        delta=c['values']['delta'];assert c['design']['beta'][0][4]==pytest.approx(project['design']['beta'][0][4]+delta)
        assert c['design']['beta'][2][4]==pytest.approx(project['design']['beta'][2][4]+.5*delta)
    s['variables']=[{'name':'thickness_scale','low':.8,'high':1.1,'bindings':[{'path':'/thickness/0/2','operation':'scale'}]}]
    for c in engine.preview_study(project['project_id'],s)['cases']:
        assert c['design']['thickness'][0][2]==pytest.approx(project['design']['thickness'][0][2]*c['values']['thickness_scale'])


def test_constraint_rejections_retained(project,spec):
    spec.update(method='grid',constraints=[{'name':'TE limit','coefficients':{'te_beta':1},'relation':'le','rhs':-38}])
    a=engine.preview_study(project['project_id'],spec)
    assert a['summary']['REJECTED']==1 and a['summary']['points']==3
    assert a['cases'][-1]['errors']==['Constraint rejected: TE limit']


def test_duplicate_cases_retained(project,spec):
    spec.update(method='manual',samples=3,manual_points=[{'te_beta':-38},{'te_beta':-38.},{'te_beta':-37}])
    a=engine.preview_study(project['project_id'],spec)
    assert a['summary']['DUPLICATE']==1 and a['cases'][1]['duplicate_of']==0


def test_out_of_range_geometry_is_rejected_not_clipped(project,spec):
    spec['variables'][0].update(low=-90,high=-86)
    a=engine.preview_study(project['project_id'],spec)
    assert a['summary']['REJECTED']==4
    assert all(c['design']['beta'][2][4]<-82 for c in a['cases'])

@pytest.mark.parametrize('path',['/design_point/speed_rpm','/name','/units','/beta/-1/4','/beta/999/4','/beta/01/0','/beta/0','/nothing'])
def test_invalid_binding_targets(project,spec,path):
    spec['variables'][0]['bindings'][0]['path']=path
    with pytest.raises((core.DesignError,ValidationError)):engine.preview_study(project['project_id'],spec)


def test_overlapping_bindings_rejected(spec):
    spec['variables'][0]['bindings'].append({'path':'/beta/2/4'})
    with pytest.raises(ValidationError):StudySpec.model_validate(spec)

@pytest.mark.parametrize('change',[{'samples':0},{'samples':1025},{'method':'sobol','samples':3},{'seed':-1},{'unknown':1}])
def test_invalid_spec(spec,change):
    spec.update(change)
    with pytest.raises(ValidationError):StudySpec.model_validate(spec)


def test_grid_cardinality_budget(project,spec):
    spec['method']='grid'
    spec['variables'][0]['levels']=64
    other=copy.deepcopy(spec['variables'][0]);other['name']='beta_hub';other['bindings']=[{'path':'/beta/0/4'}]
    spec['variables'].append(other)
    with pytest.raises(core.DesignError,match='limit'):engine.preview_study(project['project_id'],spec)


def test_nonfinite_rejected(spec):
    spec['variables'][0]['low']=float('nan')
    with pytest.raises(ValidationError):StudySpec.model_validate(spec)


def test_pagination_and_events(project,spec):
    s=engine.create_study(project['project_id'],spec)
    a=store.list_cases(s['study_id'],0,2);b=store.list_cases(s['study_id'],a['next_offset'],2)
    assert a['total']==4 and b['next_offset'] is None
    assert 'design' not in a['items'][0]
    assert store.get_case(s['study_id'],0)['design']
    assert store.list_events(s['study_id'])['items'][0]['event']=='study_created'


def test_catalog_has_manufacturing(project):
    paths={x['path'] for x in variable_catalog(project['design'])}
    assert '/manufacturing/fillets/hub_mm' in paths
    assert not any(p.startswith('/design_point') for p in paths)


def test_json_pointer_escape():
    assert get_path({'a/b':{'~':3}},'/a~1b/~0')==3


def test_inactive_angle_variable_rejected(project,spec):
    spec['variables'][0]['bindings'][0]['path']='/theta/2/4'
    with pytest.raises(core.DesignError,match='Inactive angle'):
        engine.preview_study(project['project_id'],spec)


def test_project_export_refuses_truncation(project):
    import time
    from study import store
    with store.transaction() as c:
        for i in range(201):
            c.execute('INSERT INTO studies VALUES(?,?,?,?)',(format(i,'064x'),project['project_id'],'{}',time.time()))
    with pytest.raises(core.DesignError,match='truncated'):
        engine.export_project(project['project_id'])
