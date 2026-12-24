"""The six export choices: periodic or full 360 degrees; fluid, solid or both as named STEP bodies.
Solid = the runner (runner_solid); periodic bodies are cut by the same pair of curved sheets (periodic_sheet).

Default run: radial_pump (blade wraps 148 deg > 51 deg pitch), manufacturing_turbine (junction fillets) and
axial_turbine (wraps 32.4 deg > 30 deg pitch). Set TURBOBLADE_PERIODIC_ALL=1 for all 7 presets.
"""
import json
import os
import time
import cadquery as cq
import pytest
from turboblade import blade_core as core
from turboblade import manufacturing as mf
from turboblade import periodic_sheet as ps
from turboblade import runner_cone as rc
from turboblade import runner_solid as rs
from turboblade import service
from solid_fixture import with_solids

pytestmark = pytest.mark.cad

ALL = os.environ.get('TURBOBLADE_PERIODIC_ALL') == '1'
DESIGNS = sorted(core.PRESETS) if ALL else ['radial_pump', 'manufacturing_turbine', 'axial_turbine']
PREVIEW_DESIGNS = DESIGNS if ALL else ['manufacturing_turbine']
# Z x periodic volume against the full volume, both by runner_solid.volume (adaptive integration, eps 1e-10).
# The split gate (periodic_sheet.split_sector) refuses above 1e-4; filleted junctions are not exactly rotation
# symmetric in the B-rep (manufacturing_turbine runner sector 8e-5 in the plan experiments), so the same 1e-4 here.
TILE_TOL = 1e-4
BOTH_TOL = 1e-5      # relative to the union volume (the STEP round-trip volume gate): union and common of fluid and solid
# A periodic body of a one-body choice against the same body of periodic_both (runner_solid.volume). The bodies
# differ only by the general fuse of periodic_both, which splits the interface faces. Volumes by cad_metrics
# (eps 1e-8) are too rough here: on manufacturing_turbine they move 2.3e-5 against eps 1e-10. Measured: <= 3e-10 on
# the 6 presets without fillets, 1.3e-6 on the filleted manufacturing_turbine solid, so the 1e-5 STEP volume gate.
# The equal sheet rectangles (asserted below) are what proves the same sheets.
SAME_SHEET_TOL = 1e-5
# Periodic face match after STEP re-import, the limits of tests/study/test_periodic_sheet.py.
AREA_REL, BOUNDARY_MM, INTERIOR_MM = 1e-6, 1e-3, 1e-6
# Legacy kinds: volumes (cad_metrics, eps 1e-8) of the code before the six choices moved to the runner solid.
LEGACY = {('manufacturing_turbine', None, 'assembly'): 334328.4349543501,
          ('manufacturing_turbine', None, 'fluid_sector'): 212273.93004229106,
          ('axial_turbine', 10, 'assembly'): 253568.46010388463,
          ('axial_turbine', 10, 'fluid_sector'): 71341.37518708364}


def design(key, count=None):
    """Preset with the hub solid start shape and, when the shroud end gap is 0, the shroud solid start shape
    (solid_fixture.with_solids: the old default runner with explicit keys)."""
    d = core.preset(key)
    if count:
        d['blade_count'] = count
    return with_solids(d)


def cone_design():
    d = core.preset('axial_turbine')
    d['runner_cone'] = rc.default(d)
    return with_solids(d)


@pytest.fixture(scope='module')
def exports(tmp_path_factory):
    """export_step of one choice; also keeps the bodies that export_step wrote (after the general fuse)."""
    cache = {}

    def get(key, choice):
        if (key, choice) not in cache:
            path = tmp_path_factory.mktemp(key) / (choice + '.step')
            seen = {}
            real = core.export_bodies

            def spy(d, c):
                seen['bodies'], seen['report'] = real(d, c)
                return seen['bodies'], seen['report']
            core.export_bodies = spy
            t = time.time()
            try:
                m = core.export_step(design(key), path, choice)
            finally:
                core.export_bodies = real
            cache[key, choice] = {'metrics': m, 'path': path, 'report': seen['report'], 'seconds': time.time() - t,
                                  'shapes': {b['role']: b['shape'] for b in seen['bodies']}}
        return cache[key, choice]
    return get


def volume(metrics, role):
    return next(b['volume_mm3'] for b in metrics['bodies'] if b['role'] == role)


