"""Shared application service for HTTP, MCP and scripts. All writes stay in workspace."""
from __future__ import annotations
import copy, datetime, hashlib, json, os, re, threading, time, uuid, zipfile
from pathlib import Path
from typing import Any
from turboblade import blade_core as core

ROOT=Path(__file__).resolve().parents[1]
WORKSPACE=Path(os.environ.get('TURBOBLADE_WORKSPACE',str(ROOT/'workspace'))).resolve()
LOCK=threading.RLock()

def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def write_json(path:Path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_name(path.name+'.'+uuid.uuid4().hex+'.tmp')
    tmp.write_text(json.dumps(data,indent=2,ensure_ascii=True,allow_nan=False),encoding='utf-8')
    tmp.replace(path)
def audit(event:str,details:dict):
    WORKSPACE.mkdir(parents=True,exist_ok=True)
    with LOCK,(WORKSPACE/'events.jsonl').open('a',encoding='utf-8') as f:
        f.write(json.dumps({'time':now(),'event':event,**details},ensure_ascii=True,allow_nan=False)+'\n')
def id_path(design_id:str)->Path:
    if not isinstance(design_id,str) or not re.fullmatch(r'[0-9a-f]{64}',design_id):
        raise core.DesignError('Invalid design_id')
    return WORKSPACE/'designs'/(design_id+'.json')
def save_design(design:dict,reason:str='saved',parent:str|None=None)->dict:
    d=core.normalize(design); report=core.validate(d); did=report['design_id'];path=id_path(did)
    with LOCK:
        if not path.exists():write_json(path,d)
        audit('design_saved',{'design_id':did,'parent_id':parent,'reason':str(reason)[:500]})
    return {'design_id':did,'design':d,'validation':report,'viewer_url':'http://127.0.0.1:8765/?design='+did}
def get_design(design_id:str)->dict:
    p=id_path(design_id)
    if not p.is_file():raise core.DesignError('Design not found in this workspace')
    return json.loads(p.read_text(encoding='utf-8'))
def create_design(preset_name:str='radial_pump',name:str|None=None)->dict:
    d=core.preset(preset_name)
    if name is not None:d['name']=name
    return save_design(d,'created from '+preset_name)
def patch_design(design_id:str,changes:list,reason:str='agent patch')->dict:
    d=core.apply_patch(get_design(design_id),changes)
    return save_design(d,reason,parent=design_id)
def compare_designs(first_id:str,second_id:str)->dict:
    a=get_design(first_id);b=get_design(second_id)
    # Key union: an optional key (runner_cone) may exist on one side only; absent shows as None.
    keys=list(a)+[k for k in b if k not in a]
    return {'first_id':first_id,'second_id':second_id,'changed_fields':{k:{'before':a.get(k),'after':b.get(k)} for k in keys if a.get(k)!=b.get(k)},
            'first_geometry_screen':core.validate(a),'second_geometry_screen':core.validate(b),
            'performance_comparison':'Not available. No CFD or structural solver has been run.'}
def fluid_note(d:dict,kind:str)->str|None:
    if kind not in ('fluid','fluid_sector','periodic_fluid','periodic_both','full_fluid','full_both'):return None
    note=('Full annulus or radial sector as selected. Requested spanwise gaps and junction fillets included when kernel validation succeeds. '
          'Span-extended cutters are re-sampled; exact coincidence with standalone blades is not certified. No boundary naming, mesh or solver setup.')
    if 'runner_cone' in d and d['runner_cone']['enabled']:
        note+=(' Runner cone included: the fluid domain is the full 360 degrees and reaches the axis between the cone end and the outlet plane; '
               'a periodic sector is not available with a cone.')
    if 'passage_regions' in d:note+=' Inlet and outlet passage regions included with exact Bezier sides.'
    return note
def export_design(design_id:str,kind:str='blade')->dict:
    if kind not in core.CAD_KINDS:raise core.DesignError('Unsupported CAD kind')
    d=get_design(design_id);job=uuid.uuid4().hex;folder=WORKSPACE/'exports'/job
    folder.mkdir(parents=True,exist_ok=False)
    started=time.monotonic()
    try:
        with LOCK:
            metrics=core.export_step(d,folder/'geometry.step',kind)
            import cadquery as cq
            from turboblade import hydraulics
            sh=cq.importers.importStep(str(folder/'geometry.step')).val()
            verts,tri=tessellate_mm(sh,.25,.16)
        preview={'vertices':[list(v) for v in verts],'triangles':[list(t) for t in tri],
                 'kind':kind,'source':'STEP re-import tessellation','design_id':design_id}
        manifest={'app':'TurboBlade Lab','version':core.VERSION,'created_utc':now(),'design_id':design_id,
            'kind':kind,'units':'mm','axis':'+Z','cad':metrics,'geometry_screen':core.validate(d),
            'assumed_hydraulics':hydraulics.calculate(d),
            'elapsed_seconds':time.monotonic()-started,'external_cad_import_tested':False,'cfd_run':False,
            'fluid_domain_note':fluid_note(d,kind)}
        write_json(folder/'design.json',d);write_json(folder/'manifest.json',manifest);write_json(folder/'preview.json',preview)
        with zipfile.ZipFile(folder/'cad_package.zip','w',zipfile.ZIP_DEFLATED) as z:
            for filename in ['geometry.step','design.json','manifest.json','preview.json']:z.write(folder/filename,filename)
        audit('cad_export',{'design_id':design_id,'kind':kind,'job_id':job,'step_sha256':metrics['sha256']})
        return {'job_id':job,'design_id':design_id,'kind':kind,'metrics':metrics,
                'step_path':str(folder/'geometry.step'),'package_path':str(folder/'cad_package.zip'),
                'download_url':'/api/artifacts/'+job+'/cad_package.zip','preview_url':'/api/artifacts/'+job+'/preview.json',
                'cfd_run':False,'external_cad_import_tested':False}
    except Exception as exc:
        write_json(folder/'failure.json',{'error':str(exc),'design_id':design_id,'kind':kind})
        audit('cad_export_failed',{'design_id':design_id,'kind':kind,'job_id':job,'error':str(exc)[:500]})
        raise

PREVIEW_TOLERANCE_MM=.25        # default chordal deflection of the preview mesh

def tessellate_mm(shape,tolerance_mm:float,angular_rad:float):
    """Triangle mesh of shape with the chordal deflection in millimetres: (vertices as (x, y, z) tuples, triangles).
    Same output order as cadquery Shape.tessellate (face by face, reversed faces flipped). Shape.tessellate is not
    used: it meshes with a deflection relative to each edge size, far coarser than tolerance_mm on a large machine,
    and it remeshes some faces of an existing absolute mesh, so two matching faces get different meshes."""
    from OCP.BRepMesh import BRepMesh_IncrementalMesh
    from OCP.BRep import BRep_Tool
    from OCP.TopLoc import TopLoc_Location
    from OCP.TopAbs import TopAbs_REVERSED
    BRepMesh_IncrementalMesh(shape.wrapped,tolerance_mm,False,angular_rad,True)
    vertices=[];triangles=[];offset=0
    for f in shape.Faces():
        loc=TopLoc_Location();poly=BRep_Tool.Triangulation_s(f.wrapped,loc)
        if poly is None:continue
        trsf=loc.Transformation();flip=f.wrapped.Orientation()==TopAbs_REVERSED
        for i in range(1,poly.NbNodes()+1):
            p=poly.Node(i).Transformed(trsf);vertices.append((p.X(),p.Y(),p.Z()))
        for t in poly.Triangles():
            a,b,c=t.Value(1)+offset-1,t.Value(2)+offset-1,t.Value(3)+offset-1
            triangles.append((a,c,b) if flip else (a,b,c))
        offset+=poly.NbNodes()
    return vertices,triangles

PREVIEW_ANGULAR_RAD=.3
PREVIEW_MAX_TRIANGLES=1_500_000 # all bodies together; a finer tolerance raises an error above this
_PREVIEW_CACHE:dict={}

def mesh_body(shape,tolerance_mm:float,angular_rad:float=PREVIEW_ANGULAR_RAD,face_tags:list|None=None)->dict:
    """Tessellate one CAD body into an indexed triangle mesh. Face meshes share their edge nodes, so nodes are
    merged by position (1e-6 mm grid); closed=True when every edge has exactly two triangles in opposite directions.
    face_tags (one tag per shape.Faces() entry) sorts the triangles by tag and adds face_groups
    [{tag, first_triangle, triangle_count}] in FACE_TAGS order."""
    import numpy as np
    verts,tris=tessellate_mm(shape,tolerance_mm,angular_rad)
    owner=None
    if face_tags is not None:
        from OCP.BRep import BRep_Tool
        from OCP.TopLoc import TopLoc_Location
        counts=[]
        for f in shape.Faces():   # same face order and triangulation as Shape.tessellate
            t=BRep_Tool.Triangulation_s(f.wrapped,TopLoc_Location());counts.append(0 if t is None else t.NbTriangles())
        rank={t:k for k,t in enumerate(FACE_TAGS)}
        owner=np.repeat(np.array([rank[t] for t in face_tags],dtype=np.int64),counts)
    pts=np.array(verts,dtype=float).reshape(-1,3);tri=np.array(tris,dtype=np.int64).reshape(-1,3)
    _,first,inverse=np.unique(np.round(pts*1e6).astype(np.int64),axis=0,return_index=True,return_inverse=True)
    inverse=inverse.ravel();order=np.argsort(first);rank=np.empty_like(order);rank[order]=np.arange(len(order))
    pts=pts[first[order]];tri=rank[inverse[tri]]
    keep=(tri[:,0]!=tri[:,1])&(tri[:,1]!=tri[:,2])&(tri[:,0]!=tri[:,2]);tri=tri[keep]
    groups=None
    if owner is not None:
        owner=owner[keep];order=np.argsort(owner,kind='stable');tri=tri[order];owner=owner[order];groups=[]
        for k,t in enumerate(FACE_TAGS):
            idx=np.flatnonzero(owner==k)
            if len(idx):groups.append({'tag':t,'first_triangle':int(idx[0]),'triangle_count':int(len(idx))})
    directed=np.concatenate([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]])
    undirected=np.sort(directed,axis=1)
    _,uses=np.unique(undirected,axis=0,return_counts=True);_,dir_uses=np.unique(directed,axis=0,return_counts=True)
    closed=bool(len(tri) and np.all(uses==2) and np.all(dir_uses==1))
    a,b,c=pts[tri[:,0]],pts[tri[:,1]],pts[tri[:,2]]
    volume=float(np.einsum('ij,ij->i',a,np.cross(b,c)).sum()/6)
    return {'positions':pts.ravel().tolist(),'indices':tri.ravel().tolist(),'vertex_count':len(pts),
            'triangle_count':len(tri),'closed':closed,'mesh_volume_mm3':volume,**({'face_groups':groups} if groups is not None else {})}

