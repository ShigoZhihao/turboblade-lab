"""Export choices on designs that the presets do not cover: splitter blades, curved passage regions with the
the hub solid along both regions, the runner cone, an open runner with a tip gap, and spline / linear hub and shroud walls.
Each test design is a preset changed in the test. Pass criteria are those of test_export_choices.py.

Default run: the cheap refusal and gate tests, periodic_both + full_both of the splitter design, and the six choices
of the mixed_flow spline design.
Set TURBOBLADE_PERIODIC_ALL=1 for every case and choice below (about 15 min).
"""
import copy
import os
import time
import cadquery as cq
import numpy as np
import pytest
from turboblade import blade_core as core
from turboblade import manufacturing as mf
from turboblade import passage_regions as pr
from turboblade import periodic_sheet as ps
from turboblade import runner_cone as rc
from turboblade import runner_solid as rs
from turboblade import wall_solids as ws
from solid_fixture import with_solids

pytestmark = pytest.mark.cad

ALL = os.environ.get('TURBOBLADE_PERIODIC_ALL') == '1'
TILE_TOL, BOTH_TOL, ROUNDTRIP_TOL = 1e-4, 1e-5, 1e-5
AREA_REL, BOUNDARY_MM, INTERIOR_MM = 1e-6, 1e-3, 1e-6
INTERP_RAD = 2e-4
BOTH = ('periodic_both', 'full_both')
SIX = tuple(core.EXPORT_CHOICE_IDS)


def splitter(d, f=.5, le=.35, offset_deg=0.):
    """One splitter per main blade, the main blade's angles, cut at le."""
    return {'name': 'Splitter 1', 'pitch_fraction': f, 'le': [le, le], 'te': [1., 1.], 'thickness_scale': .65,
            'angle_offset_deg': offset_deg, 'independent': False, 'beta': copy.deepcopy(d['beta']),
            'theta': copy.deepcopy(d['theta']), 'thickness': copy.deepcopy(d['thickness'])}


def curved_regions(d):
    """Passage regions with two moved controls on each of the four sides: the side bends sideways by 15 % of the
    extension length at mid side and 10 % at its end. Hub and shroud of one end bend the same way."""
    d = core.normalize(d)
    g = pr.default(d)
    for end, ext in zip(pr.ENDS, d['extensions']):
        _, t_ref = pr.wall_end(d, 'hub', end)
        n = np.array([-t_ref[1], t_ref[0]])
        for wall in pr.WALLS:
            p0, t = pr.wall_end(d, wall, end)
            s = pr.SIGN[end]
            g[end][wall] = {'tangent_mm': .3 * ext,
                            'controls': [(p0 + s * .6 * ext * t + .15 * ext * n).tolist(),
                                         (p0 + s * ext * t + .10 * ext * n).tolist()]}
    return g


def build(case):
    """Preset changed for the case, with the hub solid start shape and (shroud end gap 0, not '_open') the shroud
    solid start shape: solid_fixture.with_solids, the old default runner with explicit keys."""
    name, variant = case.split(':')
    d = core.preset(name)
    if variant == 'splitter':
        d['splitters'] = [splitter(d)]
    elif variant == 'regions':
        d['passage_regions'] = curved_regions(d)
    elif variant == 'cone':
        d['runner_cone'] = rc.default(d)
    elif variant == 'tip_gap':
        d['manufacturing']['clearance']['shroud_mm'] = .5
    elif variant in ('spline', 'linear', 'spline_open', 'linear_open'):
        d['meridional_types'] = dict.fromkeys(('hub', 'shroud'), variant.split('_')[0])
    return with_solids(d, shroud=False if variant.endswith('_open') else 'auto')


@pytest.fixture(scope='module')
def exports(tmp_path_factory):
    """export_step of one case and choice; keeps the bodies that export_step wrote and the report."""
    cache = {}

    def get(case, choice):
        if (case, choice) not in cache:
            path = tmp_path_factory.mktemp(case.replace(':', '_')) / (choice + '.step')
            seen = {}
            real = core.export_bodies

            def spy(d, c):
                seen['bodies'], seen['report'] = real(d, c)
                return seen['bodies'], seen['report']
            core.export_bodies = spy
            t = time.time()
            try:
                m = core.export_step(build(case), path, choice)
            finally:
                core.export_bodies = real
            cache[case, choice] = {'metrics': m, 'path': path, 'report': seen['report'], 'seconds': time.time() - t,
                                   'shapes': {b['role']: b['shape'] for b in seen['bodies']}}
        return cache[case, choice]
    return get


