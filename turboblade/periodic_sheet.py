"""Curved periodic cut surfaces for one blade passage, mm, axis +Z.

Surface A is a graph over the meridional (z, r) plane: A = {(r cos t, r sin t, z) : t = theta_A(z, r)}.
Surface B is A rotated by one pitch about +Z (built with `rotate`, so B is the exact image of A).
A graph cannot fold, so A and B do not cross for r > 0. The cut is periodic by construction for any blade wrap.

theta_A(z, r):
- Blade zone (span v = -0.12 .. 1.12, chord u = 0 .. 1): camber theta(u, v) - pitch/2 (mid passage).
- Beyond LE and TE, along each span line of the passage (wall part, inlet/outlet side curve, then a straight
  continuation through the margin): tangent blend theta(s) = theta_edge + slope_edge * L * (1 - exp(-s/L)),
  s = meridional distance from the edge, L = 0.25 x meridional chord of that span line. The field is C1 at LE/TE.
- Elsewhere in the rectangle: Laplace fill (5-point stencil, zero normal gradient on the rectangle boundary).
A geometric construction for CAD export, not a mesh topology or a hydraulic recommendation.
"""
from __future__ import annotations
import math
import numpy as np
from turboblade import blade_core as core

SPAN_EXTENSION=.12   # same span extension as the blade cutters of manufacturing._fluid_domain
BLEND_FRACTION=.25   # L = BLEND_FRACTION x meridional chord of the span line
GRID=161             # angle-field grid points per direction
SHEET_POINTS=41      # B-spline interpolation points per direction
PATH_POINTS=121      # points per beyond-edge span line
ON_SHEET_MM=1e-5     # a face lies on a sheet when its interior points are this close
SHEET_BLADE_MIN_MM=.1
REFUSAL_TOUCH='The periodic surface touches a blade; check blade overlap (clearance check)'


def margin(size_mm):
    """Rectangle margin beyond the bodies: max(10 mm, 0.1 x body size)."""
    return max(10.,.1*float(size_mm))


def box_for(bb,r_min=2.):
    """(z0, z1, r0, r1) rectangle that holds a CadQuery bounding box with the margin rule."""
    rmax=max(abs(bb.xmin),abs(bb.xmax),abs(bb.ymin),abs(bb.ymax))
    m=margin(max(bb.zlen,2*rmax))
    return (bb.zmin-m,bb.zmax+m,float(r_min),rmax+m)


def _side(d,end,wall,n=81):
    """[z, r] side samples from the wall end to the side end (straight extension or region Bezier)."""
    from turboblade import passage_regions as pr
    if pr.KEY in d:return pr.sample(d,end,wall,n)
    a,b=pr.straight_end(d,end,wall);t=np.linspace(0,1,n)[:,None]
    return a*(1-t)+b*t


def last_splitter(d):
    """Index (1-based blade index) and pitch fraction of the splitter nearest the next main blade, or (0, 0.)."""
    if not d['splitters']:return 0,0.
    k=int(np.argmax([s['pitch_fraction'] for s in d['splitters']]));return k+1,float(d['splitters'][k]['pitch_fraction'])


def mid_offset(d):
    """Zone offset of the cut from the main camber, rad: -pitch/2 without splitters; with splitters
    -(1 - f)/2 x pitch, the mid line between the last splitter (pitch fraction f) and the next main blade."""
    pitch=2*math.pi/d['blade_count'];_,f=last_splitter(d)
    return -pitch/2 if not d['splitters'] else -(1-f)/2*pitch


def _splitter_shift(d,g):
    """delta/2 per zone point, delta = theta_split - theta_main - f x pitch inside the last splitter's chord, 0 outside.
    Zero for a splitter with the main blade's angles and no angle offset."""
    i,f=last_splitter(d);gs=core.sample(d,SPAN_EXTENSION,i);pitch=2*math.pi/d['blade_count']
    out=np.zeros_like(g['theta'])
    for j in range(len(g['v'])):
        u=np.asarray(g['actual_u'][j]);us=np.asarray(gs['actual_u'][j])
        inside=(u>=us[0]-1e-12)&(u<=us[-1]+1e-12)
        delta=np.interp(u,us,gs['theta'][j])-g['theta'][j]-f*pitch
        out[j]=np.where(inside,delta/2,0.)
    return out