# Face groups of the preview bodies. periodic_a / periodic_b: the two periodic faces (B = A rotated by +pitch about +Z);
# blade: faces that are not surfaces of revolution (blade sides, edges, tip, fillets); hub / shroud: surfaces of
# revolution on the hub or shroud wall line (both bodies: the wetted walls); inlet / outlet: other surfaces of
# revolution of the fluid, by the nearer wall end; outer: other surfaces of revolution of the solid (back plate, bore).
FACE_TAGS=('periodic_a','periodic_b','blade','hub','shroud','inlet','outlet','outer')

def _wall_lines(d):
    """[z, r] samples of the hub and the shroud wall from the inlet end to the outlet end, with both region sides."""
    import numpy as np
    from turboblade import runner_solid as rs
    hub=rs.wall_path(d,'hub');shroud=rs.wall_path(d,'shroud')
    if d.get('runner_cone',{}).get('enabled'):
        from turboblade import runner_cone
        hub=np.vstack([hub,np.asarray(runner_cone.sample(d),float)[:,:2]])
    return hub,shroud

def _seg_dist(P,Q):
    """Distance of each point of P (n x 2) to the polyline Q (m x 2)."""
    import numpy as np
    A=Q[:-1];D=Q[1:]-A;L=np.maximum((D*D).sum(1),1e-30)
    t=np.clip(((P[:,None,:]-A[None])*D[None]).sum(2)/L[None],0,1)
    return np.sqrt((((A[None]+t[...,None]*D[None])-P[:,None,:])**2).sum(2)).min(1)

