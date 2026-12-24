"""CAD of the optional runner cone and inlet/outlet passage regions (envelope, fluid, assembly, fluid_sector).
Volumes are checked against Pappus-Green integrals V = |pi * closed integral of r^2 dz| over the exact
meridional profile; Bezier edges are integrated with Gauss-Legendre, which is exact for polynomials."""
import copy
import math
import numpy as np
import pytest
from turboblade import blade_core as core
from turboblade import manufacturing as mf
from turboblade import passage_regions as pr
from turboblade import runner_cone as rc

pytestmark = pytest.mark.cad
cq = pytest.importorskip('cadquery')

GAUSS = np.polynomial.legendre.leggauss(48)
# Kernel volume vs analytic profile volume of a revolved solid (no Booleans). The 0.3.1 envelope itself, unchanged,
# measures up to 2.2e-6 below the analytic value on the radial presets (radial_pump, radial_turbine) and agrees
# to 1e-15 on the axial ones; a dense 400001-point polyline confirms the analytic value to 1e-9.
VOL_REL = 5e-6
DELTA_REL = 2e-5   # kernel volume change vs analytic volume change, relative to the change (measured <= 8.8e-6)
ON_SURF_MM = 1e-6  # sampled region curve points to the exported surface
# Hand-set flat-tip cones (end radius >= 0.5 mm, radius never increasing, end >= 0.5 mm before the outlet plane).
FLAT = {'radial_turbine': [[-6., 15.], [-12., 4.]], 'axial_turbine': [[51., 20.], [57., 6.]]}


def _bernstein(cp, t):
    cp = np.asarray(cp, float); n = len(cp) - 1
    b = np.array([math.comb(n, i) * t**i * (1 - t)**(n - i) for i in range(n + 1)])
    db = np.zeros_like(b)
    for i in range(n + 1):
        if i > 0: db[i] += n * math.comb(n - 1, i - 1) * t**(i - 1) * (1 - t)**(n - i)
        if i < n: db[i] -= n * math.comb(n - 1, i) * t**i * (1 - t)**(n - 1 - i)
    return b.T @ cp, db.T @ cp


def _r2dz(seg):
    """Integral of r^2 dz along one segment: ('line', a, b) or ('bezier', control points), [z, r] in mm."""
    if seg[0] == 'line':
        (z0, r0), (z1, r1) = seg[1], seg[2]
        return (z1 - z0) * (r0 * r0 + r0 * r1 + r1 * r1) / 3
    x, w = GAUSS; t = .5 * (x + 1)
    p, dp = _bernstein(seg[1], t)
    return float(.5 * np.sum(w * p[:, 1]**2 * dp[:, 0]))


def _rev(seg):
    return ('line', seg[2], seg[1]) if seg[0] == 'line' else ('bezier', np.asarray(seg[1])[::-1])


def _side(d, ends, e, k):
    g = ends[e][k]
    return ('line', *g['points']) if g['kind'] == 'line' else ('bezier', g['points'])


def _cone_chain(d, z_out):
    """Hub outlet chain with an enabled cone: Bezier, flat disc, axis to the outlet plane."""
    cp = rc.control_points(d); end = cp[-1]
    out = [('bezier', cp)]
    if d['runner_cone']['tip'] == 'flat': out.append(('line', end, [end[0], 0.]))
    out.append(('line', [end[0], 0.], [z_out, 0.]))
    return out


def analytic_envelope_volume(design):
    """Revolved volume of the exact flow-envelope profile (Bezier hub and shroud)."""
    d = core.normalize(design)
    assert d['meridional_types'] == {'hub': 'bezier', 'shroud': 'bezier'}
    ends = pr.envelope_inputs(d)
    outlet_shroud = _side(d, ends, 'outlet', 'shroud'); sout = outlet_shroud[1][-1] if outlet_shroud[0] == 'bezier' else outlet_shroud[2]
    chain = [_rev(_side(d, ends, 'inlet', 'hub')), ('bezier', d['hub'])]
    if ends['outlet']['hub']['kind'] == 'runner_cone':
        chain += _cone_chain(d, sout[0]) + [('line', [sout[0], 0.], sout)]
    else:
        oh = _side(d, ends, 'outlet', 'hub'); hout = oh[1][-1] if oh[0] == 'bezier' else oh[2]
        chain += [oh, ('line', hout, sout)]
    inlet_shroud = _side(d, ends, 'inlet', 'shroud'); sin = inlet_shroud[1][-1] if inlet_shroud[0] == 'bezier' else inlet_shroud[2]
    hin = chain[0][1] if chain[0][0] == 'line' else chain[0][1][0]
    chain += [_rev(outlet_shroud), ('bezier', np.asarray(d['shroud'])[::-1]), inlet_shroud, ('line', sin, hin)]
    for a, b in zip(chain, chain[1:] + chain[:1]):  # closed loop check
        pa = a[2] if a[0] == 'line' else a[1][-1]; pb = b[1] if b[0] == 'line' else b[1][0]
        assert np.allclose(pa, pb, atol=1e-9), (a, b)
    return abs(math.pi * sum(_r2dz(s) for s in chain))