def _rows(d,blade_index=0,offset=0.,extra_mm=0.):
    """Scattered zone points [z, r] and theta values: the blade zone and the blended beyond-edge span lines.
    Also returns the closed zone polygon and per-row edge data for checks."""
    g=core.sample(d,SPAN_EXTENSION,blade_index);mer=g['meridional'];th=g['theta']+offset;v=g['v'];ua=g['actual_u']
    if blade_index==0 and d['splitters']:th=th+_splitter_shift(d,g)
    kh,ks=d['meridional_types']['hub'],d['meridional_types']['shroud']
    sides={(e,w):_side(d,e,w) for e in ('inlet','outlet') for w in ('hub','shroud')}
    rows=[];edges=[]
    for j in range(len(v)):
        m=np.r_[0,np.cumsum(np.linalg.norm(np.diff(mer[j],axis=0),axis=1))];chord=m[-1];L=BLEND_FRACTION*chord
        dth=np.gradient(th[j],m,edge_order=2)
        parts=[]
        for end,i,u_edge,sgn in (('inlet',0,ua[j][0],-1.),('outlet',-1,ua[j][-1],1.)):
            p_edge=mer[j][i]
            uu=np.linspace(u_edge,0. if end=='inlet' else 1.,41)
            h=core.mer_curve(d['hub'],uu,kh);s=core.mer_curve(d['shroud'],uu,ks)
            # Fraction between hub and shroud that reproduces this span line at its edge.
            sh=s[0]-h[0];f=float(np.dot(p_edge-h[0],sh)/max(np.dot(sh,sh),1e-12))
            wallp=h*(1-f)+s*f
            sidep=sides[end,'hub']*(1-f)+sides[end,'shroud']*f
            tdir=sidep[-1]-sidep[-2];tdir=tdir/max(np.linalg.norm(tdir),1e-12)
            cont=sidep[-1]+np.linspace(0,1,21)[1:,None]*tdir*extra_mm
            path=np.vstack([p_edge,wallp[1:],sidep[1:],cont])
            keep=np.r_[True,np.linalg.norm(np.diff(path,axis=0),axis=1)>1e-9];path=path[keep]
            ss=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]
            # Same point count on every row (structured zone mesh), dense near the edge.
            st=ss[-1]*np.linspace(0,1,PATH_POINTS)**2
            path=np.c_[np.interp(st,ss,path[:,0]),np.interp(st,ss,path[:,1])];ss=st
            slope=sgn*dth[i]          # d theta / d s in the outward direction
            val=th[j][i]+slope*L*(1-np.exp(-ss/L))
            parts.append((path[1:],val[1:]))
            edges.append({'row':j,'end':end,'point':p_edge,'theta':th[j][i],'slope':slope,'L':L,'path':path})
        up,dn=parts
        rows.append((np.vstack([up[0][::-1],mer[j],dn[0]]),np.r_[up[1][::-1],th[j],dn[1]]))
    pts=np.array([r[0] for r in rows]);val=np.array([r[1] for r in rows])
    poly=np.concatenate([pts[0],pts[1:,-1],pts[-1,::-1],pts[-2:0:-1,0]])
    for e in edges:e['column']=len(rows[0][0])-len(mer[0])-len(parts[1][0]) if e['end']=='inlet' else len(rows[0][0])-len(parts[1][0])-1
    return pts,val,poly,edges


def _inside(poly,P):
    x,y=P[:,0],P[:,1];res=np.zeros(len(P),bool);n=len(poly)
    for i in range(n):
        x1,y1=poly[i];x2,y2=poly[(i+1)%n]
        res^=((y1>y)!=(y2>y))&(x<(x2-x1)*(y-y1)/(y2-y1+1e-300)+x1)
    return res