def classify_faces(d:dict,shape,role:str,pitch_deg:float|None)->list:
    """One FACE_TAGS entry per shape.Faces() entry (cheap: face area, centre and type, a few face points)."""
    import numpy as np
    from OCP.BRepAdaptor import BRepAdaptor_Surface
    from OCP.GeomAbs import GeomAbs_Plane,GeomAbs_Cylinder,GeomAbs_Cone,GeomAbs_Sphere,GeomAbs_Torus,GeomAbs_SurfaceOfRevolution
    from OCP.GProp import GProp_GProps
    from OCP.BRepGProp import BRepGProp
    from turboblade import periodic_sheet as ps
    faces=shape.Faces();n=len(faces);area=np.zeros(n);cen=np.zeros((n,3));tags=[None]*n
    for k,f in enumerate(faces):
        p=GProp_GProps();BRepGProp.SurfaceProperties_s(f.wrapped,p,1e-6);c=p.CentreOfMass();area[k]=p.Mass();cen[k]=(c.X(),c.Y(),c.Z())
    size=max(float(np.hypot(cen[:,0],cen[:,1]).max()),1.) if n else 1.
    if pitch_deg:
        a=np.radians(pitch_deg);R=np.array([[np.cos(a),-np.sin(a),0],[np.sin(a),np.cos(a),0],[0,0,1]]);rc=cen@R.T
        for i in range(n):
            if tags[i] or area[i]<=0:continue
            for j in range(n):
                if j!=i and tags[j] is None and abs(area[i]-area[j])<=1e-3*max(area[i],area[j]) and np.linalg.norm(rc[i]-cen[j])<=1e-3*size:
                    tags[i],tags[j]='periodic_a','periodic_b';break
    revolved=(GeomAbs_Plane,GeomAbs_Cylinder,GeomAbs_Cone,GeomAbs_Sphere,GeomAbs_Torus,GeomAbs_SurfaceOfRevolution)
    hub,shroud=_wall_lines(d);tol=max(.05,2e-3*size)
    for k,f in enumerate(faces):
        if tags[k]:continue
        if BRepAdaptor_Surface(f.wrapped).GetType() not in revolved:tags[k]='blade';continue
        pts=ps.interior_points(f,3) or [tuple(cen[k])]
        zr=np.array([[p[2],np.hypot(p[0],p[1])] for p in pts])
        dh=float(_seg_dist(zr,hub).max());ds=float(_seg_dist(zr,shroud).max())
        if min(dh,ds)<=tol:tags[k]='hub' if dh<=ds else 'shroud'
        elif role=='solid':tags[k]='outer'
        else:
            m=zr.mean(0);di=min(np.linalg.norm(m-hub[0]),np.linalg.norm(m-shroud[0]));do=min(np.linalg.norm(m-hub[-1]),np.linalg.norm(m-shroud[-1]))
            tags[k]='inlet' if di<=do else 'outlet'
    return tags

