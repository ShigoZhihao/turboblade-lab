"""Immutable plans, semantic identities and reproducible bounded DOE.

Geometry identity excludes operating assumptions and discretization; build
identity includes discretization, export kind, source and runtime versions.
No achieved performance is computed here.
"""
from __future__ import annotations
import copy
import hashlib
import importlib.metadata
import itertools
import json
import math
import platform
from pathlib import Path
from typing import Any
import numpy as np
from scipy.stats import qmc
from turboblade import blade_core as core
from turboblade.version import APP_VERSION, PROJECT_SCHEMA_VERSION, STUDY_SCHEMA_VERSION
from .models import ProjectInput, StudySpec

ROOT=Path(__file__).resolve().parents[1]
# meta is text for people, not shape. output_layers is output resolution, as span_samples: it goes to the build id.
GEOMETRY_EXCLUDED={'name','design_point','gas','chord_samples','span_samples','point_distribution','meta','output_layers'}
BLOCKED_GEOMETRY_ROOTS={'name','schema_version','units','design_point','gas','chord_samples','span_samples','point_distribution','meta','output_layers'}
MAX_CASES=1024


def clean_json(value: Any) -> Any:
    """Reject NaN/Infinity and unreasonable recursive data, before hashing/writing."""
    text=json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False,ensure_ascii=True)
    if len(text)>2_000_000: raise core.DesignError('Object exceeds 2 MB')
    return json.loads(text)


def numeric_canonical(value):
    # 1 and 1.0 denote the same numeric parameter; bool is not a number here.
    if isinstance(value,float):
        if not math.isfinite(value): raise core.DesignError('Nonfinite numeric input')
        return int(value) if value.is_integer() else value
    if isinstance(value,list):return [numeric_canonical(x) for x in value]
    if isinstance(value,dict):return {k:numeric_canonical(v) for k,v in value.items()}
    return value


def digest(value: Any)->str:
    return hashlib.sha256(json.dumps(numeric_canonical(clean_json(value)),sort_keys=True,
                        separators=(',',':'),allow_nan=False).encode()).hexdigest()


def sha_file(p:Path)->str:
    h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
    return h.hexdigest()


def environment()->dict:
    versions={}
    for name in ('cadquery','cadquery-ocp','numpy','scipy'):
        try: versions[name]=importlib.metadata.version(name)
        except importlib.metadata.PackageNotFoundError: versions[name]='not-installed'
    return {'app_version':APP_VERSION,'python':platform.python_version(),
            'platform':platform.system(),'machine':platform.machine(),'packages':versions,
            'geometry_sources':{n:sha_file(ROOT/'turboblade'/n) for n in ('blade_core.py','manufacturing.py','runner_cone.py','passage_regions.py')}}


def tokens(path:str)->list[str]:
    if not isinstance(path,str) or not path.startswith('/') or path=='/':
        raise core.DesignError('Use a nonempty absolute JSON pointer')
    ts=path[1:].split('/')
    if any('~' in t.replace('~0','').replace('~1','') for t in ts):
        raise core.DesignError('Invalid JSON-pointer escaping')
    return [t.replace('~1','/').replace('~0','~') for t in ts]


def get_path(obj:Any,path:str)->Any:
    cur=obj
    try:
        for t in tokens(path):
            if isinstance(cur,list):
                if not t.isdigit() or (len(t)>1 and t[0]=='0'):raise ValueError()
                cur=cur[int(t)]
            elif isinstance(cur,dict):cur=cur[t]
            else:raise ValueError()
    except (KeyError,IndexError,ValueError,TypeError):
        raise core.DesignError('Target does not exist: '+path) from None
    return cur


def set_path(obj:Any,path:str,value:Any):
    ts=tokens(path);cur=obj
    for t in ts[:-1]:cur=cur[int(t)] if isinstance(cur,list) else cur[t]
    if isinstance(cur,list):cur[int(ts[-1])]=value
    else:cur[ts[-1]]=value


def project_document(data:ProjectInput)->dict:
    d=core.normalize(data.design)
    screen=core.validate(d)
    body={'schema_version':PROJECT_SCHEMA_VERSION,'name':data.name,
          'description':data.description,'design':d,'created_with':environment()}
    return {'project_id':digest(body),**body,'validation':screen}


