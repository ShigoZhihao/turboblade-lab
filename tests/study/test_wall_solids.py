"""Hub solid and shroud solid designed by the user (wall_solids.py): data, checks, start shapes. No CAD."""
import copy
import numpy as np
import pytest
from turboblade import blade_core as core
from turboblade import passage_regions as pr
from turboblade import runner_cone as rc
from turboblade import wall_solids as ws
from solid_fixture import with_solids
from test_runner_cone import PRESET_IDS

PRESETS=sorted(core.PRESETS)
WALL_TYPES=[('bezier','bezier'),('spline','spline'),('linear','linear'),('linear','spline')]

def msg(body,i):
    """Exact refusal texts of the plan, section 1.3."""
    side={'Hub solid':'hub side of the hub wall','Shroud solid':'outer side of the shroud wall'}[body]
    return body+': '+{
        1:'fields must be exactly enabled, inlet_t, outlet_t, segments',
        2:'enabled must be true or false',
        3:'inlet_t must be a number in -1..0 (-1 = inlet region end, 0 = wall inlet end)',
        4:'outlet_t must be a number in 1..2 (1 = wall outlet end, 2 = outlet region end)',
        5:'segments must be 2..24 lists of [z,r] points; each segment but the last has 1..8 points and ends at its corner; '
          'the last has 0..7 points and ends at the inlet anchor',
        6:'coordinates must be finite numbers with |value| <= 10000 mm',
        7:'the profile must keep r >= 0.5 mm (open shaft bore; tool rule)',
        8:'the profile intersects itself',
        9:'the profile enters the flow passage; keep its points on the '+side}[i]

def refused(d,text):
    with pytest.raises(core.DesignError) as e:core.normalize(d)
    assert str(e.value)==text

def hub_design(name='radial_turbine'):
    d=core.preset(name);d['hub_solid']=ws.default(d,'hub');return d

def axial_points():
    """Outlet and inlet anchor points of the axial_pump walls (straight extensions)."""
    d=core.normalize(core.preset('axial_pump'))
    return d,ws.path_point(d,'hub',2.),ws.path_point(d,'shroud',2.),ws.path_point(d,'hub',-1.)

@pytest.mark.parametrize('name',PRESETS)
def test_absent_keys_keep_the_preset_ids(name):
    d=core.preset(name);n=core.normalize(d)
    assert not set(ws.KEYS)&set(n) and core.design_hash(d)==PRESET_IDS[name][0]

def test_old_runner_solid_key_is_refused_with_the_migration_text():
    d=core.preset('radial_pump');d['runner_solid']={}
    refused(d,core.RUNNER_SOLID_REFUSAL)
    assert core.RUNNER_SOLID_REFUSAL==('Design key runner_solid is no longer supported: the tool does not estimate the hub and '
        'shroud solids. Remove runner_solid from the design, then turn on Hub solid (and Shroud solid) in the Meridional step.')
    assert 'runner_solid' not in core.OPTIONAL_KEYS and set(ws.KEYS)<=core.OPTIONAL_KEYS

@pytest.mark.parametrize('name',PRESETS)
@pytest.mark.parametrize('variant',['plain','regions','cone'])
def test_start_shapes_pass_validation(name,variant):
    d=core.preset(name)
    if variant=='regions':d['passage_regions']=pr.default(core.normalize(d))
    if variant=='cone':
        d['runner_cone']=rc.default(d) if abs(rc.hub_end(core.normalize(d))[1][0])>=rc.MIN_TZ else None
        if d['runner_cone'] is None:pytest.skip('the hub outlet is not axial: no cone')
        try:core.normalize(d)
        except core.DesignError:pytest.skip('the cone start shape does not fit this preset')
    s=with_solids(d,hub=True,shroud=True);n=core.normalize(s)
    assert n['hub_solid']==s['hub_solid'] and n['shroud_solid']==s['shroud_solid']
    assert n['hub_solid']['inlet_t']==-1 and n['hub_solid']['outlet_t']==(1. if variant=='cone' else 2.)
    assert n['shroud_solid']['inlet_t']==-1 and n['shroud_solid']['outlet_t']==2
    assert n['hub_solid']['segments'][-1]==[] and n['shroud_solid']['segments'][-1]==[]
    # The bore is the smallest radius of the hub profile: 0.3 x the smallest path radius, parallel to the axis.
    P=ws.path_samples(n,'hub',*ws.anchors(n,'hub_solid'))
    assert ws.profile(n,'hub_solid')[:,1].min()==pytest.approx(ws.START_BORE_FRACTION*P[:,1].min(),abs=1e-12)

@pytest.mark.parametrize('kinds',WALL_TYPES)
@pytest.mark.parametrize('name',['radial_pump','axial_pump','mixed_turbine'])
def test_start_shapes_on_spline_and_linear_walls(name,kinds):
    d=core.preset(name);d['meridional_types']['hub'],d['meridional_types']['shroud']=kinds
    core.normalize(with_solids(d,hub=True,shroud=True))

