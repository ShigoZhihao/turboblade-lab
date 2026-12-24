"""Compressible (perfect gas) one-dimensional design point: hydraulics.calculate with the optional design key `gas`.
Sources: NASA Glenn mass flow choking function (https://www.grc.nasa.gov/www/k-12/airplane/mflchk.html); impeller geometry and
rig T02/T01 are the test design values."""
import copy,json,math,subprocess
from pathlib import Path
import numpy as np
import pytest
from turboblade import blade_core as core
from turboblade import hydraulics as H
from study.planning import identities

ROOT=Path(__file__).resolve().parents[2]
DESIGNS=json.loads((ROOT/'tests/fixtures/gas_designs.json').read_text())
GAS={'t01_k':288.15,'cp_jkgk':1005.,'gamma':1.4}

def compressor(**point):
    d=copy.deepcopy(DESIGNS['centrifugal_compressor']);d['gas']=dict(GAS);d['design_point'].update(point);return d

def mass_flow_to_point(d,md):
    """flow_m3s that gives mass flow md with the inlet total density of d."""
    d['design_point']['flow_m3s']=md/d['design_point']['rho_kgm3'];return d

def test_choked_flow_equals_nasa_formula():
    cp,R=1005.,287.05;g=cp/(cp-R);p0,T0,A=101325.,288.15,.01
    mstar=A*p0/math.sqrt(T0)*math.sqrt(g/R)*((g+1)/2)**(-(g+1)/(2*(g-1)))
    H._gas_station('le',mstar*(1-1e-6),A,p0,T0,cp,R,0.)
    with pytest.raises(H._Refusal,match='Choked'):H._gas_station('le',mstar*(1+1e-6),A,p0,T0,cp,R,0.)
    # At the maximum the meridional velocity is the sound speed of the throat state: Mach 1.
    c,T,rho,p=H._gas_station('le',mstar*(1-1e-6),A,p0,T0,cp,R,0.)
    assert abs(c/math.sqrt(g*R*T)-1)<5e-3  # at 1e-6 below the maximum the root sits about sqrt(1e-6) from Mach 1

def test_hand_calculation_77_35_kj_per_kg():
    r=H.calculate(compressor())
    pr=r['gas']['total_pressure_ratio']
    assert abs(pr-2)<1e-3
    hand=1005*288.15*(pr**(.4/1.4)-1)/.82
    assert abs(r['euler_work_to_fluid_Jkg']/hand-1)<1e-6
    assert abs(r['euler_work_to_fluid_Jkg']-77350)<15
    assert abs(r['gas']['T02_k']-(288.15+r['euler_work_to_fluid_Jkg']/1005))<1e-9

@pytest.mark.parametrize('block,low,high',[(1.,1.33,1.34),(.9,1.38,1.39)])
def test_published_impeller_t02_over_t01(block,low,high):
    cp,R=1005.,287.05;g=cp/(cp-R);p0,T0=101325.,288.15;eta=.867
    U2,r2,b2,Z,bb,md=492.,.2155,.017,30,50.,4.54
    Vs=U2*math.sqrt(math.cos(math.radians(bb)))/Z**.7;A2=2*math.pi*r2*b2;Cu=300.
    for _ in range(200):
        T02=T0+U2*Cu/cp;p02=p0*(1+eta*(T02/T0-1))**(g/(g-1))
        c,T,rho,p=H._gas_station('te',md,A2*block,p02,T02,cp,R,Cu);Cu=.5*Cu+.5*(U2-Vs-c*math.tan(math.radians(bb)))
    rig=1.579  # read from the figure of the source, about
    assert abs((T02/T0-1)/(rig-1)-1)<.05
    corrected=md*math.sqrt(T02/T0)/(p02/p0)
    assert low<=corrected<=high and abs(corrected/1.36-1)<.05  # Table 1: 1.36

def test_low_speed_limit_gas_equals_incompressible_flow_angle():
    fan=copy.deepcopy(DESIGNS['axial_fan']);base=H.calculate(fan)
    R=287.05;g=1.4;cp=R*g/(g-1);fan['gas']={'t01_k':288.15,'cp_jkgk':cp,'gamma':g}
    fan['design_point']['rho_kgm3']=101325/(R*288.15)
    fan['design_point']['flow_m3s']=base['inputs']['flow_m3s']*1.2/fan['design_point']['rho_kgm3']
    inc=copy.deepcopy(fan);inc.pop('gas');gas=H.calculate(fan);ref=H.calculate(inc)
    for a,b in zip(gas['layers'],ref['layers']):
        for k in ('le','te'):assert abs(a[k]['beta_meridional_deg']-b[k]['beta_meridional_deg'])<=.012
    assert gas['gas']['total_pressure_ratio']<1.002

