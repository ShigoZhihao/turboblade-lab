"""Area-weighted span, model properties (meta), output layers and whole-design transforms: the Python kernel,
and its twin web/geometry.js run with node (same values, same refusal messages)."""
import copy,json,math,subprocess
from pathlib import Path
import numpy as np
import pytest
from turboblade import blade_core as core
from study import planning

ROOT=Path(__file__).resolve().parents[2]
NAMES=sorted(core.PRESETS)
NAN='__nan__';MISSING='__missing__'
# One node run answers a list of jobs. NAN and MISSING stand for NaN and an absent value, which JSON cannot carry.
JS=("require('./web/presets.js');const B=require('./web/geometry.js'),fs=require('fs');"
    "const val=x=>x==='__nan__'?NaN:x==='__missing__'?undefined:x,err=f=>{try{return{ok:f()}}catch(e){return{error:e.message}}};"
    "const run=j=>j.kind==='area'?{ok:B.areaSpan(j.rh,j.rs,j.v)}:j.kind==='sample'?{ok:B.sample(j.design,0,j.layers)}"
    ":j.kind==='validate'?err(()=>{B.validate(B.normalize(j.design));return 'ok'}):err(()=>B.normalize(B.transform(j.design,j.op,val(j.value))));"
    "console.log(JSON.stringify(JSON.parse(fs.readFileSync(process.argv[1])).map(run)))")

def node(jobs,tmp_path):
    f=tmp_path/'jobs.json';f.write_text(json.dumps(jobs))
    out=subprocess.run(['node','-e',JS,str(f)],cwd=ROOT,capture_output=True,text=True,encoding='utf-8',check=True)
    return json.loads(out.stdout)

def py_value(x):return float('nan') if x==NAN else None if x==MISSING else x

def py_error(f):
    try:f();return 'ok'
    except core.DesignError as e:return str(e)

def close(a,b,tol=1e-7):
    if isinstance(a,dict):return isinstance(b,dict) and set(a)==set(b) and all(close(a[k],b[k],tol) for k in a)
    if isinstance(a,list):return isinstance(b,list) and len(a)==len(b) and all(close(x,y,tol) for x,y in zip(a,b))
    if isinstance(a,bool) or isinstance(a,str) or a is None:return a==b
    return isinstance(b,(int,float)) and not isinstance(b,bool) and abs(a-b)<=tol*(1+abs(a))

def area_design():
    d=core.preset('radial_pump');d['span_method']='area';d['manufacturing']['clearance']={'hub_mm':.3,'shroud_mm':.5};return d

def test_area_span_halves_the_annulus_and_continues_along_the_end_tangents(tmp_path):
    rh,rs=np.meshgrid([10.,50.,80.],[10.,30.,120.]);rh,rs=rh.ravel(),rs.ravel()
    for v in (0.,.25,.5,.9,1.):
        f=core.area_span(rh,rs,v)
        assert np.allclose(rh*f+(rs-rh)*f*f/2,v*(rh+rs)/2,rtol=1e-12,atol=1e-12)
    assert np.allclose(core.area_span(rh,rs,1.2)-1,.2*(rh+rs)/(2*rs)) and np.allclose(core.area_span(rh,rs,-.2),-.2*(rh+rs)/(2*rh))
    assert np.array_equal(core.area_span(40.,40.,np.array([-.1,.3,1.1])),[-.1,.3,1.1])
    jobs=[{'kind':'area','rh':float(a),'rs':float(b),'v':v} for a,b in zip(rh,rs) for v in (-.3,0,.25,.5,.9,1,1.4)]
    got=[r['ok'] for r in node(jobs,tmp_path)]
    assert np.allclose(got,[float(core.area_span(j['rh'],j['rs'],j['v'])) for j in jobs],rtol=1e-14,atol=1e-14)

def test_area_span_method_moves_the_inner_layers_only_and_python_equals_js(tmp_path):
    vs=[0,.25,.5,.75,1];a=area_design();g=copy.deepcopy(a);g['span_method']='general'
    pa=core.sample(a,layer_values=vs)['meridional'];pg=core.sample(g,layer_values=vs)['meridional']
    assert np.allclose(pa[[0,-1]],pg[[0,-1]],atol=1e-12) and np.abs(pa[1:-1]-pg[1:-1]).max()>.1
    js=node([{'kind':'sample','design':a,'layers':vs}],tmp_path)[0]['ok']['meridional']
    assert np.allclose(js,pa,atol=1e-9)

def test_output_layers_replace_the_span_samples_and_change_only_the_build_id(tmp_path):
    d=core.preset('radial_pump');o=copy.deepcopy(d);o['output_layers']=[0,.1,.3,.6,1]
    assert core.sample(o)['v'].tolist()==o['output_layers'] and core.validate(o)['mesh_samples']==[5,d['chord_samples']]
    assert node([{'kind':'sample','design':o,'layers':None}],tmp_path)[0]['ok']['v']==o['output_layers']
    a=planning.identities(d,{},{},'step',{});b=planning.identities(o,{},{},'step',{})
    assert a['geometry_id']==b['geometry_id'] and a['build_id']!=b['build_id']