def angle_field(d,box,n=GRID,blade_index=0):
    """theta_A on an n x n grid over box = (z0, z1, r0, r1). Returns (z, r, T[i_z, j_r], zone mask) in radians."""
    import scipy.sparse as sp, scipy.sparse.linalg as spl
    from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
    d=core.normalize(d)
    if d.get('runner_cone',{}).get('enabled'):raise core.DesignError(getattr(core,'CONE_SECTOR_REFUSAL','Periodic surfaces are not available with the runner cone'))
    pitch=2*math.pi/d['blade_count']
    extra=1.5*max(box[1]-box[0],box[3]-box[2])
    pts,val,poly,_=_rows(d,blade_index,mid_offset(d),extra)
    z=np.linspace(box[0],box[1],n);r=np.linspace(box[2],box[3],n);Zg,Rg=np.meshgrid(z,r,indexing='ij')
    P=np.c_[Zg.ravel(),Rg.ravel()];zone=_inside(poly,P)
    flat=pts.reshape(-1,2);fv=val.ravel()
    T0=np.zeros(len(P));T0[zone]=LinearNDInterpolator(flat,fv)(P[zone])
    bad=zone&~np.isfinite(T0);T0[bad]=NearestNDInterpolator(flat,fv)(P[bad])
    # Laplace fill with Dirichlet values in the zone, zero normal gradient on the rectangle boundary.
    idx=np.arange(n*n).reshape(n,n);hz=z[1]-z[0];hr=r[1]-r[0]
    rows=[idx.ravel()[zone]];cols=[idx.ravel()[zone]];vals=[np.ones(zone.sum())];diag=np.zeros(n*n)
    free=~zone.reshape(n,n)
    for di,dj,h in ((1,0,hz),(-1,0,hz),(0,1,hr),(0,-1,hr)):
        I,J=np.nonzero(free);II,JJ=I+di,J+dj;ok=(II>=0)&(II<n)&(JJ>=0)&(JJ<n)
        k=idx[I[ok],J[ok]];w=np.full(ok.sum(),1/h/h)
        rows.append(k);cols.append(idx[II[ok],JJ[ok]]);vals.append(-w);np.add.at(diag,k,w)
    k=idx[free];rows.append(k);cols.append(k);vals.append(diag[k])
    A=sp.csr_matrix((np.concatenate(vals),(np.concatenate(rows),np.concatenate(cols))),shape=(n*n,n*n))
    b=np.where(zone,T0,0.)
    T=spl.spsolve(A.tocsc(),b).reshape(n,n)
    return z,r,T,zone.reshape(n,n)


def field_function(z,r,T):
    """Smooth theta_A(z, r): cubic spline through the grid field (the function that the sheet samples)."""
    from scipy.interpolate import RectBivariateSpline
    return RectBivariateSpline(z,r,T,kx=3,ky=3)


def sheet_a(d,box,points=SHEET_POINTS,blade_index=0):
    """Face A: B-spline surface through points x points samples of theta_A. Returns (face, field function)."""
    z,r,T,_=angle_field(d,box,blade_index=blade_index)
    f=field_function(z,r,T)
    zz=np.linspace(z[0],z[-1],points);rr=np.linspace(r[0],r[-1],points)
    TT=f(zz,rr);Zm,Rm=np.meshgrid(zz,rr,indexing='ij')
    return core._surface(np.stack([Rm*np.cos(TT),Rm*np.sin(TT),Zm],axis=2))[1],f


def sheet_b(face_a,blade_count):
    """Face B: face A rotated by one pitch about +Z."""
    return face_a.rotate((0,0,0),(0,0,1),360./blade_count)


def sheets(d,box):
    """(A, B) for a design and a rectangle from box_for()."""
    a,_=sheet_a(d,box);return a,sheet_b(a,core.normalize(d)['blade_count'])


def split_sector(body,face_a,face_b,blade_count,expected_pieces=2):
    """Split a full-360 solid with A and B in one BRepAlgoAPI_Splitter call. Returns (sector, report).
    The sector is the piece with volume closest to V/Z. Gate: piece count, valid, one solid, |Z V_s - V|/V < 1e-4."""
    import cadquery as cq
    from OCP.BRepAlgoAPI import BRepAlgoAPI_Splitter
    from turboblade.runner_solid import volume   # one volume rule (adaptive Gauss, eps 1e-10) for the gate and the runner
    from OCP.TopTools import TopTools_ListOfShape
    args=TopTools_ListOfShape();args.Append(body.wrapped)
    tools=TopTools_ListOfShape();tools.Append(face_a.wrapped);tools.Append(face_b.wrapped)
    s=BRepAlgoAPI_Splitter();s.SetArguments(args);s.SetTools(tools);s.Build()
    if not s.IsDone():raise core.DesignError('Periodic surface split failed in the kernel')
    pieces=cq.Shape.cast(s.Shape()).Solids()
    if len(pieces)!=expected_pieces:raise core.DesignError('Periodic surface split gave %d pieces, expected %d'%(len(pieces),expected_pieces))
    V=volume(body);vols=[volume(p) for p in pieces]
    i=int(np.argmin([abs(x-V/blade_count) for x in vols]));sector=pieces[i]
    err=abs(vols[i]*blade_count-V)/V
    if not sector.isValid() or len(sector.Solids())!=1 or err>1e-4:
        raise core.DesignError('Periodic-sector volume/solid gate failed (relative volume error %.2e)'%err)
    return sector,{'pieces':len(pieces),'volume_full':V,'volume_sector':vols[i],'rel_err':float(err)}


