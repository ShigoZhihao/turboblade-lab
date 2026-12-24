import copy,json,shutil,subprocess
from pathlib import Path
import numpy as np
import pytest
from turboblade import blade_core as core
from turboblade import hydraulics
from turboblade import runner_cone as rc
from turboblade import service
from study import planning
from study.models import ProjectInput

ROOT=Path(__file__).resolve().parents[2]
# Values computed with the 0.3.1 sources (git HEAD before the cone): [design_id, geometry_id,
# project_id with the generator environment fixed to {'fixed':'env'}]. They must never change.
PRESET_IDS={
 'radial_pump':['0f2b18b32905daf069095d9bb7f7fc61c4a3f203539dcc43ecca3ee43d9497a2','3d86a4e78698ccf5d94430bc4e1dbc262a29f4f6ab61be2bdcc288bd0d578b89','3708e2fd9387759eb5422504c13ef496ab1238f1f3465d422f8f04f90baffeda'],
 'mixed_flow':['6f0055dd1e9ba173f87a471eadbbdf5bbe2e9213704e3271e05e26cdfc6754cb','262c6e81600f794ab13d081d02e02134638efeff1d86b3ab44358573f0fe069a','e5e8b940f2c79025c664a6bbbc45d48c904ce39d16afef5e37c5a0e8c11ba673'],
 'axial_turbine':['198e14f71ded5b6150193d39d036b26affa90e93ab50a5d62df7a0962f1f5829','e3db72149adebe7613bab8dbbd7cc77f126e99a60a32dd3b30a9c4aebf9e3ceb','e9832a4011bb974ef65be0f087190f1eac0f9e7e6bbabe1a380242872541f248'],
 'radial_turbine':['8a93157f115bdbfddf801c2f0465c24a90ddee2a0bdb33aff5903360d217a6d4','3c35e7f0d84e199aed820b1711bba4cb18c8ea865c1593dfd6311efa2a96fbb8','58f74883545fd04f89dcceb2d6fde59fa39434a4a0d492e1406f35dd1baf810d'],
 'mixed_turbine':['b3215c88677fa982e3a73117b3c7d786f575731982858b609426e4e16745fc81','9ecb1e1725d6658fe3123c8edd282da304ab73feafe039f018a25bc862af77ea','97820c45e055c04372bb38c4a20632aceb3747e5f238866f3b615a07a156c88f'],
 'axial_pump':['9917e2a7fdfb12039abcba339aba1df128a462341d45aac96177de8cdc10e034','5ca2792c4332aac6ed2bf964d174d2c32e96433d8b9178a2a187c5db0a24fd45','e0e43177a8da0bed7fd8032ed8169e15ef3d3be7cd9681e47f763cf69d71c9e2'],
 'manufacturing_turbine':['e12d4ce4b1ccc08aa5088c2c783f858ef572d8b4741bd830c1693e212fc3d4e8','c69c621dc4bc9da423502f5ac31d7e0b9c69718d2b45014e3ef9cbf40f3000ff','f14237ccc74cd2b6ca22429066ee0f22a205698dc154ef4216e163717589679e'],
 'francis_turbine':['b83a31a75bc49b8c3e6f7481d5ede0f340c6158fff10a605d1b7155cdb4c1fa9', 'afd8689c209c66c419f5c48c79f6b38ae7bdba7385b9528fbb2eed3218f39326', '6178e71f0900e2218a91c5e4da505cc0239ae5eb4763495ad2b2c95851dc84ba'],
 'propeller_turbine':['21cb185f88fe3d0aea2fff13d5e565c3e766f3ddf652934874ed252b21adb09b', 'ed666d6c0d43895214fe8d300f098589cf4dfa1272076bb8d1c78fa9a5e80b16', '29ad7cabf55f78bd71d4b3b7866b4bd2f87a93768cf1b5961f053891a319270e'],
 'axial_fan':['526c36bb0e89775d291fd0dcb8d7581574d9446091f174a18ac21b1ecacae23b', '7cda2e2d8f71affea08e7caee511de50c90ea5a8b92766c5d60011a29cb61205', '8b13d9bb2d6759fefcd26ba0fdf33742893b35e5ac8d5a188283fb639ca67241'],
 'inducer':['abee63eb1ca27ee54748416675b520628c7c46d5e81f3a010ae2220b9d29f39b', '17d167769a558df65993f4565587d6b2a263e912bf9b46efcec6ee993674482e', '67a878b5b9cf050620c57287c2eada4d4ca06ddc2f9c68f6eaa06bd979d84218'],
 'centrifugal_compressor':['66615d9ece541d0e7e6841ca46e7fe5af001220ad5bb6a79c876545964252206', '5c53ed21f472b0b0fd2f213a44121d50464e4e17766bb42539b52c2d87f2b2b1', '4a3304349112e2786f18283d9df7026e630648fc0a6acc24a608eb1dfa965800'],
}
FIXED_ENV={'fixed':'env'}
PARITY_ATOL=1e-9  # mm, the addendum's cone parity tolerance

