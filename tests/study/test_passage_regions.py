import copy,json,shutil,subprocess
from pathlib import Path
import numpy as np
import pytest
from turboblade import blade_core as core
from turboblade import hydraulics
from turboblade import manufacturing
from turboblade import passage_regions as pr
from turboblade import runner_cone as rc
from turboblade import service
from study import planning
from study.models import ProjectInput

ROOT=Path(__file__).resolve().parents[2]
# Values computed with the 0.3.1 sources (git HEAD before the cone and the regions): [design_id,
# geometry_id, project_id with the generator environment fixed to {'fixed':'env'}]. They must never change.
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
PARITY_ATOL=1e-9  # mm, the addendum's region parity tolerance
SIDES=[(e,w) for e in pr.ENDS for w in pr.WALLS]

def with_regions(name='axial_pump'):
    d=core.preset(name);d['passage_regions']=pr.default(core.normalize(d));return d

def gid(d):return planning.identities(d,{},{},'blade',FIXED_ENV)['geometry_id']

def test_recorded_presets_cover_all_seeds():
    assert set(PRESET_IDS)==set(core.PRESETS)

@pytest.mark.parametrize('name',sorted(PRESET_IDS))
def test_region_free_ids_unchanged(name,monkeypatch):
    did,geo,pid=PRESET_IDS[name]
    d=core.preset(name)
    assert pr.KEY not in d and pr.KEY not in core.normalize(d)
    assert core.design_hash(d)==did and core.validate(d)['design_id']==did
    assert gid(d)==geo
    monkeypatch.setattr(planning,'environment',lambda:dict(FIXED_ENV))
    doc=planning.project_document(ProjectInput(name='TEST ONLY - id check',description='',design=d))
    assert doc['project_id']==pid

def _old_envelope_ends(d):
    """The 0.3.1 make_envelope end formula, kept here verbatim as the reference."""
    import cadquery as cq
    def points(k):return [cq.Vector(float(r),0,float(z)) for z,r in core.mer_curve(d[k],np.linspace(0,1,81),d['meridional_types'][k])]
    h=points('hub');s=points('shroud')
    hin=h[0]-(h[1]-h[0]).normalized()*d['extensions'][0];sin=s[0]-(s[1]-s[0]).normalized()*d['extensions'][0]
    hout=h[-1]+(h[-1]-h[-2]).normalized()*d['extensions'][1];sout=s[-1]+(s[-1]-s[-2]).normalized()*d['extensions'][1]
    return {('inlet','hub'):(h[0],hin),('inlet','shroud'):(s[0],sin),('outlet','hub'):(h[-1],hout),('outlet','shroud'):(s[-1],sout)}

@pytest.mark.parametrize('name',sorted(PRESET_IDS))
@pytest.mark.parametrize('ext',[None,[7.25,33.5]])
def test_absent_key_gives_exact_envelope_inputs(name,ext):
    pytest.importorskip('cadquery')
    d=core.preset(name)
    if ext:d['extensions']=ext
    d=core.normalize(d);ref=_old_envelope_ends(d);got=pr.envelope_inputs(d)
    for e,w in SIDES:
        side=got[e][w];assert side['kind']=='line'
        for p,v in zip(side['points'],ref[e,w]):assert p==[v.z,v.x] and v.y==0  # exact, not approximate

@pytest.mark.parametrize('name',sorted(PRESET_IDS))
def test_default_regions_valid_and_ids(name):
    d=with_regions(name);r=core.validate(d)
    assert r['status']=='PASS_SCREEN' and r['design_id']!=PRESET_IDS[name][0]
    assert core.normalize(core.normalize(d))==core.normalize(d)
    # Present regions replace the extensions as shape: changing extensions keeps the geometry_id.
    e=copy.deepcopy(d);e['extensions']=[20.,30.]
    assert gid(e)==gid(d) and core.design_hash(e)!=core.design_hash(d)
    inp=pr.envelope_inputs(core.normalize(d))
    assert all(inp[a][b]['kind']=='bezier' for a,b in SIDES)

def _side(end,wall,**kw):
    def f(d):d['passage_regions'][end][wall].update(kw)
    return f
def _not_object(d):d['passage_regions']=[1]
def _extra_end(d):d['passage_regions']['middle']={}
def _missing_wall(d):del d['passage_regions']['outlet']['shroud']
def _extra_side_field(d):d['passage_regions']['outlet']['hub']['corner']=[60.,30.]
def _near_axis(d):
    d['hub']=[[0.,30.],[20.,30.],[40.,10.],[45.,5.]]
    d['passage_regions']['outlet']['hub']={'tangent_mm':20.,'controls':[[100.,5.]]}