def test_meta_is_kept_and_leaves_the_geometry_and_build_ids():
    d=core.preset('radial_pump');m=copy.deepcopy(d);m['meta']={'description':'Test runner','designer':'A. B.','comment':'\u00e9'*2000}
    assert core.normalize(m)['meta']==m['meta'] and 'meta' not in core.normalize(d)
    a=planning.identities(d,{},{},'step',{});b=planning.identities(m,{},{},'step',{})
    assert (a['geometry_id'],a['build_id'])==(b['geometry_id'],b['build_id']) and a['design_id']!=b['design_id']

BAD_DESIGNS=[('span_method','bogus'),('meta',[]),('meta',{}),('meta','text'),('meta',{'company':'x'}),('meta',{'designer':''}),
    ('meta',{'designer':5}),('meta',{'designer':'x'*101}),('meta',{'description':'x'*501}),('meta',{'comment':'x'*2001}),
    ('output_layers',[0,1]),('output_layers',[0,.5,.9]),('output_layers',[.1,.5,1]),('output_layers',[0,.5,.5005,1]),
    ('output_layers',[0,True,1]),('output_layers','0,1'),('output_layers',[0]+[i/31 for i in range(1,31)]+[1])]
BAD_TRANSFORMS=[('scale',0),('scale',-1),('scale',100.5),('scale',NAN),('scale',True),('scale',MISSING),('scale','2'),
    ('shift_z',10001),('shift_z',-10001),('shift_z',NAN),('shift_z',True),('flip_z',1),('reverse_span',0),('rotate',MISSING)]

def test_python_and_js_refuse_the_same_bad_values_with_the_same_messages(tmp_path):
    jobs=[];want=[]
    for k,v in BAD_DESIGNS:
        d=core.preset('radial_pump');d[k]=v;jobs.append({'kind':'validate','design':d});want.append(py_error(lambda d=d:core.validate(d)))
    for op,v in BAD_TRANSFORMS:
        d=core.preset('radial_pump');jobs.append({'kind':'transform','design':d,'op':op,'value':v})
        want.append(py_error(lambda d=d,op=op,v=v:core.transform(d,op,py_value(v))))
    got=[r.get('error','ok') for r in node(jobs,tmp_path)]
    assert all(w!='ok' for w in want),want
    assert got==want

OPS=[('scale',2.),('shift_z',10.),('flip_z',MISSING),('reverse_span',MISSING),('reverse_rotation',MISSING),('zero_mean_theta',MISSING),('stack_centroid',MISSING)]

def test_every_transform_on_every_preset_equals_the_js_twin(tmp_path):
    jobs=[{'kind':'transform','design':core.preset(n),'op':op,'value':v} for n in NAMES for op,v in OPS]
    for j,r in zip(jobs,node(jobs,tmp_path)):
        py=json.loads(json.dumps(core.transform(j['design'],j['op'],py_value(j['value']))))
        assert 'ok' in r and close(py,r['ok']),(j['design']['name'],j['op'],r.get('error'))

@pytest.mark.parametrize('name',NAMES)
def test_twice_flip_z_reverse_span_or_reverse_rotation_gives_the_same_design_id(name):
    d=core.preset(name);h=core.design_hash(d)
    for op in ('flip_z','reverse_span','reverse_rotation'):
        once=core.transform(d,op);assert core.design_hash(once)!=h
        assert core.design_hash(core.transform(once,op))==h,op

def test_scale_and_shift_move_the_sampled_blade_as_stated():
    d=core.preset('mixed_flow');g=core.sample(d)
    s=core.sample(core.transform(d,'scale',2));assert np.allclose(s['plus'],2*g['plus'],atol=1e-9) and np.allclose(s['thickness'],2*g['thickness'],atol=1e-9)
    z=core.sample(core.transform(d,'shift_z',-7.5));assert np.allclose(z['plus'][...,2],g['plus'][...,2]-7.5,atol=1e-9)
    assert np.allclose(core.transform(d,'flip_z')['hub'],[[-p[0],p[1]] for p in d['hub']])

@pytest.mark.parametrize('name',['francis_turbine','inducer','radial_pump'])
def test_zero_mean_theta_and_stack_centroid(name):
    d=core.preset(name)
    assert abs(np.mean(core.sample(core.transform(d,'zero_mean_theta'))['theta']))<1e-12
    n=core.transform(d,'stack_centroid');g=core.sample(n,layer_values=n['layers'])
    c=[core._centroid_theta(g,j) for j in range(len(n['layers']))];assert np.allclose(c,c[0],atol=1e-9),c

@pytest.mark.cad
def test_scale_two_gives_eight_times_the_cad_volume():
    d=core.preset('radial_pump')
    v1=core.cad_metrics(core.make_blade(d))['volume_mm3'];v2=core.cad_metrics(core.make_blade(core.transform(d,'scale',2)))['volume_mm3']
    assert abs(v2/(8*v1)-1)<1e-6,(v1,v2)
