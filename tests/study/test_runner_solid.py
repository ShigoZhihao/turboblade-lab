import pytest
from turboblade import blade_core as core
from turboblade import runner_cone as rc
from turboblade import runner_solid as rs
from turboblade import wall_solids as ws
from solid_fixture import with_solids

# design_id of each preset at the 0.3.1 sources (same values as test_runner_cone.PRESET_IDS). Must never change.
PRESET_DESIGN_IDS={
 'radial_pump':'0f2b18b32905daf069095d9bb7f7fc61c4a3f203539dcc43ecca3ee43d9497a2',
 'mixed_flow':'6f0055dd1e9ba173f87a471eadbbdf5bbe2e9213704e3271e05e26cdfc6754cb',
 'axial_turbine':'198e14f71ded5b6150193d39d036b26affa90e93ab50a5d62df7a0962f1f5829',
 'radial_turbine':'8a93157f115bdbfddf801c2f0465c24a90ddee2a0bdb33aff5903360d217a6d4',
 'mixed_turbine':'b3215c88677fa982e3a73117b3c7d786f575731982858b609426e4e16745fc81',
 'axial_pump':'9917e2a7fdfb12039abcba339aba1df128a462341d45aac96177de8cdc10e034',
 'manufacturing_turbine':'e12d4ce4b1ccc08aa5088c2c783f858ef572d8b4741bd830c1693e212fc3d4e8',
 'francis_turbine':'b83a31a75bc49b8c3e6f7481d5ede0f340c6158fff10a605d1b7155cdb4c1fa9',
 'propeller_turbine':'21cb185f88fe3d0aea2fff13d5e565c3e766f3ddf652934874ed252b21adb09b',
 'axial_fan':'526c36bb0e89775d291fd0dcb8d7581574d9446091f174a18ac21b1ecacae23b',
 'inducer':'abee63eb1ca27ee54748416675b520628c7c46d5e81f3a010ae2220b9d29f39b',
 'centrifugal_compressor':'66615d9ece541d0e7e6841ca46e7fe5af001220ad5bb6a79c876545964252206',
}
# Hub body volumes (runner_solid.volume, mm^3) of the estimated default hub body (bore 0.3 x smallest hub radius,
# 5 mm back plate, both regions) that the tool built before the user-designed hub solid. Measured with the earlier
# runner_solid.make_hub_body on these sources. The hub start shape is the same polygon, so its body must match.
HEAD_HUB_VOLUME={
 'axial_pump':185253.4361569622,
 'axial_turbine':185253.4361569622,
 'manufacturing_turbine':163284.27817032955,
 'mixed_flow':386984.4423429907,
 'mixed_turbine':364840.19962035754,
 'radial_pump':412182.80424237717,
 'radial_turbine':406472.26539594424,
 'axial_turbine-cone':146658.97037530856,
}
HUB_VOLUME_REL=1e-9
# V(runner) = V(W) - V(fluid), relative. The kernel builds a nearly axial outlet line of the envelope as a cylinder and
# keeps the misfit as an edge tolerance (up to 5e-4 mm). This leaves V(envelope) uncertain by up to 4.5e-6 of the runner
# volume (centrifugal_compressor: 2.4 mm3; measured identity 1.13e-6). A real loss (a blade, part of a passage) is 1e-2 or more.
IDENTITY_TOL=1e-5
OVERLAP_TOL=1e-6    # V(runner n fluid) / V(runner)

def test_presets_covered():
    assert set(PRESET_DESIGN_IDS)==set(core.PRESETS)

@pytest.mark.parametrize('name',sorted(PRESET_DESIGN_IDS))
def test_absent_keys_keep_design_id(name):
    d=core.preset(name)
    assert not set(ws.KEYS)&set(core.normalize(d))
    assert core.design_hash(d)==PRESET_DESIGN_IDS[name]

def test_no_estimate_left():
    for name in ('DEFAULT_EXTENT','EXTENT_FIELDS','settings','hub_profile','band_profile','make_hub_body','make_band_body',
                 'extended_wall','DEFAULT_BORE_FRACTION','LINEAR_FOLD'):
        assert not hasattr(rs,name),name

def test_hub_solid_refusal_without_cad():
    d=core.preset('radial_pump')
    with pytest.raises(core.DesignError) as exc:rs.check(d)
    assert str(exc.value)==rs.HUB_SOLID_REFUSAL
    off=with_solids(d);off['hub_solid']['enabled']=False
    with pytest.raises(core.DesignError) as exc:rs.check(off)
    assert str(exc.value)==rs.HUB_SOLID_REFUSAL
    s=rs.check(with_solids(d))
    assert s['hub'] and s['shroud'] and not s['cone'] and s['min_r_mm']==pytest.approx(6.55,abs=.01)
    assert rs.check(with_solids(d,shroud=False))['shroud'] is False   # open runner: no shroud body