def identities(design:dict,operating:dict,simulation:dict,kind:str,env:dict)->dict:
    d=core.normalize(design)
    geom={k:v for k,v in d.items() if k not in GEOMETRY_EXCLUDED}
    geom=copy.deepcopy(geom)
    for sp in geom.get('splitters',[]):sp.pop('name',None)
    # A switched-off cone is kept for the user but is not shape: same geometry_id as without it.
    if 'runner_cone' in geom and not geom['runner_cone']['enabled']:geom.pop('runner_cone')
    if 'passage_regions' in geom:
        # Present regions replace the straight extensions as shape; an enabled cone owns the hub outlet.
        geom.pop('extensions')
        if 'runner_cone' in geom:geom['passage_regions']['outlet'].pop('hub')
    gid=digest({'geometry_schema':d['schema_version'],'parameters':geom})
    resolution={k:d[k] for k in ('chord_samples','span_samples','point_distribution')}
    if 'output_layers' in d:resolution['output_layers']=d['output_layers']
    bid=digest({'geometry_id':gid,'resolution':resolution,'kind':kind,'generator':env})
    cid=digest({'build_id':bid,'operating':operating,'simulation':simulation})
    return {'geometry_id':gid,'build_id':bid,'case_id':cid,'design_id':core.design_hash(d)}


def validate_targets(base:dict,spec:StudySpec):
    for var in spec.variables:
        for b in var.bindings:
            if var.domain=='geometry' and tokens(b.path)[0] in BLOCKED_GEOMETRY_ROOTS:
                raise core.DesignError('Not a study geometry variable: '+b.path)
            if var.domain=='geometry':
                key=tokens(b.path)[0]
                active={'beta'} if base['mode']=='beta' else {'theta'} if base['mode']=='theta' else {'side1','side2'}
                if key in {'beta','theta','side1','side2'} and key not in active:
                    raise core.DesignError('Inactive angle law in current mode: '+b.path)
            target=base if var.domain=='geometry' else spec.operating
            old=get_path(target,b.path)
            if isinstance(old,(dict,list)) or old is None:
                raise core.DesignError('Bindings must target existing scalar leaves: '+b.path)
            if var.kind!='choice' and (isinstance(old,bool) or not isinstance(old,(float,int))):
                raise core.DesignError('Numeric variable targets a nonnumeric leaf: '+b.path)
            if var.kind=='choice':
                for v in var.values:
                    if type(old) is bool and type(v) is not bool:raise core.DesignError('Boolean choices required')
                    if isinstance(old,str) and not isinstance(v,str):raise core.DesignError('String choices required')


def sample_values(spec:StudySpec)->list[dict]:
    vs=spec.variables
    if not vs:return [{}]
    if spec.method=='manual':
        rows=spec.manual_points
    elif spec.method=='grid':
        axes=[]
        for v in vs:
            a=v.values if v.kind=='choice' else np.linspace(v.low,v.high,v.levels).tolist()
            if v.kind=='int':a=sorted(set(int(round(x)) for x in a))
            axes.append(a)
        size=math.prod(map(len,axes))
        if size>MAX_CASES:raise core.DesignError(f'Grid has {size} points; limit is {MAX_CASES}')
        rows=[dict(zip([v.name for v in vs],p)) for p in itertools.product(*axes)]
    else:
        if spec.method=='lhs':u=qmc.LatinHypercube(len(vs),seed=spec.seed).random(spec.samples)
        elif spec.method=='sobol':u=qmc.Sobol(len(vs),scramble=True,seed=spec.seed).random_base2(int(math.log2(spec.samples)))
        else:u=np.random.default_rng(spec.seed).random((spec.samples,len(vs)))
        rows=[]
        for r in u:
            vals={}
            for v,x in zip(vs,r):
                if v.kind=='choice':val=v.values[min(len(v.values)-1,int(x*len(v.values)))]
                elif v.kind=='int':val=int(v.low)+min(int(v.high-v.low),int(x*(v.high-v.low+1)))
                else:val=float(v.low+x*(v.high-v.low))
                vals[v.name]=val
            rows.append(vals)
    for row in rows:
        if set(row)!={v.name for v in vs}:raise core.DesignError('Manual point has unknown or missing variables')
        for v in vs:
            x=row[v.name]
            if v.kind=='choice':
                if not any(type(x)==type(y) and x==y for y in v.values):raise core.DesignError('Invalid choice '+v.name)
            else:
                if isinstance(x,bool) or not isinstance(x,(int,float)) or not math.isfinite(x):raise core.DesignError('Numeric point required')
                if not v.low<=x<=v.high:raise core.DesignError('Point outside variable bounds: '+v.name)
                if v.kind=='int' and int(x)!=x:raise core.DesignError('Integer point required')
    return rows