def analytic_cone_volume(d):
    return abs(math.pi * _r2dz(('bezier', rc.control_points(core.normalize(d)))))


def with_cone(name='radial_turbine', tip='round'):
    d = core.preset(name); d['runner_cone'] = rc.default(core.normalize(d))
    if tip == 'flat': d['runner_cone'].update(tip='flat', controls=FLAT[name])
    assert core.validate(d)['status'] == 'PASS_SCREEN'
    return d


def with_regions(name):
    d = core.preset(name); d['passage_regions'] = pr.default(core.normalize(d)); return d


def curved_regions(name):
    """Curved inlet shroud and outlet hub sides: two controls each, the middle one 2 mm off the tangent line.
    The side end stays where the default region puts it (extension length along the wall tangent): the support
    stock moves region corners by the wall-normal offset only, so corners at other axial positions can leave the
    fluid outside the stock (see test_assembly_stock_gate_with_shifted_region_corner)."""
    d = core.normalize(with_regions(name))
    for (e, k), ext in zip((('inlet', 'shroud'), ('outlet', 'hub')), d['extensions']):
        p0, t = pr.wall_end(d, k, e); s = pr.SIGN[e]; n = np.array([-t[1], t[0]])
        other = pr.wall_end(d, 'hub' if k == 'shroud' else 'shroud', e)[0]
        if np.sum(n * (other - p0)) > 0: n = -n  # bend away from the other wall
        d['passage_regions'][e][k] = {'tangent_mm': 4., 'controls': [(p0 + s * .6 * ext * t + 2 * n).tolist(), (p0 + s * ext * t).tolist()]}
    assert core.validate(d)['status'] == 'PASS_SCREEN'
    return d


def _export(d, kind, tmp_path):
    m = core.export_step(d, tmp_path / (kind + '.step'), kind)
    rt = m['roundtrip']
    assert m['brep_valid'] and m['solid_count'] == 1 and m['all_shells_closed']
    assert rt['brep_valid'] and rt['solid_count'] == 1 and rt['all_shells_closed']
    assert m['relative_volume_error'] < 1e-5
    return m


def _old_envelope(d):
    """The 0.3.1 make_envelope construction, kept verbatim as the reference for designs without the optional keys."""
    def points(k): return [cq.Vector(float(r), 0, float(z)) for z, r in core.mer_curve(d[k], np.linspace(0, 1, 81), d['meridional_types'][k])]
    h = points('hub'); s = points('shroud')
    hin = h[0] - (h[1] - h[0]).normalized() * d['extensions'][0]; sin = s[0] - (s[1] - s[0]).normalized() * d['extensions'][0]
    hout = h[-1] + (h[-1] - h[-2]).normalized() * d['extensions'][1]; sout = s[-1] + (s[-1] - s[-2]).normalized() * d['extensions'][1]
    def curve(k, ps):
        cs = [cq.Vector(r, 0, z) for z, r in d[k]]
        if k == 'shroud': cs = cs[::-1]
        return [cq.Edge.makeBezier(cs)]
    edges = [cq.Edge.makeLine(hin, h[0]), *curve('hub', h), cq.Edge.makeLine(h[-1], hout), cq.Edge.makeLine(hout, sout),
             cq.Edge.makeLine(sout, s[-1]), *curve('shroud', s[::-1]), cq.Edge.makeLine(s[0], sin), cq.Edge.makeLine(sin, hin)]
    return cq.Solid.revolve(cq.Wire.assembleEdges(edges), [], 360, (0, 0, 0), (0, 0, 1)).fix()


@pytest.mark.parametrize('name', sorted(core.PRESETS))
def test_envelope_without_keys_matches_031_construction(name):
    d = core.normalize(core.preset(name))
    new, old = core.make_envelope(d), _old_envelope(d)
    assert new.Volume() == old.Volume() and len(new.Faces()) == len(old.Faces()) and len(new.Edges()) == len(old.Edges())
    assert abs(new.Volume() - analytic_envelope_volume(d)) / new.Volume() < VOL_REL


CONES = [(n, tip) for n in ('axial_turbine', 'radial_turbine') for tip in ('round', 'flat')]


