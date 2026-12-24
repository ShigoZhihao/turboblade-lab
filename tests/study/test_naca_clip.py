"""Optional design key naca_clip (clip X/C of the NACA 4-digit thickness law): Python kernel, and its twin web/geometry.js run with node."""
import copy,json,subprocess
from pathlib import Path
import numpy as np
import pytest
from turboblade import blade_core as core

ROOT=Path(__file__).resolve().parents[2]
PRESETS=json.loads((ROOT/'turboblade/presets.json').read_text(encoding='utf-8'))
SPANS=[0,.5,1]

def naca(clip=None):
    d=copy.deepcopy(PRESETS['axial_fan']);d['thickness_law']='naca4'
    if clip is not None:d['naca_clip']=clip
    return d

def js_thickness(d,tmp_path):
    f=tmp_path/'d.json';f.write_text(json.dumps(d))
    js=("require('./web/presets.js');const B=require('./web/geometry.js'),fs=require('fs');"
        "console.log(JSON.stringify(B.sample(JSON.parse(fs.readFileSync(process.argv[1])),0,[0,.5,1]).thickness))")
    out=subprocess.run(['node','-e',js,str(f)],cwd=ROOT,capture_output=True,text=True,encoding='utf-8',check=True)
    return np.array(json.loads(out.stdout))

def test_absent_key_stays_absent_and_equals_clip_one():
    assert 'naca_clip' not in core.normalize(naca())
    a=core.sample(naca(),layer_values=SPANS)['thickness'];b=core.sample(naca(1.),layer_values=SPANS)['thickness']
    assert np.array_equal(a,b)

def test_clip_leaves_a_thicker_trailing_edge_and_keeps_the_leading_edge():
    a=core.sample(naca(),layer_values=SPANS)['thickness'];c=core.sample(naca(.8),layer_values=SPANS)['thickness']
    assert np.all(c[:,-1]>a[:,-1]+1e-6) and np.allclose(c[:,0],a[:,0])

@pytest.mark.parametrize('clip',[.4,1.2,'1',True,None,[1]])
def test_bad_clip_is_refused(clip):
    d=naca();d['naca_clip']=clip
    with pytest.raises(core.DesignError):core.normalize(d)

def test_python_and_page_kernels_agree(tmp_path):
    for clip in (None,.8,.55):
        py=core.sample(naca(clip),layer_values=SPANS)['thickness']
        assert np.allclose(js_thickness(naca(clip),tmp_path),py,atol=1e-9),clip