@pytest.mark.parametrize('choice', core.EXPORT_CHOICE_IDS)
@pytest.mark.parametrize('key', DESIGNS)
def test_choice_exports_reimports_and_passes_gate(exports, key, choice):
    e = exports(key, choice)
    m, path = e['metrics'], e['path']
    roles = mf.EXPORT_CHOICES[choice][1]
    assert [b['name'] for b in m['bodies']] == list(roles) == m['step_body_names']
    text = path.read_text(errors='replace')
    for b in m['bodies']:
        rt = b['roundtrip']
        assert b['brep_valid'] and b['all_shells_closed'] and b['solid_count'] == 1
        assert rt['brep_valid'] and rt['all_shells_closed'] and rt['solid_count'] == 1
        assert b['relative_volume_error'] <= 1e-5
        assert "PRODUCT('%s'" % b['name'] in text
    if 'solid' in roles:
        assert m['features']['solid_definition'].startswith('Runner: hub solid, blades')
    print('TIME', key, choice, '%.1f s' % e['seconds'], [(b['name'], round(b['volume_mm3'], 2)) for b in m['bodies']])


@pytest.mark.parametrize('choice', sorted(mf.CHOICE_KIND))
def test_single_body_choice_is_the_older_kind(exports, choice):
    m = exports('manufacturing_turbine', choice)['metrics']
    old = mf.make_assembly_and_fluid(design('manufacturing_turbine'), mf.CHOICE_KIND[choice])
    ref = core.cad_metrics(old)['volume_mm3']
    assert abs(m['bodies'][0]['volume_mm3'] - ref) / ref < 1e-9


@pytest.mark.parametrize('key', sorted(LEGACY, key=str), ids=lambda k: '%s-%s-%s' % k)
def test_legacy_kind_volume_unchanged(key):
    name, count, kind = key
    v = core.cad_metrics(mf.make_assembly_and_fluid(design(name, count), kind))['volume_mm3']
    assert abs(v - LEGACY[key]) / LEGACY[key] < 1e-9


def test_legacy_fluid_sector_keeps_wrap_refusal():
    with pytest.raises(core.DesignError, match='Blade wraps 32.42 deg, more than the pitch 30.00 deg'):
        mf.make_assembly_and_fluid(design('axial_turbine'), 'fluid_sector')


def test_hub_gap_refuses_solid_choices_before_cad():
    d = design('radial_pump')
    d['manufacturing']['clearance']['hub_mm'] = 0.5
    for choice in ('periodic_solid', 'periodic_both', 'full_solid', 'full_both'):
        with pytest.raises(core.DesignError) as exc:
            mf.make_export_bodies(d, choice)
        assert str(exc.value) == rs.HUB_GAP_REFUSAL


@pytest.mark.parametrize('key', DESIGNS)
def test_periodic_bodies_tile_the_full_bodies(exports, key):
    z = design(key)['blade_count']
    for role in ('fluid', 'solid'):
        sector = rs.volume(exports(key, 'periodic_both')['shapes'][role])
        full = rs.volume(exports(key, 'full_both')['shapes'][role])
        err = abs(z * sector - full) / full
        print('TILE', key, role, 'Z=%d sector %.3f full %.3f rel %.2e' % (z, sector, full, err))
        assert err < TILE_TOL
        # The one-body choice uses the same sheets as periodic_both.
        one = exports(key, 'periodic_' + role)
        both = exports(key, 'periodic_both')
        assert one['report']['sheet_box_mm'] == both['report']['sheet_box_mm']
        v_one, v_both = rs.volume(one['shapes'][role]), rs.volume(both['shapes'][role])
        print('SAME', key, role, 'rel %.2e' % (abs(v_both - v_one) / v_one))
        assert abs(v_both - v_one) / v_one < SAME_SHEET_TOL


@pytest.mark.parametrize('scope', ['periodic', 'full'])
@pytest.mark.parametrize('key', DESIGNS)
def test_both_bodies_fill_without_overlap(exports, key, scope):
    d = design(key)
    e = exports(key, scope + '_both')
    fluid, solid = e['shapes']['fluid'], e['shapes']['solid']
    vf, vs = rs.volume(fluid), rs.volume(solid)
    union = rs.volume(fluid.fuse(solid).clean())
    common = sum(rs.volume(s) for s in fluid.intersect(solid).Solids())
    shared = e['report']['interface_faces_shared']
    # Volumes in mm3. The gates are relative to the union volume (BOTH_TOL); the absolute sum - union may be negative
    # (integration of the fused shape), the gate uses its magnitude.
    print('BOTH', key, scope, 'mm3: fluid %.2f solid %.2f union %.2f sum-union %.2e common %.2e | relative to union: '
          '|sum-union| %.1e common %.1e (gate %.0e) | shared faces %d'
          % (vf, vs, union, vf + vs - union, common, abs(vf + vs - union) / union, common / union, BOTH_TOL, shared))
    assert abs(vf + vs - union) / union < BOTH_TOL
    assert common / union < BOTH_TOL
    assert shared > 0
    f = e['metrics']['features']
    assert f['interface_faces_coincident_after_reimport'] == f['interface_faces_shared'] == shared
    if scope == 'periodic':
        # The neighbour sector (rotated by one pitch) touches but does not overlap.
        pitch = 360 / d['blade_count']
        for shape in (fluid, solid):
            other = shape.rotate((0, 0, 0), (0, 0, 1), pitch)
            overlap = sum(rs.volume(s) for s in shape.intersect(other).Solids())
            assert overlap / rs.volume(shape) < BOTH_TOL