def with_cone(name='radial_turbine',**changes):
    d=core.preset(name);c=rc.default(d);c.update(changes);d['runner_cone']=c;return d

def gid(d):return planning.identities(d,{},{},'blade',FIXED_ENV)['geometry_id']

def test_recorded_presets_cover_all_seeds():
    assert set(PRESET_IDS)==set(core.PRESETS)

@pytest.mark.parametrize('name',sorted(PRESET_IDS))
def test_cone_free_ids_unchanged(name,monkeypatch):
    did,geo,pid=PRESET_IDS[name]
    d=core.preset(name)
    assert 'runner_cone' not in d and 'runner_cone' not in core.normalize(d)
    assert core.design_hash(d)==did and core.validate(d)['design_id']==did
    assert gid(d)==geo
    monkeypatch.setattr(planning,'environment',lambda:dict(FIXED_ENV))
    doc=planning.project_document(ProjectInput(name='TEST ONLY - id check',description='',design=d))
    assert doc['project_id']==pid

@pytest.mark.parametrize('name',['radial_turbine','mixed_turbine','axial_turbine','axial_pump'])
def test_default_cone_valid_and_ids(name):
    base=core.preset(name);d=with_cone(name)
    r=core.validate(d)
    assert r['status']=='PASS_SCREEN' and r['design_id']!=PRESET_IDS[name][0]
    assert gid(d)!=PRESET_IDS[name][1]
    off=copy.deepcopy(d);off['runner_cone']['enabled']=False
    assert core.design_hash(off) not in (r['design_id'],core.design_hash(base))
    assert gid(off)==PRESET_IDS[name][1]
    assert core.normalize(core.normalize(d))==core.normalize(d)

def _bad(**kw):
    def f(d):d['runner_cone'].update(kw)
    return f
def _set(path,value):
    def f(d):
        t=d
        for p in path[:-1]:t=t[p]
        t[path[-1]]=value
    return f
def _extra(d):d['runner_cone']['relief_hole']=True
def _missing(d):del d['runner_cone']['tip']
def _not_object(d):d['runner_cone']=[1,2]

REJECT=[  # (id, preset, mutation on a design that carries the default cone, message fragment)
 ('extra_field','radial_turbine',_extra,'fields must be exactly'),
 ('missing_field','radial_turbine',_missing,'fields must be exactly'),
 ('not_object','radial_turbine',_not_object,'fields must be exactly'),
 ('enabled_type','radial_turbine',_bad(enabled='yes'),'enabled must be true or false'),
 ('tangent_low','radial_turbine',_bad(tangent_mm=.4),'tangent_mm must be'),
 ('tangent_high','radial_turbine',_bad(tangent_mm=1001.),'tangent_mm must be'),
 ('tangent_bool','radial_turbine',_bad(tangent_mm=True),'tangent_mm must be'),
 ('no_controls','radial_turbine',_bad(controls=[]),'controls must be 1..8'),
 ('nine_controls','radial_turbine',_bad(controls=[[-1.-i,9.] for i in range(8)]+[[-9.,0.]]),'controls must be 1..8'),
 ('control_shape','radial_turbine',_bad(controls=[[-5.,1.,2.]]),'controls must be 1..8'),
 ('control_big','radial_turbine',_bad(controls=[[-20000.,0.],[-20000.,0.]]),'controls must be 1..8'),
 ('control_bool','radial_turbine',_bad(controls=[[-13.,True],[-13.,0.]]),'controls must be 1..8'),
 ('tip_unknown','radial_turbine',_bad(tip='pointed'),'tip must be round or flat'),
 ('round_one_control','radial_turbine',_bad(controls=[[-13.,0.]]),'a round tip needs'),
 ('round_off_axis','radial_turbine',_bad(controls=[[-13.,9.],[-13.,1.]]),'a round tip needs'),
 ('round_z_mismatch','radial_turbine',_bad(controls=[[-12.,9.],[-13.,0.]]),'a round tip needs'),
 ('flat_too_small','radial_turbine',_bad(tip='flat',controls=[[-10.,9.],[-13.,.4]]),'a flat tip needs'),
 ('flat_too_big','radial_turbine',_bad(tip='flat',controls=[[-13.,21.6]]),'a flat tip needs'),
 ('backwards','radial_turbine',_bad(controls=[[5.,9.],[5.,0.]]),'advance monotonically'),
 ('radius_grows','radial_turbine',_bad(tip='flat',controls=[[-6.,30.],[-13.,10.]]),'radius must not increase'),
 ('near_shroud','radial_turbine',_set(['shroud',3],[0.,24.]),'from the shroud or its outlet extension'),
 ('past_outlet','radial_turbine',_set(['extensions',1],13.8),'before the outlet plane'),
]

