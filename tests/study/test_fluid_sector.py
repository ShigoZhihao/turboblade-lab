import pytest
from turboblade import blade_core as core
from turboblade import manufacturing as mf

pytestmark = pytest.mark.cad


def _design(dbeta2=0.0, blade_count=None):
    d = core.preset('mixed_turbine')
    for j in range(3):
        d['beta'][j][4] += dbeta2
    if blade_count:
        d['blade_count'] = blade_count
    return d


def _build(d):
    return mf.make_assembly_and_fluid(d, 'fluid_sector')


@pytest.mark.parametrize('dbeta2', [-5, 0, 5])
def test_mixed_turbine_sector_single_solid_or_wrap_error(dbeta2):
    d = _design(dbeta2)
    pitch = 360 / d['blade_count']
    try:
        shape = _build(d)
    except core.DesignError as exc:
        msg = str(exc)
        print('dbeta2=%+d wrap error: %s (pitch %.2f)' % (dbeta2, msg, pitch))
        assert msg.startswith('Blade wraps') and 'more than the pitch' in msg
        assert 'cannot contain it' in msg
        return
    f = shape.tb_features
    print('dbeta2=%+d wrap=%.2f deg pitch=%.2f faces=%d' % (dbeta2, f['sector_blade_wrap_deg'], pitch, len(shape.Faces())))
    assert shape.isValid() and len(shape.Solids()) == 1
    assert f['sector_blade_wrap_deg'] < pitch
    assert f['sector_volume_relative_error'] < 1e-5


def test_wrap_error_when_blade_count_high():
    d = _design(0.0, blade_count=48)
    with pytest.raises(core.DesignError) as ei:
        _build(d)
    print('blade_count=48 error:', ei.value)
    assert 'Blade wraps' in str(ei.value) and 'more than the pitch 7.50 deg' in str(ei.value)
