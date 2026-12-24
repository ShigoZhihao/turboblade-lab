"""Curved periodic sheet (periodic_sheet.py): angle field rules, split of the full fluid, periodicity of the cut.

Default run: field tests for all 7 presets (no kernel) and the full CAD check for radial_pump.
Set TURBOBLADE_PERIODIC_ALL=1 to run the full CAD check for all 7 presets (about 25 s per preset).
"""
import math
import os
import numpy as np
import pytest
from turboblade import blade_core as core
from turboblade import periodic_sheet as ps

PRESETS=sorted(core.PRESETS)
ALL=os.environ.get('TURBOBLADE_PERIODIC_ALL')=='1'
# Tolerances. Area: adaptive surface integration at 1e-9. Boundary: the trim curves of the faces on A and on B are
# separate kernel intersections; their distance is bounded by the edge tolerance (measured up to 4e-4 mm), so
# 1e-3 mm. Interior: B is the rotated image of A, so interior points agree to rounding (measured < 1e-13 mm).
AREA_REL=1e-6
BOUNDARY_MM=1e-3
INTERIOR_MM=1e-6


def _envelope_box(d):
    bb=core.make_envelope(d).BoundingBox();return ps.box_for(bb),bb


def _field(d,box):
    z,r,T,zone=ps.angle_field(d,box);return ps.field_function(z,r,T),zone


@pytest.mark.parametrize('name',PRESETS)
def test_zone_rule_has_no_crease_at_le_te(name):
    """The blade-zone value and the tangent blend meet with matching slope: normal jump < 2 deg.
    The value comes from planes fitted over unequal widths on each side, so it also grows with the blade curvature;
    the crease of the exported face itself is checked by sheet_deg < 1 deg."""
    d=core.normalize(core.preset(name))
    assert ps.edge_crease_deg(d)['zone_deg']<2.


@pytest.mark.parametrize('name',['radial_pump','axial_turbine','radial_turbine'])
def test_duct_tangent_blend(name):
    """Beyond LE and TE, the sheet angle follows theta_edge + slope L (1 - exp(-s/L)) along the span line
    and tends to a constant (owner rule: constant theta in the limit)."""
    d=core.normalize(core.preset(name));box,_=_envelope_box(d);f,_=_field(d,box)
    pitch=2*math.pi/d['blade_count']
    _,_,_,edges=ps._rows(d,0,-pitch/2,0.)
    v=core.sample(d,ps.SPAN_EXTENSION)['v'];checked=0
    for e in edges:
        if not .2<=v[e['row']]<=.8:continue
        path=e['path'];ss=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]
        for k in (.5,1.,2.,4.):
            s=k*e['L']
            if s>ss[-1]:continue
            z,r=np.interp(s,ss,path[:,0]),np.interp(s,ss,path[:,1])
            if not (box[0]<z<box[1] and box[2]<r<box[3]):continue
            want=e['theta']+e['slope']*e['L']*(1-math.exp(-k))
            # The grid field is linear between zone samples and cubic between grid nodes: 2e-3 rad (0.11 deg).
            assert abs(float(f.ev(z,r))-want)<2e-3,(e['end'],v[e['row']],k)
            checked+=1
    assert checked>=6


def test_margin_rule():
    assert ps.margin(50)==10. and ps.margin(400)==40.


def test_cone_refused():
    d=core.normalize(core.preset('radial_pump'));d['runner_cone']={'enabled':True}
    with pytest.raises(core.DesignError,match='cone'):ps.angle_field(d,(0,1,2,3),n=5)


def _full_check(name):
    from turboblade import manufacturing as mf
    d=core.normalize(core.preset(name));Z=d['blade_count']
    if name in ('inducer','centrifugal_compressor'):
        # _fluid_domain has no retry (manufacturing._turned_build); these blades start at the revolve seam,
        # so the blades are turned by 1/3 pitch first, as the retry does.
        d['stacking']=[x+mf.BLADE_TURNS[1]*360./Z for x in d['stacking']]
    fluid,_,env,_=mf._fluid_domain(d,'fluid');bb=fluid.BoundingBox()
    # The sheets that the export uses: manufacturing.periodic_sheets on the envelope of this fluid.
    A,B,box=mf.periodic_sheets(d,env);f,_=_field(d,box)
    assert ps.sheet_margin_mm(box,bb)>=10.
    sector,rep=ps.split_sector(fluid,A,B,Z)
    assert rep['pieces']==2 and rep['rel_err']<1e-4 and sector.isValid() and len(sector.Solids())==1
    m=ps.periodic_match(sector,A,B,Z)
    assert m['faces_a']>=1 and m['faces_b']>=1
    assert m['area_rel']<AREA_REL and m['boundary_mm']<BOUNDARY_MM and m['interior_mm']<INTERIOR_MM,m
    assert ps.check_clear(d,A)>ps.SHEET_BLADE_MIN_MM
    assert ps.edge_crease_deg(d,A,f)['sheet_deg']<1.


@pytest.mark.cad
def test_radial_pump_sector_is_periodic():
    _full_check('radial_pump')


@pytest.mark.cad
@pytest.mark.skipif(not ALL,reason='set TURBOBLADE_PERIODIC_ALL=1 for all presets (about 25 s each)')
@pytest.mark.parametrize('name',[p for p in PRESETS if p!='radial_pump'])
def test_all_presets_sector_is_periodic(name):
    _full_check(name)


@pytest.mark.cad
def test_touching_sheet_is_refused(monkeypatch):
    d=core.normalize(core.preset('manufacturing_turbine'));box,_=_envelope_box(d);A,_=ps.sheet_a(d,box)
    monkeypatch.setattr(ps,'SHEET_BLADE_MIN_MM',1e3)
    with pytest.raises(core.DesignError,match='touches a blade'):ps.check_clear(d,A)


@pytest.mark.cad
@pytest.mark.parametrize('name',PRESETS)
def test_periodic_box_covers_the_runner_with_region_walls(name):
    # Hub and shroud start shapes (solid_fixture.with_solids) run along the inlet and outlet regions; the sheet
    # rectangle (manufacturing.periodic_box) must still hold W with the margin, and reach below half the bore.
    from turboblade import manufacturing as mf, runner_solid as rs, wall_solids as ws
    from solid_fixture import with_solids
    d=core.normalize(with_solids(core.preset(name)));env=core.make_envelope(d)
    z0,z1,r0,r1=mf.periodic_box(d,env);bb=env.BoundingBox()
    for key in ws.KEYS:
        body=rs.make_body(d,key)
        if body is not None:bb=bb.add(body.BoundingBox())
    rmax=max(abs(bb.xmin),abs(bb.xmax),abs(bb.ymin),abs(bb.ymax))
    assert z0<=bb.zmin-10 and z1>=bb.zmax+10 and r1>=rmax+10
    assert r0<=min(2.,rs.check(d)['min_r_mm']/2)