def test_rothalpy_equal_at_le_and_te():
    # Constant swirl: static T of a station is exact for every span point; area-averaged rothalpy T + (W^2 - U^2)/(2 cp) = T0 - Cu mean(U)/cp.
    d=compressor(swirl_law='constant');r=H.calculate(d);cp=1005.;om=2*math.pi*d['design_point']['speed_rpm']/60
    rot=[]
    for s in r['stations']:
        U=om*s['mean_radius_m'];rot.append(s['T_static_K']+(s['Cm_ms']**2+s['mean_Cu_ms']**2-2*s['mean_Cu_ms']*U)/(2*cp))
    assert abs(rot[0]/rot[1]-1)<1e-9

def test_choking_refusal_gives_maximum_mass_flow():
    ok=H.calculate(compressor());le=ok['stations'][0]
    cp,R=1005.,1005.*.4/1.4;g=1.4;p01=ok['gas']['p01_pa'];T01=288.15
    nasa=le['effective_area_m2']*p01/math.sqrt(T01)*math.sqrt(g/R)*((g+1)/2)**(-(g+1)/(2*(g-1)))  # no inlet swirl: exact maximum
    r=H.calculate(mass_flow_to_point(compressor(),1.4));assert r['status']=='REFUSED' and r['cfd_run'] is False
    text=r['message'];assert 'Choked at the LE station' in text and 'maximum' in text
    shown=float(text.split('maximum ')[1].split(' kg/s')[0]);assert abs(shown/nasa-1)<1e-3

def test_throat_estimate_warning():
    ok=H.calculate(compressor());est=ok['gas']['le_throat_estimate_kgs']
    assert abs(est-0.979)<.002 and not any('throat' in w for w in ok['warnings'])
    r=H.calculate(mass_flow_to_point(compressor(),1.0))  # passes the annulus test, above the throat estimate
    w=[x for x in r['warnings'] if 'throat' in x];assert len(w)==1 and 'ESTIMATE' in w[0] and 'not a refusal' in w[0]

def test_states_and_machs_are_reported():
    r=H.calculate(compressor())
    assert abs(r['stations'][1]['T_static_K']-336.7387)<1e-3 and abs(r['stations'][1]['p_static_Pa']-152728.8)<1
    assert abs(r['layers'][2]['le']['mach_rel']-.68)<.01 and abs(r['layers'][1]['te']['mach_abs']-.649)<.001
    assert abs(r['layers'][1]['te']['beta_meridional_deg']+54.76)<.01  # incompressible model: -47.7
    assert 'gas' not in H.calculate(DESIGNS['centrifugal_compressor'])

@pytest.mark.parametrize('edit,text',[
    (lambda d:d.update(machine='turbine'),'pump'),
    (lambda d:d['design_point'].update(closure='turbine_exit_swirl'),'closures'),
    (lambda d:d['design_point'].update(closure='blade_angles'),'closures'),
    (lambda d:d['gas'].update(t01_k=99.),'t01_k'),(lambda d:d['gas'].update(t01_k=2001.),'t01_k'),
    (lambda d:d['gas'].update(cp_jkgk=99.),'cp_jkgk'),(lambda d:d['gas'].update(cp_jkgk=20001.),'cp_jkgk'),
    (lambda d:d['gas'].update(gamma=1.0),'gamma'),(lambda d:d['gas'].update(gamma=1.71),'gamma'),
    (lambda d:d['gas'].update(gamma=True),'gamma'),(lambda d:d['gas'].update(extra=1.),'fields'),
    (lambda d:d['gas'].pop('gamma'),'fields'),(lambda d:d.update(gas=[1,2,3]),'fields')])
def test_rule_refusals(edit,text):
    d=compressor();edit(d)
    with pytest.raises(core.DesignError,match=text):core.normalize(d)
    with pytest.raises(core.DesignError):H.calculate(d)