def export_preview(choice:str,design_id:str|None=None,design:dict|None=None,tolerance_mm:float=PREVIEW_TOLERANCE_MM)->dict:
    """Tessellated meshes of exactly the bodies that blade_export writes for an export choice (same CAD shapes)."""
    if (design_id is None)==(design is None):raise core.DesignError('Give exactly one of design_id or design')
    if choice not in core.EXPORT_CHOICE_IDS:raise core.DesignError('Unknown export choice; use one of '+', '.join(core.EXPORT_CHOICE_IDS))
    tolerance_mm=float(tolerance_mm)
    if not .02<=tolerance_mm<=5:raise core.DesignError('tolerance_mm must be 0.02..5 mm')
    d=core.normalize(get_design(design_id) if design is None else design);did=core.validate(d)['design_id']
    key=(did,choice,tolerance_mm)
    if key in _PREVIEW_CACHE:return {**_PREVIEW_CACHE[key],'cached':True}
    started=time.monotonic()
    with LOCK:
        bodies,report=core.export_bodies(d,choice)
        cad_seconds=time.monotonic()-started
        out=[];total=0
        pitch=360/d['blade_count'] if choice.startswith('periodic') else None
        group_seconds=0.
        for b in bodies:
            t0=time.monotonic();tags=classify_faces(d,b['shape'],b['role'],pitch);group_seconds+=time.monotonic()-t0
            m=mesh_body(b['shape'],tolerance_mm,face_tags=tags);total+=m['triangle_count']
            if total>PREVIEW_MAX_TRIANGLES:
                raise core.DesignError('Preview mesh exceeds %d triangles; use a larger tolerance_mm than %g'%(PREVIEW_MAX_TRIANGLES,tolerance_mm))
            out.append({'name':b['name'],'role':b['role'],'cad_volume_mm3':core.cad_metrics(b['shape'])['volume_mm3'],
                        'surface_area_mm2':float(b['shape'].Area()),**m})
    result={'design_id':did,'choice':choice,'bodies':out,'units':'mm','axis':'+Z',
            'tolerance_mm':tolerance_mm,'angular_tolerance_rad':PREVIEW_ANGULAR_RAD,'triangle_count':total,
            'max_triangles':PREVIEW_MAX_TRIANGLES,'source':'Same CAD bodies as blade_export, tessellated before STEP writing',
            'periodic':{'pitch_deg':pitch,'axis':'+Z','copies_max':d['blade_count']} if pitch else None,
            'face_tags':list(FACE_TAGS),'face_group_seconds':group_seconds,
            'features':report,'cad_seconds':cad_seconds,'elapsed_seconds':time.monotonic()-started,'cached':False}
    if len(_PREVIEW_CACHE)>=8:_PREVIEW_CACHE.pop(next(iter(_PREVIEW_CACHE)))
    _PREVIEW_CACHE[key]=result
    return result