def split_runner_sector(runner,union,fluid_sector,face_a,face_b,blade_count):
    """Runner sector made like the runner itself (runner = W minus fluid): W is split by A and B once, and the fluid sector
    is cut out of the W sector. The edge where a sheet meets a wall shared by fluid and runner then has the fluid
    sector's geometry in both bodies, not two curves a few micrometres apart that a later fuse would merge into a bad curve.
    One solid, as for the full runner, and the volume gate of split_sector. Returns (sector, report)."""
    from turboblade.runner_solid import volume
    w_sector,_=split_sector(union,face_a,face_b,blade_count)
    pieces=w_sector.cut(fluid_sector).Solids()
    if len(pieces)!=1:raise core.DesignError('Periodic runner sector gave %d solids, expected 1'%len(pieces))
    sector=pieces[0];V=volume(runner);v=volume(sector);err=abs(v*blade_count-V)/V
    if not sector.isValid() or err>1e-4:
        raise core.DesignError('Periodic-sector volume/solid gate failed (relative volume error %.2e)'%err)
    return sector,{'pieces':1,'volume_full':V,'volume_sector':v,'rel_err':float(err)}


def interior_points(face,n=7):
    """Points of the face interior (classifier IN) on an n x n grid of its UV bounds."""
    from OCP.BRepTools import BRepTools
    from OCP.BRepClass import BRepClass_FaceClassifier
    from OCP.BRepAdaptor import BRepAdaptor_Surface
    from OCP.TopAbs import TopAbs_IN
    from OCP.gp import gp_Pnt2d
    u0,u1,v0,v1=BRepTools.UVBounds_s(face.wrapped);srf=BRepAdaptor_Surface(face.wrapped);out=[]
    tol=1e-7
    for a in np.linspace(0,1,n+2)[1:-1]:
        for b in np.linspace(0,1,n+2)[1:-1]:
            uv=gp_Pnt2d(u0+a*(u1-u0),v0+b*(v1-v0))
            if BRepClass_FaceClassifier(face.wrapped,uv,tol).State()==TopAbs_IN:
                p=srf.Value(uv.X(),uv.Y());out.append((p.X(),p.Y(),p.Z()))
    return out


def _dist(p,shape):
    import cadquery as cq
    from OCP.BRepExtrema import BRepExtrema_DistShapeShape
    q=BRepExtrema_DistShapeShape(cq.Vertex.makeVertex(*p).wrapped,shape.wrapped);q.Perform();return q.Value()


def faces_on(sector,sheet,n=3):
    """Sector faces whose interior sample points (up to n x n, classifier IN) lie within ON_SHEET_MM of sheet."""
    out=[]
    for f in sector.Faces():
        pts=interior_points(f,n) or interior_points(f,9)[:9]
        if pts and all(_dist(p,sheet)<ON_SHEET_MM for p in pts):out.append(f)
    return out


def _area(face):
    from OCP.BRepGProp import BRepGProp
    from OCP.GProp import GProp_GProps
    p=GProp_GProps();BRepGProp.SurfaceProperties_s(face.wrapped,p,1e-9);return float(p.Mass())


def _edge_points(faces,per_edge=40):
    out=[]
    for f in faces:
        for e in f.Edges():
            out+=[e.positionAt(t).toTuple() for t in np.linspace(0,1,per_edge)]
    return out


def periodic_match(sector,face_a,face_b,blade_count):
    """Periodicity of the sector cut. Rotate the faces on A by one pitch and compare with the faces on B:
    adaptive area (1e-9), boundary distance both ways (edge sample points to the other face set's edges),
    interior distance both ways (classifier-IN points to the other face set). Returns a dict, mm and relative."""
    import cadquery as cq
    fa=faces_on(sector,face_a);fb=faces_on(sector,face_b)
    if not fa or not fb:return {'faces_a':len(fa),'faces_b':len(fb)}
    rot=[f.rotate((0,0,0),(0,0,1),360./blade_count) for f in fa]
    ca,cb=cq.Compound.makeCompound(rot),cq.Compound.makeCompound(fb)
    ea=cq.Compound.makeCompound([e for f in rot for e in f.Edges()]);eb=cq.Compound.makeCompound([e for f in fb for e in f.Edges()])
    aa=sum(_area(f) for f in rot);ab=sum(_area(f) for f in fb)
    bd=max(max(_dist(p,eb) for p in _edge_points(rot)),max(_dist(p,ea) for p in _edge_points(fb)))
    idist=max(max(_dist(p,cb) for f in rot for p in interior_points(f)),max(_dist(p,ca) for f in fb for p in interior_points(f)))
    tol=max([e.wrapped.TShape().Tolerance() if hasattr(e.wrapped.TShape(),'Tolerance') else 0. for f in fa+fb for e in f.Edges()]+[0.])
    return {'faces_a':len(fa),'faces_b':len(fb),'area_a':aa,'area_b':ab,'area_rel':abs(aa-ab)/max(aa,ab),
            'boundary_mm':float(bd),'interior_mm':float(idist),'edge_tol_mm':float(tol)}


