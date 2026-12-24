"""Page values of the compressible design point (web/hydraulics.js gasInputs, gasEdit, gasStart, run with node).
The page edits p01, T01, mass flow, total pressure ratio, eta_s, cp and gamma; the design stores rho_kgm3, flow_m3s, head_m
and eta_h (release plan section D). The Python model reads the stored fields, so it checks the conversion."""
import copy,json,math,re,subprocess
from pathlib import Path
import pytest
from turboblade import blade_core as core
from turboblade import hydraulics as H

ROOT=Path(__file__).resolve().parents[2]
DESIGNS=json.loads((ROOT/'tests/fixtures/gas_designs.json').read_text())
GAS={'t01_k':288.15,'cp_jkgk':1005.,'gamma':1.4}

def compressor():
    d=copy.deepcopy(DESIGNS['centrifugal_compressor']);d['gas']=dict(GAS);return d

def page(steps,tmp_path):
    """Run [design, [[op, arg], ...]] cases in node; each op is inputs, edit or start. Returns the design and inputs after each case."""
    file=tmp_path/'cases.json';file.write_text(json.dumps(steps))
    js=("require('./web/geometry.js');const H=require('./web/hydraulics.js'),fs=require('fs');"
        "console.log(JSON.stringify(JSON.parse(fs.readFileSync(process.argv[1])).map(([d,ops])=>{try{"
        "for(const [op,a] of ops){if(op==='edit')H.gasEdit(d,a);if(op==='start')H.gasStart(d)}"
        "return{design:d,inputs:d.gas?H.gasInputs(d):null}}catch(e){return{error:e.message}}})));")
    return json.loads(subprocess.run(['node','-e',js,str(file)],cwd=ROOT,capture_output=True,text=True,check=True).stdout)

def test_inputs_match_the_python_model(tmp_path):
    d=compressor();o=page([[d,[]]],tmp_path)[0]['inputs'];r=H.calculate(d)['gas']
    assert abs(o['p01_pa']/r['p01_pa']-1)<1e-12 and abs(o['mass_flow_kgs']/r['mass_flow_kgs']-1)<1e-12
    assert abs(o['pressure_ratio']/r['total_pressure_ratio']-1)<1e-6  # the closure meets the head to its own tolerance
    assert (o['t01_k'],o['cp_jkgk'],o['gamma'],o['eta_s'])==(288.15,1005.,1.4,.82)

def test_pressure_ratio_and_mass_flow_reach_the_model(tmp_path):
    o=page([[compressor(),[['edit',{'pressure_ratio':2.0,'mass_flow_kgs':.7}]]]],tmp_path)[0]
    r=H.calculate(o['design'])['gas']
    assert abs(r['total_pressure_ratio']-2)<1e-9 and abs(r['mass_flow_kgs']-.7)<1e-12
    assert o['design']['design_point']['example_only'] is False

def test_choked_mass_flow_is_refused_and_lower_flow_clears_it(tmp_path):
    choked,back=page([[compressor(),[['edit',{'mass_flow_kgs':1.4}]]],[compressor(),[['edit',{'mass_flow_kgs':1.4}],['edit',{'mass_flow_kgs':.7}]]]],tmp_path)
    r=H.calculate(choked['design']);assert r['status']=='REFUSED' and re.match(r'Choked at the LE station: mass flow 1\.4 kg/s is not below the maximum',r['message'])
    assert abs(H.calculate(back['design'])['gas']['mass_flow_kgs']-.7)<1e-12

@pytest.mark.parametrize('change,kept',[
    ({'p01_pa':2e5},('t01_k','mass_flow_kgs','pressure_ratio','eta_s','cp_jkgk','gamma')),
    ({'t01_k':320.},('p01_pa','mass_flow_kgs','pressure_ratio','eta_s','cp_jkgk','gamma')),
    ({'gamma':1.3,'cp_jkgk':1100.},('p01_pa','t01_k','mass_flow_kgs','pressure_ratio','eta_s')),
    ({'eta_s':.8},('p01_pa','t01_k','mass_flow_kgs','pressure_ratio','cp_jkgk','gamma'))])
def test_one_change_keeps_the_other_page_values(change,kept,tmp_path):
    before,after=page([[compressor(),[]],[compressor(),[['edit',change]]]],tmp_path)
    for k,v in change.items():assert abs(after['inputs'][k]/v-1)<1e-12,k
    for k in kept:assert abs(after['inputs'][k]/before['inputs'][k]-1)<1e-12,k
    H.calculate(after['design'])

def test_a_change_writes_only_the_stored_fields_that_depend_on_it(tmp_path):
    base=compressor()['design_point']
    for change,written in (({'mass_flow_kgs':.6},{'flow_m3s'}),({'pressure_ratio':1.8},{'head_m'}),({'eta_s':.8},{'eta_h'}),
                           ({'p01_pa':9e4},{'rho_kgm3','flow_m3s'}),({'t01_k':300.},{'rho_kgm3','flow_m3s','head_m'})):
        p=page([[compressor(),[['edit',change]]]],tmp_path)[0]['design']['design_point']
        assert {k for k in base if p[k]!=base[k]}=={'example_only'}|written,change

def test_start_gives_air_and_keeps_volume_flow_and_head(tmp_path):
    pump=core.normalize(core.preset('radial_pump'));turbine=core.normalize(core.preset('radial_turbine'))
    on,bad=page([[pump,[['start',None]]],[turbine,[['start',None]]]],tmp_path)
    p,q=on['design']['design_point'],pump['design_point']
    assert on['design']['gas']==GAS and (p['flow_m3s'],p['head_m'])==(q['flow_m3s'],q['head_m'])
    assert abs(on['inputs']['p01_pa']-101325)<1e-9 and abs(p['rho_kgm3']-101325/(1005*.4/1.4*288.15))<1e-12
    core.normalize(on['design'])
    assert 'driven machine' in bad['error']

def test_edit_without_gas_is_refused(tmp_path):
    o=page([[core.normalize(core.preset('radial_pump')),[['edit',{'p01_pa':1e5}]]]],tmp_path)[0]
    assert 'Turn on Compressible gas first' in o['error']
