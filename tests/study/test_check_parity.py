"""The page and the server give the same verdict on a design: the page check (web/geometry.js validate and
web/hydraulics.js validate, as the page runs them before it keeps an edit) refuses what blade_core.validate
refuses, with the same text for the wrap limit and the design point."""
import copy,json,subprocess
from pathlib import Path
from turboblade import blade_core as core

ROOT=Path(__file__).resolve().parents[2]
JS=("global.window=global;require('./web/presets.js');const B=require('./web/geometry.js'),H=require('./web/hydraulics.js'),fs=require('fs');"
    "const check=d=>{try{let n=B.normalize(d);B.validate(n);H.validate(n.design_point);return 'ok'}catch(e){return e.message}};"
    "console.log(JSON.stringify(JSON.parse(fs.readFileSync(process.argv[1])).map(check)))")

def page_checks(designs,tmp_path):
    f=tmp_path/'designs.json';f.write_text(json.dumps(designs))
    out=subprocess.run(['node','-e',JS,str(f)],cwd=ROOT,capture_output=True,text=True,encoding='utf-8',check=True)
    return json.loads(out.stdout)

def server_check(d):
    try:core.validate(d);return 'ok'
    except core.DesignError as e:return str(e)

def point(name,**change):
    d=core.preset(name);d['design_point'].update(change);return d

def test_same_verdict_on_presets_and_transforms(tmp_path):
    designs=[]
    for name in sorted(core.PRESETS):
        designs.append(core.preset(name))
        for op in core.TRANSFORMS:
            value=2. if op=='scale' else 5. if op=='shift_z' else None
            designs.append(core.transform(core.preset(name),op,value))
    page=page_checks(designs,tmp_path)
    server=[server_check(d) for d in designs]
    assert [p=='ok' for p in page]==[s=='ok' for s in server]
    assert [p for p,s in zip(page,server) if s!='ok']==[s for s in server if s!='ok']

def test_same_refusal_text_for_wrap_and_design_point(tmp_path):
    designs=[core.transform(core.preset('inducer'),'reverse_span'),
             point('radial_pump',incidence_target_deg=35.),point('radial_pump',eta_h=.005),
             point('francis_turbine',flow_m3s=2e6),point('axial_fan',rho_kgm3=40000.),
             point('radial_pump',example_only='yes')]
    extra=copy.deepcopy(core.preset('radial_pump'));extra['design_point']['note']='x';designs.append(extra)
    server=[server_check(d) for d in designs]
    assert server==['Wrap exceeds 720 degrees','Invalid design point incidence_target_deg','Invalid design point eta_h',
                    'Invalid design point flow_m3s','Invalid design point rho_kgm3','example_only must be boolean',
                    'Incorrect design_point fields']
    assert page_checks(designs,tmp_path)==server