def test_hub_solid_refusal_same_text_everywhere(tmp_path,monkeypatch):
    import mcp_server
    from turboblade import manufacturing as mf, service
    d=core.preset('radial_pump')
    for choice in ('periodic_solid','periodic_both','full_solid','full_both'):
        with pytest.raises(core.DesignError) as exc:mf.make_export_bodies(d,choice)
        assert str(exc.value)==rs.HUB_SOLID_REFUSAL
    with pytest.raises(core.DesignError) as exc:service.export_preview('full_solid',design=d)
    assert str(exc.value)==rs.HUB_SOLID_REFUSAL
    monkeypatch.setattr(service,'WORKSPACE',tmp_path)
    did=service.save_design(d)['design_id']
    with pytest.raises(core.DesignError) as exc:mcp_server.call_tool('export_preview',{'choice':'full_both','design_id':did})
    assert str(exc.value)==rs.HUB_SOLID_REFUSAL
    with pytest.raises(core.DesignError) as exc:mcp_server.dispatch('blade_export',{'design_id':did,'kind':'full_solid'})
    assert str(exc.value)==rs.HUB_SOLID_REFUSAL

def test_hub_gap_refusal():
    d=with_solids(core.preset('radial_pump'));d['manufacturing']['clearance']['hub_mm']=.5
    with pytest.raises(core.DesignError) as exc:rs.check(d)
    assert str(exc.value)==rs.HUB_GAP_REFUSAL

def test_shroud_gap_refusal():
    d=with_solids(core.preset('radial_pump'),shroud=True);d['manufacturing']['clearance']['shroud_mm']=.5
    with pytest.raises(core.DesignError) as exc:rs.check(d)
    assert str(exc.value)==rs.SHROUD_GAP_REFUSAL
    d['shroud_solid']['enabled']=False
    assert rs.check(d)['shroud'] is False

def test_wall_path_matches_the_envelope_path():
    d=core.normalize(core.preset('radial_pump'))
    assert rs.wall_path(d,'hub').shape==ws.path_samples(d,'hub',-1.,2.).shape
    c=core.preset('axial_turbine');c['runner_cone']=rc.default(c);c=core.normalize(c)
    assert rs.wall_path(c,'hub')[-1]==pytest.approx(ws.path_point(c,'hub',1.))

def _cone(name):
    d=core.preset(name);d['runner_cone']=rc.default(d);return d

@pytest.mark.cad
@pytest.mark.parametrize('case',sorted(HEAD_HUB_VOLUME))
def test_hub_start_shape_volume_equals_the_old_default(case):
    name,_,v=case.partition('-')
    d=_cone(name) if v=='cone' else core.preset(name)
    body=rs.make_body(with_solids(d,shroud=False),'hub_solid')
    vol=rs.volume(body)
    print('HUBVOL',case,repr(vol),HEAD_HUB_VOLUME[case])
    assert body.isValid() and len(body.Solids())==1
    assert abs(vol-HEAD_HUB_VOLUME[case])/HEAD_HUB_VOLUME[case]<HUB_VOLUME_REL

def _partial(name,inlet_t=None,outlet_t=None):
    """Hub start shape with an anchor in the middle of a region side: the last chain segment then runs straight from
    the bore corner to the moved anchor."""
    d=with_solids(core.preset(name),shroud=False)
    if inlet_t is not None:d['hub_solid']['inlet_t']=inlet_t
    if outlet_t is not None:d['hub_solid']['outlet_t']=outlet_t
    return d

CASES=[(n,None) for n in sorted(PRESET_DESIGN_IDS)]+[
    ('axial_turbine','cone'),('radial_pump','open'),('radial_pump','tip_gap'),('radial_pump','inlet_half')]

def variant(name,v):
    if v=='cone':return with_solids(_cone(name))
    if v=='open':return with_solids(core.preset(name),shroud=False)
    if v=='tip_gap':
        d=core.preset(name);d['manufacturing']['clearance']['shroud_mm']=.5;return with_solids(d)
    if v=='inlet_half':return _partial(name,inlet_t=-.5)
    d=core.preset(name)
    if name in ('inducer','centrifugal_compressor'):
        # This test builds the fluid without the retry of manufacturing._turned_build. These blades start at the
        # revolve seam, which fails the fluid cut, so the blades are turned by 1/3 pitch first (as the retry does).
        d['stacking']=[x+360./3/d['blade_count'] for x in d['stacking']]
    return with_solids(d)