@pytest.mark.parametrize('key', DESIGNS)
def test_periodic_faces_match_after_step_reimport(exports, key):
    d = core.normalize(design(key))
    e = exports(key, 'periodic_both')
    A, B, box = mf.periodic_sheets(d, core.make_envelope(d))
    assert list(box) == e['report']['sheet_box_mm']
    back = cq.Assembly.importStep(str(e['path']))
    reloaded = {node.name: node.toCompound() for _, node in back.traverse() if not node.children}
    for role in ('fluid', 'solid'):
        sector = reloaded[role].Solids()[0]
        m = ps.periodic_match(sector, A, B, d['blade_count'])
        print('MATCH', key, role, m)
        assert m['faces_a'] >= 1 and m['faces_b'] >= 1
        assert m['area_rel'] < AREA_REL and m['boundary_mm'] < BOUNDARY_MM and m['interior_mm'] < INTERIOR_MM, m


NEW_EXAMPLES = ('francis_turbine', 'propeller_turbine', 'centrifugal_compressor', 'axial_fan', 'inducer')


@pytest.mark.parametrize('key', NEW_EXAMPLES)
def test_periodic_both_of_the_hub_solid_dialog_state(tmp_path, key):
    """The state the "Hub solid needed" dialog button creates (hub solid on with its start shape, shroud solid off), exported
    as periodic_both: the STEP round-trip volume gate passes for both bodies, and the periodic faces A and B of the fluid
    and the solid sector coincide after the STEP re-read."""
    d = with_solids(core.preset(key), hub=True, shroud=False)
    path = tmp_path / 'periodic_both.step'
    m = core.export_step(d, path, 'periodic_both')
    assert [b['name'] for b in m['bodies']] == ['fluid', 'solid']
    for b in m['bodies']:
        rt = b['roundtrip']
        assert b['brep_valid'] and b['all_shells_closed'] and b['solid_count'] == 1
        assert rt['brep_valid'] and rt['all_shells_closed'] and rt['solid_count'] == 1
        assert b['relative_volume_error'] <= 1e-5, b['name']
    n = core.normalize(d)
    A, B, _ = mf.periodic_sheets(n, core.make_envelope(n))
    back = cq.Assembly.importStep(str(path))
    reloaded = {node.name: node.toCompound() for _, node in back.traverse() if not node.children}
    for role in ('fluid', 'solid'):
        mt = ps.periodic_match(reloaded[role].Solids()[0], A, B, n['blade_count'])
        print('MATCH', key, role, mt)
        assert mt['faces_a'] >= 1 and mt['faces_b'] >= 1
        assert mt['area_rel'] < AREA_REL and mt['boundary_mm'] < BOUNDARY_MM and mt['interior_mm'] < INTERIOR_MM, mt


def test_cone_refuses_periodic_choices_and_exports_full(tmp_path):
    d = cone_design()
    for choice in ('periodic_fluid', 'periodic_solid', 'periodic_both'):
        with pytest.raises(core.DesignError) as exc:
            core.export_step(d, tmp_path / (choice + '.step'), choice)
        assert str(exc.value) == core.CONE_SECTOR_REFUSAL and 'full 360 degrees only' in str(exc.value)
        with pytest.raises(core.DesignError, match='full 360 degrees only'):
            service.export_preview(choice, design=d)
        assert not (tmp_path / (choice + '.step')).exists()
    for choice in ('full_fluid', 'full_solid', 'full_both'):
        m = core.export_step(d, tmp_path / (choice + '.step'), choice)
        assert all(b['roundtrip']['solid_count'] == 1 for b in m['bodies'])
        assert m['features']['runner_cone']['included'] is True