def check_bodies(e, choice):
    m = e['metrics']
    assert [b['name'] for b in m['bodies']] == list(mf.EXPORT_CHOICES[choice][1]) == m['step_body_names']
    for b in m['bodies']:
        rt = b['roundtrip']
        assert b['brep_valid'] and b['all_shells_closed'] and b['solid_count'] == 1, b['name']
        assert rt['brep_valid'] and rt['all_shells_closed'] and rt['solid_count'] == 1, b['name']
        assert b['relative_volume_error'] <= ROUNDTRIP_TOL, b['name']


def check_fill(e, pitch=None):
    fluid, solid = e['shapes']['fluid'], e['shapes']['solid']
    vf, vs = rs.volume(fluid), rs.volume(solid)
    union = rs.volume(fluid.fuse(solid).clean())
    common = sum(rs.volume(s) for s in fluid.intersect(solid).Solids())
    assert abs(vf + vs - union) / union < BOTH_TOL and common / union < BOTH_TOL
    assert e['report']['interface_faces_shared'] > 0
    if pitch:
        for shape in (fluid, solid):
            other = shape.rotate((0, 0, 0), (0, 0, 1), pitch)
            assert sum(rs.volume(s) for s in shape.intersect(other).Solids()) / rs.volume(shape) < BOTH_TOL
    return {'fluid': vf, 'solid': vs, 'sum_minus_union_rel': abs(vf + vs - union) / union, 'common_rel': common / union}


def check_tiling(exports, case):
    z = core.normalize(build(case))['blade_count']
    out = {}
    for role in ('fluid', 'solid'):
        sector = rs.volume(exports(case, 'periodic_both')['shapes'][role])
        full = rs.volume(exports(case, 'full_both')['shapes'][role])
        out[role] = abs(z * sector - full) / full
        assert out[role] < TILE_TOL, (role, out[role])
    return out


def check_match(e, case):
    d = core.normalize(build(case))
    A, B, box = mf.periodic_sheets(d, core.make_envelope(d))
    assert list(box) == e['report']['sheet_box_mm']
    back = cq.Assembly.importStep(str(e['path']))
    reloaded = {node.name: node.toCompound() for _, node in back.traverse() if not node.children}
    out = {}
    for role in e['shapes']:
        m = ps.periodic_match(reloaded[role].Solids()[0], A, B, d['blade_count'])
        assert m['faces_a'] >= 1 and m['faces_b'] >= 1, m
        # The trim edges on A and B are two separate kernel intersections of the sheet with the same body faces.
        # Each lies within its edge tolerance of the exact curve, so they can be apart by up to the sum of the two
        # tolerances: limit max(BOUNDARY_MM, 2 x largest edge tolerance). Measured on radial_pump:linear_open
        # (runner rim r = 95 mm, z 55..60 mm, where the sheet crosses the edge of its blade zone): boundary 2.64e-3 mm,
        # largest edge tolerance 1.62e-3 mm after re-import (7.1e-3 / 8.1e-3 mm before), same gap before re-import.
        # The cap keeps a loose kernel tolerance from hiding a real mismatch.
        boundary_limit = min(5e-3, max(BOUNDARY_MM, 2 * m['edge_tol_mm']))
        assert m['area_rel'] < AREA_REL and m['boundary_mm'] < boundary_limit and m['interior_mm'] < INTERIOR_MM, m
        out[role] = (m['area_rel'], m['boundary_mm'], m['interior_mm'], m['edge_tol_mm'])
    return out


def full_case_check(exports, case, choices=SIX):
    for choice in choices:
        e = exports(case, choice)
        check_bodies(e, choice)
        print('TIME', case, choice, '%.1f s' % e['seconds'],
              [(b['name'], round(b['volume_mm3'], 2)) for b in e['metrics']['bodies']])
    if set(BOTH) <= set(choices):
        z = core.normalize(build(case))['blade_count']
        print('TILE', case, check_tiling(exports, case))
        print('BOTH periodic', case, check_fill(exports(case, 'periodic_both'), 360 / z))
        print('BOTH full', case, check_fill(exports(case, 'full_both')))
        print('MATCH', case, check_match(exports(case, 'periodic_both'), case))


# ---------- 1. splitter blades (PS2) ----------

