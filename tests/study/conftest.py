import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
import pytest
from turboblade import service
from turboblade import blade_core as core
from study import engine

@pytest.fixture(autouse=True)
def workspace(tmp_path,monkeypatch):
    p=tmp_path/'workspace'
    monkeypatch.setattr(service,'WORKSPACE',p)
    monkeypatch.setenv('TURBOBLADE_WORKSPACE',str(p))
    return p

@pytest.fixture
def project():
    return engine.create_project({'name':'TEST ONLY - axial turbine','design':core.preset('axial_turbine')})

@pytest.fixture
def spec():
    return {'name':'TEST ONLY - bounded beta','method':'lhs','samples':4,'seed':7,
        'variables':[{'name':'te_beta','low':-40.,'high':-36.,'unit':'deg','bindings':[{'path':'/beta/2/4'}]}]}