def _self_cross(d):
    g=d['passage_regions']
    g['inlet']['shroud']={'tangent_mm':6.,'controls':[[-12.,300.]]}
    g['outlet']['hub']={'tangent_mm':7.5,'controls':[[-100.,200.]]}
    g['outlet']['shroud']={'tangent_mm':7.5,'controls':[[-100.,190.]]}

REJECT=[  # (id, preset, mutation on a design with default regions, message fragment)
 ('not_object','axial_pump',_not_object,'fields must be exactly inlet and outlet'),
 ('extra_end','axial_pump',_extra_end,'fields must be exactly inlet and outlet'),
 ('missing_wall','axial_pump',_missing_wall,'outlet: fields must be exactly hub and shroud'),
 ('extra_side_field','axial_pump',_extra_side_field,'outlet hub side: fields must be exactly tangent_mm and controls'),
 ('no_controls','axial_pump',_side('outlet','hub',controls=[]),'controls must be 1..8'),
 ('nine_controls','axial_pump',_side('outlet','hub',controls=[[50.+i,30.] for i in range(9)]),'controls must be 1..8'),
 ('control_shape','axial_pump',_side('outlet','hub',controls=[[60.,30.,1.]]),'controls must be 1..8'),
 ('control_bool','axial_pump',_side('inlet','shroud',controls=[[-12.,True]]),'inlet shroud side: controls must be 1..8'),
 ('control_big','axial_pump',_side('outlet','hub',controls=[[20000.,30.]]),'controls must be 1..8'),
 ('control_r_low','axial_pump',_side('outlet','hub',controls=[[60.,1.5]]),'control radii must be at least 2 mm'),
 ('tangent_low','axial_pump',_side('outlet','hub',tangent_mm=.4),'tangent_mm must be a number in 0.5..3000 mm'),
 ('tangent_high','axial_pump',_side('outlet','hub',tangent_mm=3001.),'tangent_mm must be a number in 0.5..3000 mm'),
 ('tangent_bool','axial_pump',_side('outlet','hub',tangent_mm=True),'tangent_mm must be a number in 0.5..3000 mm'),
 ('hook','axial_pump',_side('outlet','hub',tangent_mm=20.),'outlet hub side: the side must advance away'),
 ('backwards','axial_pump',_side('outlet','shroud',controls=[[40.,65.]]),'outlet shroud side: the side must advance away'),
 ('near_axis','axial_pump',_near_axis,'outlet hub side: the side must keep r >= 2 mm'),
 ('gap','axial_pump',_side('outlet','hub',controls=[[60.,64.8]]),'outlet: hub and shroud sides come closer than 0.5 mm'),
 ('fold','axial_pump',_side('outlet','hub',controls=[[75.,70.]]),'outlet: the region map folds or degenerates'),
 ('self_intersection','radial_pump',_self_cross,'the closed meridional profile intersects itself'),
]

@pytest.mark.parametrize('case',REJECT,ids=[c[0] for c in REJECT])
def test_each_rule_rejects(case):
    _,name,mutate,fragment=case
    d=with_regions(name);mutate(d)
    with pytest.raises(core.DesignError,match='Passage regions: .*'+fragment.replace('(','\\(').replace('.','\\.')):core.validate(d)

def test_tool_rules_are_labelled():
    for i in ('hook','near_axis'):
        _,name,mutate,_f=next(c for c in REJECT if c[0]==i)
        d=with_regions(name);mutate(d)
        with pytest.raises(core.DesignError,match='tool rule'):core.validate(d)

def test_nonfinite_rejected():
    d=with_regions();d['passage_regions']['inlet']['hub']['controls']=[[float('nan'),30.]]
    with pytest.raises(core.DesignError,match='controls must be 1..8'):core.validate(d)

@pytest.mark.parametrize('name',['axial_pump','radial_pump','radial_turbine','mixed_turbine','manufacturing_turbine'])
def test_curved_multi_control_side_valid(name):
    d=with_regions(name);d=core.normalize(d)
    p0,t=pr.wall_end(d,'hub','outlet');n=np.array([-t[1],t[0]])
    # Two controls: a gentle S beside the tangent line, still advancing along it.
    if np.sum(n*(np.asarray(pr.wall_end(d,'shroud','outlet')[0])-p0))>0:n=-n
    d['passage_regions']['outlet']['hub']={'tangent_mm':4.,'controls':[(p0+8*t+1.5*n).tolist(),(p0+14*t+2*n).tolist()]}
    assert core.validate(d)['status']=='PASS_SCREEN'