def test_manual_swirl_is_allowed_and_bounds_inclusive():
    d=compressor(closure='manual_swirl',swirl_te_ms=200.);d['gas']=dict(t01_k=100.,cp_jkgk=20000.,gamma=1.7)
    core.normalize(d)
    d['gas']=dict(t01_k=2000,cp_jkgk=100,gamma=1.01);assert core.normalize(d)['gas']['t01_k']==2000.

def test_ids_without_gas_unchanged():
    pinned={
    'axial_pump':('9917e2a7fdfb12039abcba339aba1df128a462341d45aac96177de8cdc10e034','5ca2792c4332aac6ed2bf964d174d2c32e96433d8b9178a2a187c5db0a24fd45'),
    'axial_turbine':('198e14f71ded5b6150193d39d036b26affa90e93ab50a5d62df7a0962f1f5829','e3db72149adebe7613bab8dbbd7cc77f126e99a60a32dd3b30a9c4aebf9e3ceb'),
    'manufacturing_turbine':('e12d4ce4b1ccc08aa5088c2c783f858ef572d8b4741bd830c1693e212fc3d4e8','c69c621dc4bc9da423502f5ac31d7e0b9c69718d2b45014e3ef9cbf40f3000ff'),
    'mixed_flow':('6f0055dd1e9ba173f87a471eadbbdf5bbe2e9213704e3271e05e26cdfc6754cb','262c6e81600f794ab13d081d02e02134638efeff1d86b3ab44358573f0fe069a'),
    'mixed_turbine':('b3215c88677fa982e3a73117b3c7d786f575731982858b609426e4e16745fc81','9ecb1e1725d6658fe3123c8edd282da304ab73feafe039f018a25bc862af77ea'),
    'radial_pump':('0f2b18b32905daf069095d9bb7f7fc61c4a3f203539dcc43ecca3ee43d9497a2','3d86a4e78698ccf5d94430bc4e1dbc262a29f4f6ab61be2bdcc288bd0d578b89'),
    'radial_turbine':('8a93157f115bdbfddf801c2f0465c24a90ddee2a0bdb33aff5903360d217a6d4','3c35e7f0d84e199aed820b1711bba4cb18c8ea865c1593dfd6311efa2a96fbb8'),
    'francis_turbine':('b83a31a75bc49b8c3e6f7481d5ede0f340c6158fff10a605d1b7155cdb4c1fa9','afd8689c209c66c419f5c48c79f6b38ae7bdba7385b9528fbb2eed3218f39326'),
    'propeller_turbine':('21cb185f88fe3d0aea2fff13d5e565c3e766f3ddf652934874ed252b21adb09b','ed666d6c0d43895214fe8d300f098589cf4dfa1272076bb8d1c78fa9a5e80b16'),
    'axial_fan':('526c36bb0e89775d291fd0dcb8d7581574d9446091f174a18ac21b1ecacae23b','7cda2e2d8f71affea08e7caee511de50c90ea5a8b92766c5d60011a29cb61205'),
    'inducer':('abee63eb1ca27ee54748416675b520628c7c46d5e81f3a010ae2220b9d29f39b','17d167769a558df65993f4565587d6b2a263e912bf9b46efcec6ee993674482e')}
    assert set(pinned)=={n for n,d in core.PRESETS.items() if 'gas' not in d}
    for name,(design_id,geometry_id) in pinned.items():
        d=core.preset(name);assert 'gas' not in core.normalize(d)
        ids=identities(d,{},{},'step',{});assert (ids['design_id'],ids['geometry_id'])==(design_id,geometry_id)

def test_gas_changes_design_id_but_not_geometry_id():
    base=copy.deepcopy(DESIGNS['centrifugal_compressor']);gas=compressor()
    a=identities(base,{},{},'step',{});b=identities(gas,{},{},'step',{})
    assert a['geometry_id']==b['geometry_id'] and a['build_id']==b['build_id'] and a['design_id']!=b['design_id']
    gas['gas']['gamma']=1.3;assert identities(gas,{},{},'step',{})['geometry_id']==a['geometry_id']

def test_gas_is_blocked_as_geometry_study_root():
    from study.planning import BLOCKED_GEOMETRY_ROOTS,GEOMETRY_EXCLUDED
    assert 'gas' in BLOCKED_GEOMETRY_ROOTS and 'gas' in GEOMETRY_EXCLUDED