@pytest.mark.cad
@pytest.mark.parametrize('name,v',CASES,ids=[f'{n}-{v or "default"}' for n,v in CASES])
def test_runner_solid(name,v):
    from turboblade import manufacturing as mf
    d=core.normalize(variant(name,v))
    parts=mf._fluid_domain(d,'fluid',choice=True)
    assert parts[1]['fluid_volume_gate_rel_err']<mf.FLUID_GATE_REL and 'clean_fallback' not in parts[1]
    runner,rep=rs.make_runner(d,parts)
    assert 'clean_fallback' not in rep
    print('RUNNER',name,v,'V_runner %.3f identity %.2e gate %.2e'%(rep['volume_runner_mm3'],rep['identity_rel_err'],parts[1]['fluid_volume_gate_rel_err']))
    assert runner.isValid() and len(runner.Solids())==1
    assert rep['identity_rel_err']<IDENTITY_TOL
    common=sum(rs.volume(s) for s in runner.intersect(parts[0]).Solids())
    assert common<OVERLAP_TOL*rep['volume_runner_mm3']
    # The runner holds blade material, not only revolved walls: more than W minus the envelope.
    assert rep['volume_runner_mm3']>rep['volume_W_mm3']-rs.volume(parts[2])+1.
    shroud='shroud_solid' in d
    assert ('shroud solid' in rep['solid_definition'])==shroud==('shroud_solid' in rep)
    assert ('cone' in rep['solid_definition'])==(v=='cone')
    assert rep['hub_solid']['inlet_t']==(-.5 if v=='inlet_half' else -1.)
    assert rep['hub_solid']['outlet_t']==(1. if v=='cone' else 2.)

@pytest.mark.cad
def test_small_bore_periodic_solid():
    # A bore below 4 mm: the periodic sheets must reach below bore/2, or a ring of hub stays uncut (one piece).
    from turboblade import manufacturing as mf
    d=with_solids(core.preset('radial_pump'))
    rb=min(p[1] for seg in d['hub_solid']['segments'] for p in seg)
    d['hub_solid']['segments']=[[[p[0],1. if p[1]==rb else p[1]] for p in seg] for seg in d['hub_solid']['segments']]
    n=core.normalize(d)
    assert rs.check(n)['min_r_mm']==pytest.approx(1.)
    assert mf.periodic_box(n,core.make_envelope(n))[2]==pytest.approx(.5)
    bodies,rep=mf.make_export_bodies(d,'periodic_solid')
    assert len(bodies)==1 and bodies[0]['shape'].isValid() and len(bodies[0]['shape'].Solids())==1

@pytest.mark.cad
def test_periodic_box_without_hub_solid_uses_the_envelope():
    from turboblade import manufacturing as mf
    d=core.normalize(core.preset('radial_pump'));env=core.make_envelope(d)
    assert mf.periodic_box(d,env)[2]==pytest.approx(2.)

@pytest.mark.cad
@pytest.mark.parametrize('name',['radial_pump','manufacturing_turbine'])
def test_fluid_volume_gate_refuses_a_missing_blade(name):
    # Measured: radial_pump 2.0e-7; manufacturing_turbine (TE bevel, fillets added after the gate) 3.8e-5.
    from turboblade import manufacturing as mf
    d=core.normalize(core.preset(name));env=core.make_envelope(d);Z=d['blade_count']
    b=core.make_blade(d,[.12,.12],0);cut=[b.rotate((0,0,0),(0,0,1),i*360/Z) for i in range(Z)]
    assert mf.fluid_volume_gate(env,[b],Z,env.cut(*cut))<mf.FLUID_GATE_REL/10
    with pytest.raises(core.DesignError,match='Fluid volume gate failed'):mf.fluid_volume_gate(env,[b],Z,env.cut(*cut[:-1]))

def test_clean_fallback_is_reported(caplog):
    from turboblade import manufacturing as mf
    class S:
        def __init__(s,ok,c=None):s.ok,s.c=ok,c
        def isValid(s):return s.ok
        def clean(s):return s.c
    raw=S(True,S(False));seen=[]
    assert mf.clean_valid(raw,seen,'fluid') is raw and seen==['fluid'] and 'uncleaned' in caplog.text
    good=S(True,S(True));seen=[]
    assert mf.clean_valid(good,seen) is good.c and seen==[]

@pytest.mark.cad
def test_open_filleted_runner_periodic_solid():
    # manufacturing_turbine with the hub solid only (open runner, as the page's Hub solid toggle gives it): blades
    # attached at the shroud with fillets and no shroud body. The sector gate must measure the volumes tightly enough:
    # at integration eps 1e-8 the volume of this filleted runner is 44 mm^3 (2.5e-4) too large and its two split
    # pieces do not add up to it (-10 mm^3), which gave a false gate error of 1.24e-4. At eps 1e-10: 4.5e-5.
    from turboblade import manufacturing as mf
    bodies,rep=mf.make_export_bodies(with_solids(core.preset('manufacturing_turbine'),shroud=False),'periodic_solid')
    assert 'shroud solid' not in rep['solid_definition'] and 'fillets' in rep['solid_definition']
    assert len(bodies)==1 and bodies[0]['shape'].isValid() and len(bodies[0]['shape'].Solids())==1
    assert rep['sector_volume_relative_error']['solid']<1e-4