def plan(project:dict,spec:StudySpec)->dict:
    base=core.normalize(project['design']);validate_targets(base,spec)
    env=environment();rows=sample_values(spec);cases=[];seen={}
    for index,values in enumerate(rows):
        d=copy.deepcopy(base);op=copy.deepcopy(spec.operating)
        errors=[]
        for c in spec.constraints:
            lhs=sum(k*float(values[n]) for n,k in c.coefficients.items())
            ok=lhs<=c.rhs+c.tolerance if c.relation=='le' else lhs>=c.rhs-c.tolerance if c.relation=='ge' else abs(lhs-c.rhs)<=c.tolerance
            if not ok:errors.append('Constraint rejected: '+c.name)
        for v in spec.variables:
            for b in v.bindings:
                target=d if v.domain=='geometry' else op
                old=get_path(target,b.path);x=values[v.name]
                new=x if v.kind=='choice' else b.factor*x+b.offset
                if b.operation=='add':new=old+new
                if b.operation=='scale':new=old*new
                if type(old) is int and not isinstance(new,bool) and isinstance(new,(int,float)) and float(new).is_integer():new=int(new)
                set_path(target,b.path,new)
        ids={'geometry_id':None,'build_id':None,'case_id':digest({'invalid_candidate':index,'values':values}),'design_id':None}
        try:
            d=core.normalize(d)
            ids=identities(d,op,spec.simulation,spec.cad.kind,env)
        except (core.DesignError,ValueError,TypeError,KeyError) as exc:errors.append(str(exc))
        status='REJECTED' if errors else 'PLANNED'
        duplicate_of=None
        if not errors:
            if ids['case_id'] in seen:status='DUPLICATE';duplicate_of=seen[ids['case_id']]
            else:seen[ids['case_id']]=index
        cases.append({'index':index,**ids,'values':values,'design':d,'operating':op,
            'simulation':copy.deepcopy(spec.simulation),'status':status,'errors':errors,
            'duplicate_of':duplicate_of,'screen':None,'artifact':None,
            'cfd_run':False,'physics_ai_trained':False})
    normalized_spec=spec.model_dump(mode='json')
    sid=digest({'schema':STUDY_SCHEMA_VERSION,'project_id':project['project_id'],'spec':normalized_spec,'generator':env})
    counts={k:sum(c['status']==k for c in cases) for k in ('PLANNED','REJECTED','DUPLICATE')}
    return {'schema_version':STUDY_SCHEMA_VERSION,'study_id':sid,'project_id':project['project_id'],
        'spec':normalized_spec,'generator':env,'cases':cases,'summary':{'points':len(cases),**counts,
        'unique_builds':len({c['build_id'] for c in cases if c['status']=='PLANNED'})},
        'note':'PLANNED is not a geometry/CAD/CFD pass. No CFD or training has run.'}


def variable_catalog(design:dict)->list[dict]:
    d=core.normalize(design);out=[]
    def visit(v,path):
        if isinstance(v,dict):
            for k,x in v.items():visit(x,path+'/'+k.replace('~','~0').replace('/','~1'))
        elif isinstance(v,list):
            for i,x in enumerate(v):visit(x,path+'/'+str(i))
        else:
            if tokens(path)[0] in BLOCKED_GEOMETRY_ROOTS:return
            unit='deg' if tokens(path)[0] in ('beta','theta','side1','side2','stacking') else 'mm' if tokens(path)[0] in ('hub','shroud','thickness','extensions','passage_regions') or tokens(path)[:2]==['runner_cone','controls'] or path.endswith('_mm') else ''
            out.append({'path':path,'value':v,'kind':'choice' if isinstance(v,(str,bool)) else 'int' if type(v) is int else 'float','unit_hint':unit})
    visit(d,'')
    return out