@pytest.mark.parametrize('case',REJECT,ids=[c[0] for c in REJECT])
def test_each_rule_rejects(case):
    _,name,mutate,fragment=case
    d=with_cone(name);mutate(d)
    with pytest.raises(core.DesignError,match='Runner cone: .*'+fragment.replace('(','\\(')):core.validate(d)

def test_nonfinite_rejected():
    with pytest.raises(core.DesignError,match='controls must be 1..8'):core.validate(with_cone(controls=[[float('nan'),0.],[-13.,0.]]))

@pytest.mark.parametrize('name,fragment',[('radial_pump','axial or near-axial'),('manufacturing_turbine','axial or near-axial'),
    ('mixed_flow','radius must not increase')])
def test_ineligible_hub_outlets(name,fragment):
    d=core.preset(name)
    # mixed_flow passes the |T_z| rule, so it gets its own default shape; the others cannot build one.
    d['runner_cone']=rc.default(d) if name=='mixed_flow' else with_cone('radial_turbine')['runner_cone']
    with pytest.raises(core.DesignError,match=fragment):core.validate(d)
    if fragment.startswith('axial'):
        with pytest.raises(core.DesignError,match='tool rule, not a physical law'):rc.default(d)

def test_disabled_cone_is_still_checked():
    d=with_cone(enabled=False,tangent_mm=.1)
    with pytest.raises(core.DesignError,match='tangent_mm'):core.validate(d)

@pytest.mark.parametrize('name,tip',[('radial_turbine','round'),('mixed_turbine','round'),('radial_turbine','flat'),('axial_turbine','round')])
def test_continuity_and_end(name,tip):
    d=with_cone(name)
    if tip=='flat':d['runner_cone'].update(tip='flat',controls=[[d['runner_cone']['controls'][0][0],6.]])
    d=core.normalize(d)
    p0,t=rc.hub_end(d);k=d['meridional_types']['hub']
    q=rc.sample(d);dq=rc.sample(d,derivative=True)
    hub_end=core.mer_curve(d['hub'],np.array([1.]),k)[0];hub_tan=core.mer_curve(d['hub'],np.array([1.]),k,True)[0]
    np.testing.assert_allclose(q[0],hub_end,atol=1e-12)
    a=dq[0]/np.linalg.norm(dq[0]);b=hub_tan/np.linalg.norm(hub_tan)
    assert abs(a[0]*b[1]-a[1]*b[0])<1e-12 and a@b>0
    assert np.linalg.norm(dq[0])==pytest.approx(d['runner_cone']['tangent_mm']*(len(d['runner_cone']['controls'])+1))
    if tip=='round':
        assert q[-1][1]==0 and abs(dq[-1][0])<1e-12 and dq[-1][1]<0  # meets the axis normal to it
    else:assert q[-1][1]==pytest.approx(6.,abs=1e-12)

def test_cone_does_not_change_blades_or_hydraulics():
    base=core.preset('radial_turbine');base['design_point']['enabled']=True
    d=copy.deepcopy(base);d['runner_cone']=rc.default(base)
    a=core.sample(base);b=core.sample(d)
    for k in a:np.testing.assert_array_equal(a[k],b[k])
    assert hydraulics.calculate(base)==hydraulics.calculate(d)