def test_shroud_start_shape_refuses_when_the_ring_folds(monkeypatch):
    monkeypatch.setattr(ws,'START_THICKNESS_MM',60.)
    with pytest.raises(core.DesignError) as e:ws.default(core.preset('radial_pump'),'shroud')
    assert str(e.value)==ws.SHROUD_START_REFUSAL==('Shroud solid: no start shape fits this shroud curve (the constant-thickness '
        'ring folds); use a smoother shroud curve or load a design with your own shroud_solid points')

def test_with_solids_auto_follows_the_shroud_gap():
    d=core.preset('radial_pump');d['manufacturing']['clearance']['shroud_mm']=0.
    assert 'shroud_solid' in with_solids(d)
    d['manufacturing']['clearance']['shroud_mm']=.3
    s=with_solids(d);assert 'hub_solid' in s and 'shroud_solid' not in s

@pytest.mark.parametrize('i,change',[
    (1,lambda g:g.update(extra=1)),(1,lambda g:g.pop('enabled')),
    (2,lambda g:g.update(enabled='yes')),(2,lambda g:g.update(enabled=1)),
    (3,lambda g:g.update(inlet_t=.5)),(3,lambda g:g.update(inlet_t=True)),(3,lambda g:g.update(inlet_t=float('nan'))),
    (4,lambda g:g.update(outlet_t=.5)),(4,lambda g:g.update(outlet_t=2.5)),(4,lambda g:g.update(outlet_t='2')),
    (5,lambda g:g.update(segments=[[]])),(5,lambda g:g.update(segments=[[[1.,2.]]])),
    (5,lambda g:g['segments'].insert(0,[[1.,2.]]*9)),(5,lambda g:g['segments'].__setitem__(-1,[[1.,2.]]*8)),
    (5,lambda g:g['segments'].insert(0,[])),(5,lambda g:g['segments'].insert(0,[[1.,2.,3.]])),
    (5,lambda g:g.update(segments=[[[1.,2.]]]*24+[[]])),(5,lambda g:g.update(segments='x')),
    (6,lambda g:g['segments'][0].__setitem__(0,[float('nan'),1.])),(6,lambda g:g['segments'][0].__setitem__(0,[True,1.])),
    (6,lambda g:g['segments'][0].__setitem__(0,[20000.,1.])),
    (7,lambda g:[p.__setitem__(1,.2) for seg in g['segments'] for p in seg if p[1]<min(q[1] for s in g['segments'] for q in s)+1e-9]),
])
def test_structure_and_bore_refusals(i,change):
    d=hub_design();change(d['hub_solid']);refused(d,msg('Hub solid',i))

def test_disabled_key_is_checked_too():
    d=hub_design();d['hub_solid']['enabled']=False;n=core.normalize(d)
    assert not ws.geometric(n,'hub_solid') and n['hub_solid']['enabled'] is False
    d['hub_solid']['inlet_t']=-2.;refused(d,msg('Hub solid',3))

def test_disabled_key_does_not_block_a_wall_edit():
    # Hub solid on, then off; a hub wall edit puts the stored profile in the passage. Off: accepted. On: refused.
    d=hub_design('axial_pump');core.normalize(d)
    d['hub_solid']['enabled']=False;core.normalize(d)
    # Hub r 30 -> 5 mm: the stored bore corners (r 9) now lie in the passage.
    d['hub']=[[p[0],p[1]-25.] for p in d['hub']];n=core.normalize(d)
    assert n['hub_solid']['enabled'] is False
    d['hub_solid']['enabled']=True;refused(d,msg('Hub solid',9))

def test_self_intersection_is_refused():
    d,h2,_,h0=axial_points();rb=float(h0[1])*.3
    d=copy.deepcopy(d)
    d['hub_solid']={'enabled':True,'inlet_t':-1.,'outlet_t':2.,
                    'segments':[[[h2[0]+10,rb]],[[h2[0]+10,h2[1]-2]],[[h0[0],rb]],[]]}
    refused(d,msg('Hub solid',8))

def test_profile_that_enters_the_passage_is_refused():
    d,h2,s2,h0=axial_points();rb=float(h0[1])*.3;rm=float(h2[1]+s2[1])/2;z2=float(max(h2[0],s2[0]))
    d=copy.deepcopy(d)
    d['hub_solid']={'enabled':True,'inlet_t':-1.,'outlet_t':2.,
                    'segments':[[[z2+5,rm]],[[z2-5,rm]],[[z2+8,rm+1]],[[z2+8,rb]],[[h0[0],rb]],[]]}
    refused(d,msg('Hub solid',9))
    del d['hub_solid'];top=float(np.max(np.asarray(d['shroud'])[:,1]))+10;s0=ws.path_point(d,'shroud',-1.)
    d['shroud_solid']={'enabled':True,'inlet_t':-1.,'outlet_t':2.,
                       'segments':[[[z2+5,rm]],[[z2-5,rm]],[[z2+8,rm-1]],[[z2+8,top]],[[s0[0]-5,top]],[]]}
    refused(d,msg('Shroud solid',9))