@pytest.mark.parametrize('name,tip', CONES)
def test_cone_body_is_one_valid_solid(name, tip):
    d = core.normalize(with_cone(name, tip))
    body = core.make_cone_body(d); va = analytic_cone_volume(d)
    print('%s %s cone body volume %.6f mm3, analytic %.6f, rel %.2e' % (name, tip, body.Volume(), va, abs(body.Volume() - va) / va))
    assert body.isValid() and len(body.Solids()) == 1 and abs(body.Volume() - va) / va < VOL_REL


@pytest.fixture(scope='module')
def no_cone(tmp_path_factory):
    tmp = tmp_path_factory.mktemp('nocone'); out = {}
    for name in ('axial_turbine', 'radial_turbine'):
        # radial_turbine assembly fails the stock containment gate without a cone too (0.3.1 behaviour): not tested here.
        kinds = ('envelope', 'fluid', 'assembly') if name == 'axial_turbine' else ('envelope', 'fluid')
        out[name] = {k: _export(core.preset(name), k, tmp / name)['volume_mm3'] for k in kinds}
    return out


@pytest.mark.parametrize('name,tip', CONES)
def test_cone_envelope_fluid_assembly(name, tip, tmp_path, no_cone):
    d = with_cone(name, tip); base = core.preset(name); ref = no_cone[name]
    m = {k: _export(d, k, tmp_path) for k in ref}
    for k, v in m.items():
        assert v['features']['runner_cone']['included'] is True and v['features']['runner_cone']['tip'] == tip
    va, va0 = analytic_envelope_volume(d), analytic_envelope_volume(base)
    v_env = m['envelope']['volume_mm3']; d_env = v_env - ref['envelope']; d_ana = va - va0
    d_fluid = m['fluid']['volume_mm3'] - ref['fluid']
    print('%s %s: envelope %.4f analytic %.4f rel %.2e; change %.4f analytic %.4f rel %.2e; fluid change %.4f rel %.2e'
          % (name, tip, v_env, va, abs(v_env - va) / va, d_env, d_ana, abs(d_env - d_ana) / abs(d_ana), d_fluid, abs(d_fluid - d_ana) / abs(d_ana)))
    assert abs(v_env - va) / va < VOL_REL
    assert abs(d_env - d_ana) / abs(d_ana) < DELTA_REL
    # The blades end at the trailing edge, so the cutters do not reach the cone region: same change as the envelope.
    assert abs(d_fluid - d_ana) / abs(d_ana) < DELTA_REL
    if 'assembly' not in ref: return
    # Assembly: the cone body V_C is added to the stock, and the stock ring that the cone-free assembly kept under
    # the straight hub extension (overlap of region A with the stock; A = between that extension and the axis)
    # becomes fluid. V_C is analytic; the overlap is measured with the kernel on two revolved solids.
    nd = core.normalize(d); ends = pr.envelope_inputs(core.normalize(base))
    (h1, hout), sout = ends['outlet']['hub']['points'], ends['outlet']['shroud']['points'][1]
    a_edges = [cq.Edge.makeLine(cq.Vector(r0, 0, z0), cq.Vector(r1, 0, z1)) for (z0, r0), (z1, r1) in
               zip([h1, hout, sout, [sout[0], 0.], [h1[0], 0.]], [hout, sout, [sout[0], 0.], [h1[0], 0.], h1])]
    region_a = cq.Solid.revolve(cq.Wire.assembleEdges(a_edges), [], 360, (0, 0, 0), (0, 0, 1))
    overlap = mf._tight_volume(region_a.intersect(mf._expanded_stock(nd)))
    expected = analytic_cone_volume(nd) - overlap
    d_asm = m['assembly']['volume_mm3'] - ref['assembly']
    print('%s %s: assembly change %.4f, V_cone %.4f - overlap %.4f = %.4f, rel %.2e'
          % (name, tip, d_asm, analytic_cone_volume(nd), overlap, expected, abs(d_asm - expected) / abs(expected)))
    assert abs(d_asm - expected) / abs(expected) < DELTA_REL


def test_cone_fluid_sector_refused_with_full_360_message():
    d = with_cone()
    for build in (lambda: core.make_cad(d, 'fluid_sector'), lambda: mf.make_assembly_and_fluid(d, 'fluid_sector')):
        with pytest.raises(core.DesignError) as exc: build()
        assert str(exc.value) == core.CONE_SECTOR_REFUSAL and 'full 360 degrees only' in str(exc.value)


def test_blade_set_row_never_include_the_cone():
    d, base = with_cone(), core.preset('radial_turbine')
    for kind in ('blade', 'set'):
        a, b = core.make_cad(d, kind), core.make_cad(base, kind)
        assert a.Volume() == b.Volume() and len(a.Faces()) == len(b.Faces())
    a, b = core.make_cad(d, 'row'), core.make_cad(base, 'row')
    assert a.BoundingBox().zmin == b.BoundingBox().zmin and len(a.Solids()) == len(b.Solids())