@pytest.mark.parametrize('choice', core.EXPORT_CHOICE_IDS)
@pytest.mark.parametrize('key', PREVIEW_DESIGNS)
def test_preview_meshes_are_closed_and_match_cad_volume(exports, key, choice):
    p = service.export_preview(choice, design=design(key))
    m = exports(key, choice)['metrics']
    assert [b['name'] for b in p['bodies']] == [b['name'] for b in m['bodies']]
    for b in p['bodies']:
        assert b['closed'] and len(b['indices']) == 3 * b['triangle_count'] and len(b['positions']) == 3 * b['vertex_count']
        # Every mesh point lies within the chordal tolerance of the surface: |dV| <= tolerance x area.
        bound = p['tolerance_mm'] * b['surface_area_mm2']
        err = abs(b['mesh_volume_mm3'] - b['cad_volume_mm3'])
        print(key, choice, b['name'], 'triangles %d rel %.2e bound %.2e cad %.1fs'
              % (b['triangle_count'], err / b['cad_volume_mm3'], bound / b['cad_volume_mm3'], p['cad_seconds']))
        assert err <= bound
        assert abs(b['cad_volume_mm3'] - volume(m, b['role'])) / b['cad_volume_mm3'] < 1e-9


def _group_area(body, tag):
    import numpy as np
    g = next(x for x in body['face_groups'] if x['tag'] == tag)
    P = np.array(body['positions']).reshape(-1, 3)
    T = np.array(body['indices']).reshape(-1, 3)[g['first_triangle']:g['first_triangle'] + g['triangle_count']]
    return float(np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1).sum() / 2)


@pytest.mark.parametrize('choice', core.EXPORT_CHOICE_IDS)
@pytest.mark.parametrize('key', PREVIEW_DESIGNS)
def test_preview_face_groups_and_periodic_block(key, choice):
    """EP1: face groups cover every triangle once; periodic faces A and B match; the periodic block gives the pitch."""
    d = design(key)
    p = service.export_preview(choice, design=d)
    periodic = choice.startswith('periodic')
    assert p['face_tags'] == list(service.FACE_TAGS) and p['face_group_seconds'] >= 0
    if periodic:
        assert p['periodic'] == {'pitch_deg': pytest.approx(360 / d['blade_count']), 'axis': '+Z',
                                 'copies_max': d['blade_count']}
    else:
        assert p['periodic'] is None
    for b in p['bodies']:
        groups = b['face_groups']
        start = 0
        for g in groups:              # contiguous, in FACE_TAGS order, no gaps or overlaps
            assert g['first_triangle'] == start and g['triangle_count'] > 0
            start += g['triangle_count']
        assert start == b['triangle_count']
        tags = [g['tag'] for g in groups]
        assert tags == [t for t in service.FACE_TAGS if t in tags]
        assert {'blade', 'hub', 'shroud'} <= set(tags)
        assert ({'inlet', 'outlet'} <= set(tags)) if b['role'] == 'fluid' else ('outer' in tags and 'inlet' not in tags)
        if periodic:
            a, bb = _group_area(b, 'periodic_a'), _group_area(b, 'periodic_b')
            # Preview triangle areas: A and B are meshed separately. With the default region walls (axial_pump, a
            # larger periodic face near the hub) they differ by 2.8e-3; the B-rep faces match to 1e-6
            # (test_periodic_faces_match_after_step_reimport), so 5e-3 here.
            assert abs(a - bb) <= 5e-3 * max(a, bb)
        else:
            assert 'periodic_a' not in tags and 'periodic_b' not in tags


def test_preview_size_cap_and_arguments(monkeypatch):
    d = design('manufacturing_turbine')
    monkeypatch.setattr(service, 'PREVIEW_MAX_TRIANGLES', 100)
    with pytest.raises(core.DesignError, match='exceeds 100 triangles'):
        service.export_preview('full_fluid', design=d, tolerance_mm=0.5)
    with pytest.raises(core.DesignError, match='exactly one'):
        service.export_preview('full_fluid')
    with pytest.raises(core.DesignError, match='Unknown export choice'):
        service.export_preview('fluid', design=d)


def test_registry_command_and_blade_export_kind(tmp_path, monkeypatch):
    import mcp_server
    monkeypatch.setattr(service, 'WORKSPACE', tmp_path)
    enum = next(t for t in mcp_server.TOOLS if t['name'] == 'blade_export')['inputSchema']['properties']['kind']['enum']
    assert set(core.EXPORT_CHOICE_IDS) <= set(enum)
    did = service.save_design(design('manufacturing_turbine'))['design_id']
    p = mcp_server.call_tool('export_preview', {'choice': 'periodic_both', 'design_id': did})
    assert [b['role'] for b in p['bodies']] == ['fluid', 'solid']
    r = mcp_server.dispatch('blade_export', {'design_id': did, 'kind': 'periodic_both'})
    assert [b['name'] for b in r['metrics']['bodies']] == ['fluid', 'solid']
    preview = json.loads((tmp_path / 'exports' / r['job_id'] / 'preview.json').read_text())
    assert len(preview['triangles']) > 0