def artifact_path(job_id:str,filename:str)->Path:
    if not re.fullmatch(r'[0-9a-f]{32}',job_id) or filename not in ('geometry.step','cad_package.zip','preview.json','manifest.json','design.json'):
        raise core.DesignError('Invalid artifact reference')
    p=WORKSPACE/'exports'/job_id/filename
    if not p.is_file():raise core.DesignError('Artifact not found')
    return p


def velocity_triangles(design_id:str)->dict:
    from turboblade import hydraulics
    result=hydraulics.calculate(get_design(design_id))
    return {'design_id':design_id,'result':result}

def fit_edge_angles(design_id:str,reason:str='explicit flow-angle fit')->dict:
    from turboblade import hydraulics
    result=hydraulics.fit_edge_angles(get_design(design_id))
    saved=save_design(result['design'],reason,parent=design_id)
    return {**saved,'changes':result['changes'],'hydraulics_before':result['before'],'hydraulics_after':result['after']}


def clearance_check(design_id: str) -> dict:
    from turboblade.manufacturing import cad_clearance
    with LOCK:
        result=cad_clearance(get_design(design_id))
    audit('cad_clearance',{'design_id':design_id,'minimum_distance_mm':result['minimum_distance_mm']})
    return {'design_id':design_id,**result}