def test_splitter_sheet_sits_midway_between_splitter_and_next_main_blade():
    """With f = 0.5 and an identical splitter, the zone value is theta_main - pitch/4 (mid line between the
    splitter at +pitch/2 of the main blade and the next main blade at +pitch, one pitch back)."""
    d = core.normalize(build('radial_pump:splitter'))
    pitch = 2 * np.pi / d['blade_count']
    assert ps.mid_offset(d) == pytest.approx(-pitch / 4)
    # Linear interpolation of the splitter camber onto the main blade's chord points: measured 6.7e-5 rad.
    assert np.abs(ps._splitter_shift(d, core.sample(d, ps.SPAN_EXTENSION))).max() < INTERP_RAD
    # Without splitters the offset stays -pitch/2 exactly (sheets of key-less designs unchanged).
    assert ps.mid_offset(core.normalize(core.preset('radial_pump'))) == -2 * np.pi / 7 / 2


def test_splitter_angle_offset_moves_the_sheet_by_half():
    d = core.preset('radial_pump')
    d['splitters'] = [splitter(d, f=.4, offset_deg=4.)]
    d = core.normalize(d)
    shift = ps._splitter_shift(d, core.sample(d, ps.SPAN_EXTENSION))
    assert np.abs(shift - np.radians(2.))[shift != 0].max() < INTERP_RAD
    assert ps.mid_offset(d) == pytest.approx(-.3 * 2 * np.pi / 7)


def test_splitter_touch_gate_refuses(monkeypatch):
    """The sheet of the design without the splitter rule (theta_main - pitch/2) runs along the splitter of the
    previous blade set: the sheet-blade gate refuses before any split."""
    monkeypatch.setattr(ps, 'mid_offset', lambda d: -np.pi / d['blade_count'])
    with pytest.raises(core.DesignError) as exc:
        mf.make_export_bodies(build('radial_pump:splitter'), 'periodic_fluid')
    assert str(exc.value) == ps.REFUSAL_TOUCH


def test_splitter_periodic_and_full_both(exports):
    full_case_check(exports, 'radial_pump:splitter', SIX if ALL else BOTH)
    rep = exports('radial_pump:splitter', 'periodic_both')['report']
    print('SHEET-BLADE', rep['sheet_blade_distance_mm'])
    assert rep['sheet_blade_distance_mm'] > ps.SHEET_BLADE_MIN_MM


# ---------- 3. runner cone ----------

def test_cone_refuses_periodic_choices():
    for name in ('radial_turbine', 'axial_turbine'):
        for choice in ('periodic_fluid', 'periodic_solid', 'periodic_both'):
            with pytest.raises(core.DesignError) as exc:
                mf.make_export_bodies(build(name + ':cone'), choice)
            assert str(exc.value) == core.CONE_SECTOR_REFUSAL


@pytest.mark.skipif(not ALL, reason='TURBOBLADE_PERIODIC_ALL=1')
@pytest.mark.parametrize('name', ['radial_turbine', 'axial_turbine'])
def test_cone_full_solid_and_both(exports, name):
    case = name + ':cone'
    full_case_check(exports, case, ('full_solid', 'full_both'))
    for choice in ('full_solid', 'full_both'):
        e = exports(case, choice)
        assert 'cone' in e['report']['solid_definition']
        assert len(e['shapes']['solid'].Solids()) == 1
    print('BOTH full', case, check_fill(exports(case, 'full_both')))


# ---------- 2, 4, 5. regions, tip gap, wall types ----------

def test_tip_gap_runner_is_open_one_solid():
    d = build('radial_pump:tip_gap')
    assert 'shroud_solid' not in d and rs.check(d)['shroud'] is False


@pytest.mark.skipif(not ALL, reason='TURBOBLADE_PERIODIC_ALL=1')
@pytest.mark.parametrize('case', ['radial_pump:regions', 'radial_pump:tip_gap',
                                  'radial_pump:spline_open', 'axial_turbine:linear', 'radial_pump:linear_open'])
def test_case_all_six_choices(exports, case):
    full_case_check(exports, case)
    rep = exports(case, 'full_solid')['report']
    print('SOLID', case, rep['solid_definition'], rep['runner']['hub_solid'])
    assert ('shroud solid' in rep['solid_definition']) == (not case.endswith(('tip_gap', 'open')))
    assert rep['runner']['hub_solid']['inlet_t'] == -1. and rep['runner']['hub_solid']['outlet_t'] == 2.


