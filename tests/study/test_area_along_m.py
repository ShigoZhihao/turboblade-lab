"""Quasi-orthogonal flow area along M (hydraulics.area_along_m) and its JavaScript twin (BladeHydraulics.areaAlongM)."""
import copy, json, math, subprocess
from pathlib import Path
import numpy as np
import pytest
from turboblade import blade_core as core
from turboblade import hydraulics as H

ROOT = Path(__file__).resolve().parents[2]
PRESETS = json.loads((ROOT / 'turboblade/presets.json').read_text(encoding='utf-8'))


def with_point(d, gap=0.0):
    d = copy.deepcopy(d)
    d['design_point']['enabled'] = True
    if gap:
        d['manufacturing']['clearance'] = {'hub_mm': gap, 'shroud_mm': gap}
        d['manufacturing']['fillets'] = {k: 0 for k in d['manufacturing']['fillets']}
    return d


def test_axial_pump_annulus_area():
    d = PRESETS['axial_pump']
    rh, rs = d['hub'][0][1], d['shroud'][0][1]
    want = math.pi * (rs ** 2 - rh ** 2) * 1e-6
    a = H.area_along_m(d)
    assert len(a['area_m2']) == 41
    assert all(abs(x / want - 1) < 1e-9 for x in a['area_m2'])


@pytest.mark.parametrize('gap', [0.0, 1.0])
@pytest.mark.parametrize('name', sorted(PRESETS))
def test_end_values_equal_triangle_station_areas(name, gap):
    d = with_point(PRESETS[name], gap)
    st = H.calculate(d)['stations']
    a = H.area_along_m(d)
    assert abs(a['area_m2'][0] / st[0]['projected_area_m2'] - 1) < 1e-12
    assert abs(a['area_m2'][-1] / st[1]['projected_area_m2'] - 1) < 1e-12


@pytest.mark.parametrize('name', sorted(PRESETS))
def test_area_is_positive_and_finite(name):
    a = H.area_along_m(PRESETS[name])
    for key in ('area_m2', 'surface_area_m2', 'm_mm', 'percent_m'):
        assert np.isfinite(a[key]).all()
    assert min(a['area_m2']) > 0 and min(a['surface_area_m2']) > 0
    assert np.all(np.diff(a['m_mm']) > 0) and abs(a['percent_m'][-1] - 100) < 1e-9


def test_python_and_javascript_agree(tmp_path):
    cases = [with_point(PRESETS[k], g) for k in sorted(PRESETS) for g in (0.0, 1.0)]
    file = tmp_path / 'cases.json'
    file.write_text(json.dumps(cases))
    js = ("require('./web/presets.js');require('./web/geometry.js');const H=require('./web/hydraulics.js'),fs=require('fs');"
          "console.log(JSON.stringify(JSON.parse(fs.readFileSync(process.argv[1])).map(d=>H.areaAlongM(d))));")
    out = json.loads(subprocess.run(['node', '-e', js, str(file)], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    worst = 0.0
    for d, o in zip(cases, out):
        r = H.area_along_m(d)
        assert len(r['area_m2']) == len(o['area_m2'])
        for key in ('area_m2', 'surface_area_m2', 'm_mm', 'percent_m', 'fraction'):
            for x, y in zip(r[key], o[key]):
                worst = max(worst, abs(x - y) / max(abs(x), abs(y), 1e-9))
    assert worst < 1e-9, worst
