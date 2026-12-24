"""The machine-type examples (Francis turbine, propeller turbine, axial fan, inducer, centrifugal compressor): the metal angles
fit the 1-D velocity triangles of the stored design point, in Python and in the page code (web/*.js, run with node).
Target: flow angle minus metal angle equals the design point's incidence / deviation target at LE and TE on every layer.
The compressor uses the gas model (design key `gas`); its design point is air at p01 101325 Pa, T01 288.15 K, 0.70 kg/s and
total pressure ratio 2.0."""
import json,subprocess
from pathlib import Path
import pytest
from turboblade import blade_core as core
from turboblade import hydraulics as H

ROOT=Path(__file__).resolve().parents[2]
NEW=['francis_turbine','propeller_turbine','axial_fan','inducer','centrifugal_compressor']
ANGLE_TOL=0.1   # deg
HEAD_TOL=1e-8   # m

def residuals(result,d):
    p=d['design_point'];out=[]
    for row in result['layers']:
        out.append((row['le']['flow_minus_metal_deg']-p['incidence_target_deg'],row['te']['flow_minus_metal_deg']-p['deviation_target_deg']))
    return out

def test_new_presets_are_listed():
    assert set(NEW)<=set(core.PRESETS)

@pytest.mark.parametrize('name',NEW)
def test_preset_fits_its_triangles_in_python(name):
    d=core.preset(name);assert d['design_point']['enabled'] and d['design_point']['example_only']
    core.validate(d)
    r=H.calculate(d)
    assert len(r['layers'])==len(d['layers'])
    for le,te in residuals(r,d):assert abs(le)<ANGLE_TOL and abs(te)<ANGLE_TOL
    assert abs(r['head_residual_m'])<HEAD_TOL

def test_new_presets_fit_their_triangles_in_the_page_code():
    js=("require('./web/presets.js');const B=require('./web/geometry.js'),H=require('./web/hydraulics.js');"
        "console.log(JSON.stringify("+json.dumps(NEW)+".map(n=>{const d=B.clone(globalThis.PRESETS[n]);B.validate(d);const r=H.calculate(d);"
        "return {n,h:r.head_residual_m,l:r.layers.map(x=>[x.le.flow_minus_metal_deg,x.te.flow_minus_metal_deg])}})))")
    out=subprocess.run(['node','-e',js],cwd=ROOT,capture_output=True,text=True,encoding='utf-8')
    assert out.returncode==0,out.stderr
    for item in json.loads(out.stdout):
        p=core.preset(item['n'])['design_point']
        assert abs(item['h'])<HEAD_TOL
        for le,te in item['l']:
            assert abs(le-p['incidence_target_deg'])<ANGLE_TOL and abs(te-p['deviation_target_deg'])<ANGLE_TOL

def test_old_and_new_presets_agree_between_json_and_js():
    out=subprocess.run(['node','-e',"require('./web/presets.js');console.log(JSON.stringify(globalThis.PRESETS))"],cwd=ROOT,capture_output=True,text=True,encoding='utf-8')
    assert json.loads(out.stdout)==core.PRESETS

def test_machine_values_and_names():
    for n in NEW:
        d=core.preset(n);assert d['machine'] in ('turbine','pump') and d['name'].endswith(' | example geometry')
    assert core.preset('francis_turbine')['machine']==core.preset('propeller_turbine')['machine']=='turbine'
    assert core.preset('axial_fan')['machine']==core.preset('inducer')['machine']=='pump'
    c=core.preset('centrifugal_compressor')
    assert c['machine']=='pump' and c['name']=='Centrifugal compressor | example geometry' and 'gas' in c
    assert [n for n in core.PRESETS if 'gas' in core.PRESETS[n]]==['centrifugal_compressor']
    assert 'fixed blade angle' in core.preset('propeller_turbine')['name'] and 'no cavitation model' in core.preset('inducer')['name']

COMPRESSOR_MASS_FLOW=0.70   # kg/s
PR_TOL=1e-3
SHROUD_MACH_REL_MAX=0.8

def compressor_checks(r):
    """Gas results of the compressor that the example must meet: PR 2.0, subsonic relative flow at the shroud LE
    and an LE throat estimate above the design mass flow (so no throat warning)."""
    g=r['gas']
    assert abs(g['mass_flow_kgs']-COMPRESSOR_MASS_FLOW)<1e-9 and abs(g['p01_pa']-101325)<1e-6
    assert abs(g['total_pressure_ratio']-2)<PR_TOL
    assert r['layers'][-1]['le']['mach_rel']<SHROUD_MACH_REL_MAX
    assert g['le_throat_estimate_kgs']>g['mass_flow_kgs']
    assert not any('throat' in w for w in r['warnings'])

def test_compressor_gas_point_in_python():
    d=core.preset('centrifugal_compressor')
    assert d['blade_count']==7 and len(d['splitters'])==1 and d['layers']==[0.,.5,1.]
    compressor_checks(H.calculate(d))

def test_compressor_gas_point_in_the_page_code():
    js=("require('./web/presets.js');const B=require('./web/geometry.js'),H=require('./web/hydraulics.js');"
        "console.log(JSON.stringify(H.calculate(B.clone(globalThis.PRESETS.centrifugal_compressor))))")
    out=subprocess.run(['node','-e',js],cwd=ROOT,capture_output=True,text=True,encoding='utf-8')
    assert out.returncode==0,out.stderr
    o=json.loads(out.stdout);compressor_checks(o)
    r=H.calculate(core.preset('centrifugal_compressor'))
    for k in ('total_pressure_ratio','le_throat_estimate_kgs','T02_k','p02_pa'):assert abs(o['gas'][k]/r['gas'][k]-1)<1e-9,k
    for a,b in zip(o['layers'],r['layers']):
        for e in ('le','te'):
            for k in ('mach_rel','mach_abs','beta_meridional_deg'):assert abs(a[e][k]-b[e][k])<=1e-9*max(1,abs(b[e][k])),(e,k)