def test_spline_hub_back_face_clears_the_wall():
    """The radial_pump hub spline through (0,22) (25,22) (55,50) (55,80) overshoots to z = 58.20 mm at r = 63.6 mm
    and ends with a tangent that leans back (-z) by 16 degrees. The straight outlet extension (15 mm) follows that
    tangent to z = 50.82 mm, so a back face at end point + 5 mm normal (z = 55.62 mm) would cut the wall. The hub
    start shape moves the back face to keep 5 mm behind the farthest wall point: z = 58.20 + 5 = 63.20 mm.
    radial_turbine has the same hub with the flow reversed (back plate at the inlet end)."""
    for name in ('radial_pump', 'radial_turbine'):
        d = core.normalize(build(name + ':spline'))
        assert rs.wall_path(d, 'hub')[:, 0].max() == pytest.approx(58.20, abs=.01)
        assert ws.profile(d, 'hub_solid')[:, 0].max() == pytest.approx(63.20, abs=.01)


def test_wall_type_shroud_start_shapes():
    """radial_pump shroud control points (0,40) (10,40) (38,50) (38,80) as a spline and as a linear curve: the shroud
    start shape (nodes at piece ends, midpoints and linear corners) passes validation on both, so the solid choices
    accept them. A ring thicker than the bend radius folds and the start shape is refused with its fixed text."""
    for case in ('radial_pump:spline', 'radial_pump:linear'):
        d = build(case)
        assert d['shroud_solid']['enabled'] and rs.check(d)['shroud'] is True
        assert rs.check(build(case + '_open'))['shroud'] is False


def test_shroud_start_shape_refusal(monkeypatch):
    monkeypatch.setattr(ws, 'START_THICKNESS_MM', 200.)
    with pytest.raises(core.DesignError) as exc:
        ws.default(core.preset('radial_pump'), 'shroud')
    assert str(exc.value) == ws.SHROUD_START_REFUSAL


def test_spline_runner_all_six_choices(exports):
    """Default run: one spline design with the hub and shroud start shapes (both regions) through all six choices."""
    full_case_check(exports, 'mixed_flow:spline')
    assert 'shroud solid' in exports('mixed_flow:spline', 'full_solid')['report']['solid_definition']


# ---------- 5. blades that wrap far or start at theta = 0 (inducer, centrifugal compressor) ----------

HIGH_WRAP = ('inducer', 'centrifugal_compressor')


def high_wrap_design(name):
    import json
    from pathlib import Path
    data = json.loads((Path(__file__).parent / 'high_wrap_designs.json').read_text(encoding='utf-8'))
    return with_solids(data[name])


def test_turned_build_retries_gate_errors_and_refuses_the_rest():
    """The first try is the design as given; a DesignError turns the blades by 2/3 then 1/3 pitch and the result back;
    a design that fails at every turn raises the first error; the periodic touch refusal is raised at once."""
    d = core.normalize(core.preset('radial_pump'))
    pitch = 360. / d['blade_count']
    seen = []

    def build(x):
        seen.append(x['stacking'][0] - d['stacking'][0])
        if len(seen) < 3:
            raise core.DesignError('gate %d' % len(seen))
        return 'ok'
    assert mf._turned_build(d, build, lambda r, deg: (r, deg)) == ('ok', pytest.approx(-pitch / 3))
    assert seen == [0., pytest.approx(2 * pitch / 3), pytest.approx(pitch / 3)]

    def always(x):
        raise core.DesignError('gate %s' % x['stacking'][0])
    with pytest.raises(core.DesignError, match='gate %s' % d['stacking'][0]):
        mf._turned_build(d, always, lambda r, deg: r)
    calls = []

    def touch(x):
        calls.append(1)
        raise core.DesignError(ps.REFUSAL_TOUCH)
    with pytest.raises(core.DesignError):
        mf._turned_build(d, touch, lambda r, deg: r)
    assert len(calls) == 1


@pytest.mark.parametrize('name', HIGH_WRAP)
@pytest.mark.parametrize('choice', BOTH)
def test_high_wrap_designs_export_both_scopes(name, choice):
    """Both bodies are valid solids, the fluid volume gate and the sector volume error pass, and the sheet keeps
    a true distance from the blades (a kernel distance to the blade solid reports 0 here)."""
    t = time.time()
    bodies, rep = mf.make_export_bodies(high_wrap_design(name), choice)
    print('TIME', name, choice, '%.1f s' % (time.time() - t))
    assert [b['role'] for b in bodies] == ['fluid', 'solid']
    for b in bodies:
        assert b['shape'].isValid() and len(b['shape'].Solids()) == 1, b['role']
    assert rep['fluid_volume_gate_rel_err'] < 1e-3
    if choice == 'periodic_both':
        assert max(rep['sector_volume_relative_error'].values()) < TILE_TOL
        assert rep['sheet_blade_distance_mm'] > .1