def test_overlap_is_refused():
    d,h2,s2,h0=axial_points();rb=float(h0[1])*.3;z2=float(max(h2[0],s2[0]))
    d=copy.deepcopy(d);top=float(np.max(np.asarray(d['shroud'])[:,1]))+10;s0=ws.path_point(d,'shroud',-1.)
    d['hub_solid']={'enabled':True,'inlet_t':-1.,'outlet_t':2.,'segments':[[[z2+20,h2[1]]],[[z2+20,rb]],[[h0[0],rb]],[]]}
    core.normalize(d)
    d['shroud_solid']={'enabled':True,'inlet_t':-1.,'outlet_t':2.,
                       'segments':[[[z2+10,s2[1]]],[[z2+10,h2[1]-3]],[[z2+15,h2[1]-3]],[[z2+15,top]],[[s0[0]-5,top]],[]]}
    refused(d,'Hub solid and shroud solid overlap')
    del d['hub_solid'];core.normalize(d)

def test_anchors_without_regions_follow_the_straight_extensions():
    d=core.normalize(core.preset('radial_pump'))
    for wall in ('hub','shroud'):
        assert np.allclose(ws.path_point(d,wall,-1.),pr.straight_end(d,'inlet',wall)[1],atol=1e-12)
        assert np.allclose(ws.path_point(d,wall,2.),pr.straight_end(d,'outlet',wall)[1],atol=1e-12)
        assert np.allclose(ws.path_point(d,wall,0.),d[wall][0]) and np.allclose(ws.path_point(d,wall,1.),d[wall][-1])
        a,b=pr.straight_end(d,'inlet',wall)
        assert np.allclose(ws.path_point(d,wall,-.25),a+.25*(b-a),atol=1e-12)

def test_anchors_with_regions_follow_the_region_sides():
    d=core.preset('radial_pump');d['passage_regions']=pr.default(core.normalize(d));n=core.normalize(d)
    for wall in ('hub','shroud'):
        assert np.allclose(ws.path_point(n,wall,-1.),n['passage_regions']['inlet'][wall]['controls'][-1],atol=1e-12)
        assert np.allclose(ws.path_point(n,wall,2.),n['passage_regions']['outlet'][wall]['controls'][-1],atol=1e-12)
        assert np.allclose(ws.path_point(n,wall,1.5),pr.sample(n,'outlet',wall,3)[1],atol=1e-12)
        assert np.allclose(ws.path_point(n,wall,-.5),pr.sample(n,'inlet',wall,3)[1],atol=1e-12)
    # A partial anchor builds a valid profile that starts on the region side.
    d=with_solids(d,hub=True,shroud=False);d['hub_solid']['inlet_t']=-.5;n=core.normalize(d)
    assert np.allclose(ws.chain_samples(n,'hub_solid')[-1],ws.path_point(n,'hub',-.5))

def test_cone_forces_the_hub_outlet_anchor_and_the_stored_value_is_checked():
    d=core.preset('radial_turbine');d['runner_cone']=rc.default(d);d=with_solids(d,hub=True,shroud=False)
    assert d['hub_solid']['outlet_t']==1.
    d['hub_solid']['outlet_t']=2.;n=core.normalize(d)
    assert ws.anchors(n,'hub_solid')==(-1.,1.)
    assert np.allclose(ws.chain_samples(n,'hub_solid')[0],rc.hub_end(n)[0])
    off=copy.deepcopy(d);off['runner_cone']['enabled']=False;n=core.normalize(off)
    assert ws.anchors(n,'hub_solid')==(-1.,2.)
    d['hub_solid']['outlet_t']=2.5;refused(d,msg('Hub solid',4))

def test_apply_patch_adds_and_removes_the_keys():
    base=core.preset('axial_pump');did=core.design_hash(base);s=with_solids(base,hub=True,shroud=True)
    added=core.apply_patch(base,[{'path':'/hub_solid','value':s['hub_solid']},{'path':'/shroud_solid','value':s['shroud_solid']}])
    assert added['hub_solid']==s['hub_solid'] and core.design_hash(added)!=did
    moved=core.apply_patch(added,[{'path':'/hub_solid/inlet_t','value':-.5}])
    assert moved['hub_solid']['inlet_t']==-.5
    removed=core.apply_patch(moved,[{'path':'/hub_solid','value':None},{'path':'/shroud_solid','value':None}])
    assert not set(ws.KEYS)&set(removed) and core.design_hash(removed)==did
