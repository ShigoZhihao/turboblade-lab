"""All scalar labels/files in this module are synthetic protocol test fixtures.
Nothing here is a CFD result, and no generated test dataset is shipped as data.
"""
import copy,json
from pathlib import Path
import pytest
from pydantic import ValidationError
from turboblade import blade_core as core
from study import engine,store,datasets
from study.models import RecordResult


def prepare_cases(project,spec):
    spec.update(method='grid')
    s=engine.create_study(project['project_id'],spec)
    # A database fixture for import contract testing, not a claimed CAD test.
    with store.transaction() as c:
        for row in c.execute('SELECT body FROM cases WHERE study_id=?',(s['study_id'],)).fetchall():
            case=store.load(row['body']);case['status']='CAD_READY';store.write_case(c,s['study_id'],case)
    return s


def record(index,source='fixture'):
    return {'case_index':index,'source':source,'status':'PASS','solver':'SYNTHETIC_TEST_ONLY',
        'solver_version':'fixture','template_digest':'1'*64,'metrics':{'test_metric':1.},'units':{'test_metric':'1'},
        'checks':{'converged':True,'mass_balance':True,'metric_stability':True,'mesh_accepted':True},
        'files':['fixture.txt'],'notes':'SYNTHETIC UNIT TEST. NOT CFD. Never use as training data.'}


def stage(workspace):
    (workspace/'incoming').mkdir(parents=True)
    (workspace/'incoming/fixture.txt').write_text('SYNTHETIC CONTRACT TEST, NOT CFD')


def test_empty_dataset_rejected(project,spec):
    s=engine.create_study(project['project_id'],spec)
    with pytest.raises(core.DesignError,match='No eligible'):datasets.dataset_manifest(s['study_id'])


def test_cad_planned_is_not_result_ready(project,spec,workspace):
    s=engine.create_study(project['project_id'],spec);stage(workspace)
    with pytest.raises(core.DesignError,match='CAD_READY'):datasets.record_result(s['study_id'],record(0))


def test_fixtures_never_train(project,spec,workspace):
    s=prepare_cases(project,spec);stage(workspace)
    datasets.record_result(s['study_id'],record(0))
    with pytest.raises(core.DesignError,match='No eligible'):datasets.dataset_manifest(s['study_id'])


def test_register_idempotent(project,spec,workspace):
    s=prepare_cases(project,spec);stage(workspace)
    a=datasets.record_result(s['study_id'],record(0));b=datasets.record_result(s['study_id'],record(0))
    assert a['result_id']==b['result_id'] and len(datasets.latest_results(s['study_id']))==1
    assert a['verification_level']=='external_report_and_file_hashes_only'

@pytest.mark.parametrize('path',['../secret','/etc/passwd','C:/Windows/secret','a\\b'])
def test_evidence_paths_confined(path,workspace):
    with pytest.raises(core.DesignError):datasets.incoming_file(path)


def test_symlink_escape_rejected(workspace,tmp_path):
    stage(workspace);outside=tmp_path/'secret';outside.write_text('secret')
    try:(workspace/'incoming/link').symlink_to(outside)
    except OSError:pytest.skip('Symlink creation unavailable')
    with pytest.raises(core.DesignError):datasets.incoming_file('link')


def test_false_checks_cannot_pass():
    r=record(0);r['checks']['converged']=False
    with pytest.raises(ValidationError):RecordResult.model_validate(r)


def test_missing_metric_units_rejected():
    r=record(0);r['units']={}
    with pytest.raises(ValidationError):RecordResult.model_validate(r)


def test_required_checks(project,spec,workspace):
    s=prepare_cases(project,spec);stage(workspace);r=record(0);r['checks']={'converged':True}
    with pytest.raises(core.DesignError,match='Required'):datasets.record_result(s['study_id'],r)


def test_external_pass_needs_evidence(project,spec):
    s=prepare_cases(project,spec);r=record(0,'external_cfd');r['files']=[]
    with pytest.raises(core.DesignError,match='staged'):datasets.record_result(s['study_id'],r)


def test_group_split_reproducible_contract_fixture(project,spec,workspace):
    s=prepare_cases(project,spec);stage(workspace)
    for i in range(3):datasets.record_result(s['study_id'],record(i,'external_cfd'))
    a=datasets.dataset_manifest(s['study_id']);b=datasets.dataset_manifest(s['study_id'])
    assert a==b and a['geometry_group_counts']=={'train':1,'validation':1,'test':1}
    assert not a['physics_ai_adapter_validated'] and not a['physics_ai_trained']
    assert len({c['geometry_id'] for c in a['cases']})==3


def test_result_corruption_detected(project,spec,workspace):
    s=prepare_cases(project,spec);stage(workspace)
    r=datasets.record_result(s['study_id'],record(0,'external_cfd'))
    (store.workspace()/'results'/r['result_id']/'0.evidence').write_text('tampered')
    with pytest.raises(core.DesignError,match='integrity'):datasets.dataset_manifest(s['study_id'])


def test_new_failure_supersedes_old_pass(project,spec,workspace):
    s=prepare_cases(project,spec);stage(workspace)
    r=record(0,'external_cfd');datasets.record_result(s['study_id'],r)
    r['status']='FAIL';r['checks']['converged']=False;datasets.record_result(s['study_id'],r)
    with pytest.raises(core.DesignError,match='No eligible'):datasets.dataset_manifest(s['study_id'])


def test_condition_schema_and_unit_consistency(project,spec,workspace):
    s=prepare_cases(project,spec);stage(workspace)
    for i in range(3):
        r=record(i,'external_cfd')
        if i==2:r['units']['test_metric']='mm'
        datasets.record_result(s['study_id'],r)
    with pytest.raises(core.DesignError,match='units'):datasets.dataset_manifest(s['study_id'])