@pytest.mark.parametrize('name',sorted(PRESET_IDS))
def test_sides_join_walls_g1(name):
    d=core.normalize(with_regions(name))
    d['passage_regions']['outlet']['shroud']['controls'].insert(0,(np.asarray(d['passage_regions']['outlet']['shroud']['controls'][0])*.5
        +np.asarray(pr.wall_end(d,'shroud','outlet')[0])*.5).tolist())
    for e,w in SIDES:
        k=d['meridional_types'][w];u=np.array([0. if e=='inlet' else 1.])
        end=core.mer_curve(d[w],u,k)[0];tan=core.mer_curve(d[w],u,k,True)[0]
        q=pr.sample(d,e,w);dq=pr.sample(d,e,w,derivative=True);side=d['passage_regions'][e][w]
        assert np.array_equal(q[0],end)  # position continuity, exact
        np.testing.assert_allclose(q[-1],side['controls'][-1],atol=1e-12)  # the last control is the side end
        a=pr.SIGN[e]*dq[0]/np.linalg.norm(dq[0]);b=tan/np.linalg.norm(tan)
        assert abs(a[0]*b[1]-a[1]*b[0])<1e-12 and a@b>0  # tangent direction continuity (G1)
        assert np.linalg.norm(dq[0])==pytest.approx(side['tangent_mm']*(len(side['controls'])+1))

@pytest.mark.parametrize('name',sorted(PRESET_IDS))
def test_default_sides_are_straight(name):
    d=core.normalize(with_regions(name))
    for e,w in SIDES:
        q=pr.sample(d,e,w);c=q-q[0];ch=c[-1]/np.linalg.norm(c[-1])
        assert np.max(np.abs(c[:,0]*ch[1]-c[:,1]*ch[0]))<1e-9
        assert np.linalg.norm(c[-1])==pytest.approx(d['extensions'][0 if e=='inlet' else 1])

def test_regions_do_not_change_blades_or_hydraulics():
    base=core.preset('radial_turbine');base['design_point']['enabled']=True
    d=copy.deepcopy(base);d['passage_regions']=pr.default(core.normalize(base))
    a=core.sample(base);b=core.sample(d)
    for k in a:np.testing.assert_array_equal(a[k],b[k])
    assert hydraulics.calculate(base)==hydraulics.calculate(d)

def test_patch_add_change_remove():
    made=service.create_design('axial_pump');did=made['design_id']
    assert did==PRESET_IDS['axial_pump'][0]
    g=pr.default(made['design'])
    added=service.patch_design(did,[{'path':'/passage_regions','value':g}])
    assert added['design']['passage_regions']==g and added['design_id']!=did
    changed=service.patch_design(added['design_id'],[{'path':'/passage_regions/outlet/hub/controls/0','value':[58.,31.]},
                                                     {'path':'/passage_regions/inlet/shroud/tangent_mm','value':3.0}])
    assert changed['design']['passage_regions']['outlet']['hub']['controls']==[[58.,31.]]
    assert changed['design']['passage_regions']['inlet']['shroud']['tangent_mm']==3.0 and changed['design_id']!=added['design_id']
    removed=service.patch_design(changed['design_id'],[{'path':'/passage_regions','value':None}])
    assert pr.KEY not in removed['design'] and removed['design_id']==did
    with pytest.raises(core.DesignError,match='Passage regions'):
        service.patch_design(did,[{'path':'/passage_regions','value':{'inlet':g['inlet']}}])
    with pytest.raises(core.DesignError,match='Invalid patch path'):
        service.patch_design(did,[{'path':'/passage_regions/inlet','value':g['inlet']}])

def test_compare_one_sided():
    a=service.create_design('axial_pump')
    b=service.patch_design(a['design_id'],[{'path':'/passage_regions','value':pr.default(a['design'])}])
    r=service.compare_designs(a['design_id'],b['design_id'])
    assert list(r['changed_fields'])==['passage_regions'] and r['changed_fields']['passage_regions']['before'] is None
    r=service.compare_designs(b['design_id'],a['design_id'])
    assert r['changed_fields']['passage_regions']['after'] is None

def _cone_and_regions(name='radial_turbine'):
    d=core.preset(name);n=core.normalize(d)
    d['passage_regions']=pr.default(n);d['runner_cone']=rc.default(n);return d

def test_cone_takes_over_hub_outlet():
    d=_cone_and_regions();assert core.validate(d)['status']=='PASS_SCREEN'
    nd=core.normalize(d)
    inp=pr.envelope_inputs(nd)
    assert inp['outlet']['hub']=={'kind':'runner_cone'} and inp['outlet']['shroud']['kind']=='bezier'
    # The outlet hub side is kept but is not shape while the cone is on.
    moved=copy.deepcopy(d);moved['passage_regions']['outlet']['hub']['controls']=[[-12.,23.]]
    assert core.validate(moved)['design_id']!=core.design_hash(d) and gid(moved)==gid(d)
    off=copy.deepcopy(d);off['runner_cone']['enabled']=False;off_moved=copy.deepcopy(moved);off_moved['runner_cone']['enabled']=False
    assert gid(off)!=gid(off_moved)
    assert pr.envelope_inputs(core.normalize(off))['outlet']['hub']['kind']=='bezier'
    # It is still checked, so switching the cone off cannot fail later.
    bad=copy.deepcopy(d);bad['passage_regions']['outlet']['hub']['tangent_mm']=40.
    with pytest.raises(core.DesignError,match='Passage regions: outlet hub side'):core.validate(bad)