def test_disabled_cone_gives_cone_free_envelope():
    d = with_cone(); d['runner_cone']['enabled'] = False
    assert core.make_envelope(d).Volume() == core.make_envelope(core.preset('radial_turbine')).Volume()


def _boundary_distance(shape, pts, angle_deg):
    from OCP.BRepExtrema import BRepExtrema_DistShapeShape
    a = math.radians(angle_deg); out = 0.
    for z, r in pts:
        v = cq.Vertex.makeVertex(r * math.cos(a), r * math.sin(a), z)
        dist = BRepExtrema_DistShapeShape(v.wrapped, shape.Shells()[0].wrapped); dist.Perform()
        out = max(out, dist.Value())
    return out


@pytest.mark.parametrize('name', ['radial_turbine', 'axial_pump'])
def test_curved_regions_envelope_fluid_follow_the_region_curves(name, tmp_path):
    d = curved_regions(name); nd = core.normalize(d)
    env = core.make_envelope(d); va = analytic_envelope_volume(d)
    print('%s curved regions envelope %.4f analytic %.4f rel %.2e' % (name, env.Volume(), va, abs(env.Volume() - va) / va))
    assert abs(env.Volume() - va) / va < VOL_REL
    fluid = core.make_cad(d, 'fluid'); worst = 0.
    for e, k in [(e, k) for e in pr.ENDS for k in pr.WALLS]:
        q = pr.sample(nd, e, k)
        # Sample 0 is the wall end, where a blade edge may sit at the probe angle; the fluid is checked past it.
        worst = max(worst, _boundary_distance(env, q, 37.), _boundary_distance(fluid, q[1:], 37.))
    print('%s max distance of 4 x 81 region samples to the envelope and fluid surfaces: %.2e mm' % (name, worst))
    assert worst < ON_SURF_MM
    # radial_turbine assembly fails the stock containment gate without regions too (0.3.1 behaviour).
    for kind in ('envelope', 'fluid') + (('assembly',) if name == 'axial_pump' else ()):
        m = _export(d, kind, tmp_path)
        assert m['features']['passage_regions']['included'] is True


def test_curved_regions_fluid_sector(tmp_path):
    # radial_turbine and axial_pump blades wrap more than the pitch (0.3.1 sector rule); mixed_turbine fits.
    d = curved_regions('mixed_turbine')
    m = _export(d, 'fluid_sector', tmp_path)
    assert m['features']['passage_regions']['included'] is True and m['features']['sector_volume_relative_error'] < 1e-4


@pytest.mark.parametrize('name', ['radial_turbine', 'axial_pump'])
def test_default_regions_close_to_straight_extensions(name):
    """regions_default puts the side ends on the exact wall tangent; the straight build uses the chord of 81 samples."""
    v_reg, v_str = core.make_envelope(with_regions(name)).Volume(), core.make_envelope(core.preset(name)).Volume()
    print('%s default regions %.4f straight %.4f rel %.2e' % (name, v_reg, v_str, abs(v_reg - v_str) / v_str))
    assert abs(v_reg - v_str) / v_str < 5e-4  # measured 2.1e-4 on radial_turbine (inlet tangent vs chord)


def test_cone_with_curved_regions(tmp_path):
    d = curved_regions('axial_turbine'); d['runner_cone'] = rc.default(core.normalize(d))
    assert core.validate(d)['status'] == 'PASS_SCREEN'
    va = analytic_envelope_volume(d); env = core.make_envelope(d)
    assert abs(env.Volume() - va) / va < VOL_REL
    for kind in ('envelope', 'fluid', 'assembly'):
        f = _export(d, kind, tmp_path)['features']
        assert f['runner_cone']['included'] is True and f['passage_regions']['outlet_hub_side'] == 'replaced by the runner cone'
    with pytest.raises(core.DesignError, match='full 360 degrees only'): core.make_cad(d, 'fluid_sector')


def test_assembly_stock_gate_with_shifted_region_corner():
    """Known limit, kept visible: a region corner moved along the axis past the other corner of its end makes the
    end line slant; the stock (corners moved by the wall-normal offset) then misses part of the fluid, and the
    assembly is refused by the containment gate instead of being exported without that part."""
    d = core.normalize(with_regions('axial_pump'))
    p0, t = pr.wall_end(d, 'shroud', 'inlet')
    d['passage_regions']['inlet']['shroud']['controls'] = [(p0 - 14 * t).tolist()]
    assert core.validate(d)['status'] == 'PASS_SCREEN'
    with pytest.raises(core.DesignError, match='Support stock does not contain'): core.make_cad(d, 'assembly')