def sheet_blade_distance(d,face):
    """Minimum distance from the face to every blade cutter (span-extended as in the fluid domain), mm.
    Measured to the blade shell: to the solid the kernel reports 0 (inside) for a face that lies in the volume
    of the blade's bounding region without touching it."""
    from OCP.BRepExtrema import BRepExtrema_DistShapeShape
    d=core.normalize(d);m=d['manufacturing']
    ext=[SPAN_EXTENSION if m['clearance'][k+'_mm']==0 else 0. for k in ('hub','shroud')]
    best=math.inf
    for i in range(1+len(d['splitters'])):
        blade=core.make_blade(d,ext,i).Shells()[0]
        for k in range(d['blade_count']):
            q=BRepExtrema_DistShapeShape(face.wrapped,blade.rotate((0,0,0),(0,0,1),k*360/d['blade_count']).wrapped);q.Perform()
            best=min(best,q.Value())
    return float(best)


def check_clear(d,face_a):
    """Refuse when the sheet comes within SHEET_BLADE_MIN_MM of a blade. Returns the distance."""
    dist=sheet_blade_distance(d,face_a)
    if dist<=SHEET_BLADE_MIN_MM:raise core.DesignError(REFUSAL_TOUCH)
    return dist


def _face_normal(face,f,zq,rq):
    """Unit normal of the B-spline face at the sheet point over (z, r)."""
    import cadquery as cq
    t=float(f.ev(zq,rq));n=face.normalAt(cq.Vector(rq*math.cos(t),rq*math.sin(t),zq));return np.array(n.toTuple())


def _plane_normal(P,T):
    """Normal (local frame) of the least-squares plane theta = a + b z + c r through zone points, at their centre."""
    A=np.c_[np.ones(len(P)),P];a,bz,cr=np.linalg.lstsq(A,T,rcond=None)[0];rq=float(P[:,1].mean())
    n=np.array([rq*cr,-1.,rq*bz]);return n/np.linalg.norm(n)


def edge_crease_deg(d,face=None,f=None,delta_mm=.25):
    """Largest normal-angle jump across the LE and TE lines inside the passage (span 0..1), degrees.
    zone: one-sided least-squares planes of the field rule (3 rows x 3 points each side of the edge).
    sheet: normal angle of face A between -h and +h along the span line, h = delta and 2 delta, extrapolated
    linearly to h = 0 (only with face and its field function f)."""
    dn=core.normalize(d);pts,val,_,edges=_rows(dn,0,0.,0.)
    v=core.sample(dn,SPAN_EXTENSION)['v'];zone=0.;sheet=0.
    for e in edges:
        j=e['row'];c=e['column']
        if not 0<=v[j]<=1:continue
        jj=slice(max(j-1,0),j+2);inner=slice(c,c+3) if e['end']=='inlet' else slice(c-2,c+1)
        outer=slice(c-2,c+1) if e['end']=='inlet' else slice(c,c+3)
        n1=_plane_normal(pts[jj,inner].reshape(-1,2),val[jj,inner].ravel());n2=_plane_normal(pts[jj,outer].reshape(-1,2),val[jj,outer].ravel())
        zone=max(zone,float(np.degrees(np.arccos(np.clip(n1@n2,-1,1)))))
        if face is not None and f is not None:
            p=e['point'];o=e['path'][1]-p;o/=np.linalg.norm(o)
            ang=[]
            for h in (delta_mm,2*delta_mm):
                n1,n2=(_face_normal(face,f,*(p+s*h*o)) for s in (1,-1))
                ang.append(float(np.degrees(np.arccos(np.clip(n1@n2,-1,1)))))
            # A smooth surface turns in proportion to the step; a crease keeps a constant jump. Extrapolate to step 0.
            sheet=max(sheet,2*ang[0]-ang[1])
    return {'zone_deg':zone,'sheet_deg':sheet}


def sheet_margin_mm(box,bb):
    """Smallest distance from the body bounding box to the rectangle edge (z both ends, outer radius)."""
    rmax=max(abs(bb.xmin),abs(bb.xmax),abs(bb.ymin),abs(bb.ymax))
    return float(min(bb.zmin-box[0],box[1]-bb.zmax,box[3]-rmax))