def test_cone_reads_region_outlet_shroud_side():
    d=_cone_and_regions()
    # The cone screen uses the region's outlet shroud side and its end as the outlet plane.
    short=copy.deepcopy(d);short['passage_regions']['outlet']['shroud']={'tangent_mm':2.,'controls':[[-5.,40.]]}
    with pytest.raises(core.DesignError,match='Runner cone: .*before the outlet plane'):core.validate(short)
    straight=copy.deepcopy(d);del straight['passage_regions']
    assert core.validate(straight)['status']=='PASS_SCREEN'
    nd=core.normalize(d);_,sout=rc.shroud_outlet(nd)
    assert np.array_equal(sout,pr.sample(nd,'outlet','shroud')[-1])
    long=copy.deepcopy(d);long['passage_regions']['outlet']['shroud']['controls']=[[-40.,40.]];long['passage_regions']['outlet']['shroud']['tangent_mm']=10.
    assert rc.default(core.normalize(long))['controls'][0][0]<rc.default(nd)['controls'][0][0]

def test_cad_gates():
    # Regions have CAD now (test_meridional_cad.py); only the cone keeps its fluid_sector refusal.
    c=_cone_and_regions()
    with pytest.raises(core.DesignError,match='full 360 degrees only'):core.make_cad(c,'fluid_sector')

def test_stock_moves_region_sides_with_walls():
    d=core.normalize(with_regions('axial_pump'))
    w=manufacturing._stock_design(d)
    for e,i in (('inlet',0),('outlet',-1)):
        for k in pr.WALLS:
            shift=np.asarray(w[k][i])-np.asarray(d[k])[i]  # bezier ends are the first/last control points
            np.testing.assert_allclose(np.asarray(w['passage_regions'][e][k]['controls'])-d['passage_regions'][e][k]['controls'],[shift],atol=1e-12)
    assert core.normalize(w)['passage_regions']

def test_build_sources_include_regions():
    assert 'passage_regions.py' in planning.environment()['geometry_sources']

def test_python_js_parity(tmp_path):
    node=shutil.which('node')
    if node is None:pytest.skip('Node.js is not installed')
    good=[with_regions(n) for n in sorted(core.PRESETS)]
    curved=with_regions('radial_turbine');curved['passage_regions']['inlet']['shroud']={'tangent_mm':5.,'controls':[[38.,95.],[33.,104.],[30.,110.]]}
    good.append(curved)
    lin=core.preset('axial_pump');lin['meridional_types']['hub']='linear';lin['meridional_types']['shroud']='spline'
    lin['passage_regions']=pr.default(core.normalize(lin));good.append(lin)
    good.append(_cone_and_regions())
    bad=[]
    for _,name,mutate,_frag in REJECT:
        d=with_regions(name);mutate(d);bad.append(d)
    designs=good+bad+[core.preset(n) for n in sorted(core.PRESETS)]
    f=tmp_path/'region_cases.json';f.write_text(json.dumps(designs))
    out=json.loads(subprocess.run([node,str(ROOT/'tests'/'regions_parity.js'),str(f)],capture_output=True,text=True,check=True,timeout=120).stdout)
    maxerr=0.
    for d,o in zip(good,out):
        assert core.validate(d)['status']=='PASS_SCREEN'
        assert o['valid'] is True and o['regions_valid'] is True,o.get('error')
        nd=core.normalize(d)
        for e,w in SIDES:
            for key,py in (('samples',pr.sample(nd,e,w)),('derivative',pr.sample(nd,e,w,derivative=True))):
                js=np.asarray(o['sides'][e+'_'+w][key]);assert js.shape==(81,2)
                maxerr=max(maxerr,float(np.max(np.abs(py-js))));np.testing.assert_allclose(js,py,atol=PARITY_ATOL,rtol=0)
    for d,o in zip(bad,out[len(good):]):
        with pytest.raises(core.DesignError) as exc:core.validate(d)
        assert o['regions_valid'] is False and o['regions_error']==str(exc.value)
    for d,o in zip(designs,out):
        base=copy.deepcopy(d);base.pop('passage_regions',None);base.pop('runner_cone',None)
        py=pr.default(core.normalize(base))
        for e,w in SIDES:
            assert abs(o['default'][e][w]['tangent_mm']-py[e][w]['tangent_mm'])<=PARITY_ATOL
            np.testing.assert_allclose(o['default'][e][w]['controls'],py[e][w]['controls'],atol=PARITY_ATOL,rtol=0)
    assert maxerr<=PARITY_ATOL