def test_patch_add_change_remove():
    made=service.create_design('radial_turbine');did=made['design_id']
    assert did==PRESET_IDS['radial_turbine'][0]
    cone=rc.default(made['design'])
    added=service.patch_design(did,[{'path':'/runner_cone','value':cone}])
    assert added['design']['runner_cone']==cone and added['design_id']!=did
    changed=service.patch_design(added['design_id'],[{'path':'/runner_cone/tangent_mm','value':3.0},{'path':'/runner_cone/enabled','value':False}])
    assert changed['design']['runner_cone']['tangent_mm']==3.0 and gid(changed['design'])==PRESET_IDS['radial_turbine'][1]
    removed=service.patch_design(changed['design_id'],[{'path':'/runner_cone','value':None}])
    assert 'runner_cone' not in removed['design'] and removed['design_id']==did
    with pytest.raises(core.DesignError,match='Runner cone'):
        service.patch_design(did,[{'path':'/runner_cone','value':dict(cone,tip='pointed')}])
    with pytest.raises(core.DesignError,match='Invalid patch path'):
        service.patch_design(did,[{'path':'/runner_cone/tip','value':'flat'}])
    rp=service.create_design('radial_pump')['design_id']
    with pytest.raises(core.DesignError,match='axial or near-axial'):
        service.patch_design(rp,[{'path':'/runner_cone','value':cone}])

def test_compare_one_sided():
    a=service.create_design('radial_turbine')
    b=service.patch_design(a['design_id'],[{'path':'/runner_cone','value':rc.default(a['design'])}])
    r=service.compare_designs(a['design_id'],b['design_id'])
    assert list(r['changed_fields'])==['runner_cone'] and r['changed_fields']['runner_cone']['before'] is None
    r=service.compare_designs(b['design_id'],a['design_id'])
    assert r['changed_fields']['runner_cone']['after'] is None

def test_fluid_sector_refuses_enabled_cone():
    # Owner rule: with a cone the fluid domain is full 360 degrees only. Cone CAD tests: test_meridional_cad.py.
    with pytest.raises(core.DesignError,match='full 360 degrees only'):core.make_cad(with_cone(),'fluid_sector')

def test_python_js_parity(tmp_path):
    node=shutil.which('node')
    if node is None:pytest.skip('Node.js is not installed')
    good=[with_cone('radial_turbine'),with_cone('mixed_turbine'),with_cone('axial_turbine')]
    flat=with_cone('radial_turbine');flat['runner_cone'].update(tip='flat',controls=[[-6.,15.],[-12.,4.]]);good.append(flat)
    lin=core.preset('radial_turbine');lin['meridional_types']['hub']='linear';lin['runner_cone']=rc.default(lin);good.append(lin)
    bad=[]
    for _,name,mutate,_frag in REJECT:
        d=with_cone(name);mutate(d);bad.append(d)
    for name in ('radial_pump','manufacturing_turbine','mixed_flow'):
        d=core.preset(name);d['runner_cone']=with_cone()['runner_cone'];bad.append(d)
    designs=good+bad+[core.preset(n) for n in sorted(core.PRESETS)]
    f=tmp_path/'cone_cases.json';f.write_text(json.dumps(designs))
    out=json.loads(subprocess.run([node,str(ROOT/'tests'/'cone_parity.js'),str(f)],capture_output=True,text=True,check=True,timeout=60).stdout)
    maxerr=0.
    for d,o in zip(good,out):
        assert o['valid'] is True,o.get('error')
        nd=core.normalize(d)
        for key,py in (('samples',rc.sample(nd)),('derivative',rc.sample(nd,derivative=True))):
            js=np.asarray(o[key]);assert js.shape==(121,2)
            maxerr=max(maxerr,float(np.max(np.abs(py-js))));np.testing.assert_allclose(js,py,atol=PARITY_ATOL,rtol=0)
    for d,o in zip(bad,out[len(good):]):
        with pytest.raises(core.DesignError) as exc:core.validate(d)
        assert o['valid'] is False and o['error']==str(exc.value)
    for d,o in zip(designs,out):
        base=copy.deepcopy(d);base.pop('runner_cone',None)
        try:py=rc.default(core.normalize(base))
        except core.DesignError as e:assert o['default_error']==str(e);continue
        assert o['default'].keys()==py.keys() and o['default']['tip']==py['tip'] and o['default']['enabled'] is True
        assert abs(o['default']['tangent_mm']-py['tangent_mm'])<=PARITY_ATOL
        np.testing.assert_allclose(o['default']['controls'],py['controls'],atol=PARITY_ATOL,rtol=0)
    assert maxerr<=PARITY_ATOL