def test_old_schema_files_open_unchanged():
    # A design file saved with schema 0.3.0 (before the gas key) keeps its schema and its hash.
    d=json.loads((ROOT/'tests/fixtures/old_schema_0.3.0_axial_turbine.json').read_text())
    assert d['schema_version']=='0.3.0' and 'gas' not in core.normalize(d)
    assert core.design_hash(d)=='f9bc6613ec1f9ee4f76cc9f904ca21e5806025a723f2ea0dfacb9b78ff4820b9'

def test_patch_can_add_and_remove_gas():
    d=core.apply_patch(DESIGNS['centrifugal_compressor'],[{'path':'/gas','value':dict(GAS)}]);assert d['gas']==GAS
    assert 'gas' not in core.apply_patch(d,[{'path':'/gas','value':None}])

def leaves(a,b,path,out):
    """Pair up numeric leaves of two results; keys only one side has are skipped (the two models share most names)."""
    if isinstance(a,dict) and isinstance(b,dict):
        for k in a.keys()&b.keys():leaves(a[k],b[k],path+'/'+k,out)
    elif isinstance(a,list) and isinstance(b,list) and len(a)==len(b):
        for i,(x,y) in enumerate(zip(a,b)):leaves(x,y,f'{path}/{i}',out)
    elif isinstance(a,(int,float)) and not isinstance(a,bool) and isinstance(b,(int,float)):out.append((path,a,b))

def test_python_and_javascript_agree(tmp_path):
    cases=[compressor(),compressor(swirl_law='constant'),compressor(closure='manual_swirl',swirl_le_ms=20.,swirl_te_ms=210.),mass_flow_to_point(compressor(),1.0)]
    choked=mass_flow_to_point(compressor(),1.4);file=tmp_path/'cases.json';file.write_text(json.dumps(cases+[choked]))
    js=("require('./web/geometry.js');const H=require('./web/hydraulics.js'),fs=require('fs');"
        "console.log(JSON.stringify(JSON.parse(fs.readFileSync(process.argv[1])).map(d=>{try{return H.calculate(d)}catch(e){return{error:e.message}}})));")
    out=json.loads(subprocess.run(['node','-e',js,str(file)],cwd=ROOT,capture_output=True,text=True,check=True).stdout)
    worst=0;seen=set()
    for d,o in zip(cases,out):
        r=H.calculate(d);pairs=[];leaves(r,o,'',pairs)
        for path,a,b in pairs:
            big=max(abs(a),abs(b));worst=max(worst,abs(a-b)/big if big>1e-6 else abs(a-b));seen.add(path.split('/')[-1])  # values below 1e-6 are round-off residuals: compared absolutely
        assert abs(r['gas']['le_throat_estimate_kgs']-o['gas']['le_throat_estimate_kgs'])<=1e-9*r['gas']['le_throat_estimate_kgs']
        assert [w for w in r['warnings'] if 'throat' in w]==[w for w in o['warnings'] if 'throat' in w]
    assert worst<1e-9,worst
    assert {'mach_abs','mach_rel','T_static_K','p_static_Pa','rho_static_kgm3','sound_speed_ms','T0_K','p0_Pa','total_pressure_ratio','p02_pa','T02_k'}<=seen
    refused=H.calculate(choked)
    assert refused['status']=='REFUSED' and out[-1]==refused
    for edit in (lambda d:d.update(machine='turbine'),lambda d:d['design_point'].update(closure='blade_angles'),lambda d:d['gas'].update(gamma=1.8)):
        bad=compressor();edit(bad);file.write_text(json.dumps([bad]))
        o=json.loads(subprocess.run(['node','-e',js,str(file)],cwd=ROOT,capture_output=True,text=True,check=True).stdout)[0]
        with pytest.raises(core.DesignError) as e:H.calculate(bad)
        assert 'error' in o

def test_javascript_without_gas_has_no_gas_fields(tmp_path):
    file=tmp_path/'d.json';d=core.preset('radial_pump');d['design_point']['enabled']=True;file.write_text(json.dumps(core.normalize(d)))
    js=("require('./web/geometry.js');const H=require('./web/hydraulics.js'),fs=require('fs');const r=H.calculate(JSON.parse(fs.readFileSync(process.argv[1])));"
        "console.log(JSON.stringify([('gas' in r),'mach_abs' in r.layers[0].le,'T_static_K' in r.stations[0]]));")
    assert json.loads(subprocess.run(['node','-e',js,str(file)],cwd=ROOT,capture_output=True,text=True,check=True).stdout)==[False,False,False]
