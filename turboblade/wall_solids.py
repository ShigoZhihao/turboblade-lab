"""Optional hub solid and shroud solid, designed by the user in the meridional (z,r) plane, mm, axis +Z.
The tool does not estimate these shapes. It only checks them and offers a geometric start shape.

Both keys have the same form: {enabled, inlet_t, outlet_t, segments}.
Wall path W(t) of a wall (the curve that the flow envelope uses):
    t in [-1, 0): inlet side at side parameter s = -t (s = 0 wall end, s = 1 side end)
    t in [0, 1]:  the wall at u = t
    t in (1, 2]:  outlet side at s = t - 1
The side is the passage_regions Bezier when that key is present, else the straight extension (linear in s).
Closed profile = W from inlet_t to outlet_t + a closing chain of Bezier segments from W(outlet_t) back to
W(inlet_t). The anchors are not stored as points, so wall and region edits carry them.
An enabled runner cone owns the hub outlet side: the hub profile then starts its chain at W(1). The stored
outlet_t is still checked with the cone off, so turning the cone off cannot fail later.
Mirrored in web/geometry.js (solidDefault and the solid checks); keep both equal.
A geometric construction and screen, not a mechanical design check.
"""
from __future__ import annotations
import math
import numpy as np
from turboblade import blade_core as core

KEYS=('hub_solid','shroud_solid')
FIELDS={'enabled','inlet_t','outlet_t','segments'}
WALL={'hub_solid':'hub','shroud_solid':'shroud'}
BODY={'hub_solid':'Hub solid','shroud_solid':'Shroud solid'}
SIDE={'hub':'hub','shroud':'outer'}
PATH_SAMPLES=81       # per path piece, as the 81 wall samples of make_envelope
CHAIN_SAMPLES=41      # per chain segment
CONE_SAMPLES=121      # as runner_cone.sample
MIN_R_MM=.5           # open shaft bore; same 0.5 mm as the old MIN_BORE_MM
MAX_COORD=10000.
START_THICKNESS_MM=5.
START_BORE_FRACTION=.3
TOL=1e-9

SHROUD_START_REFUSAL=('Shroud solid: no start shape fits this shroud curve (the constant-thickness ring folds); '
                      'use a smoother shroud curve or load a design with your own shroud_solid points')

def _err(key,msg): return core.DesignError(BODY[key]+': '+msg)

# ---------- wall path ----------

def _side(d,end,wall,s,derivative=False):
    """Inlet or outlet side at side parameter s (array): regions Bezier, or the straight extension."""
    from turboblade import passage_regions as pr
    if pr.KEY in d:return core.mer_curve(pr.control_points(d,end,wall),s,'bezier',derivative)
    a,b=pr.straight_end(d,end,wall)
    if derivative:return np.repeat((b-a)[None],len(s),0)
    return a[None]+s[:,None]*(b-a)[None]

PIECES=(('inlet',-1.,0.),('wall',0.,1.),('outlet',1.,2.))

def _eval(d,wall,piece,ts,derivative=False):
    """W(t) or dW/dt on one piece ('inlet', 'wall', 'outlet') for an array of t."""
    ts=np.asarray(ts,float)
    if piece=='inlet':
        out=_side(d,'inlet',wall,-ts,derivative);return -out if derivative else out
    if piece=='outlet':return _side(d,'outlet',wall,ts-1,derivative)
    return core.mer_curve(d[wall],ts,d['meridional_types'][wall],derivative)

def _piece(t): return 'inlet' if t<0 else ('wall' if t<=1 else 'outlet')

def path_point(d,wall,t):
    """[z, r] of the wall path at t in -1..2."""
    return _eval(d,wall,_piece(t),np.array([float(t)]))[0]

def path_samples(d,wall,t0,t1,n=PATH_SAMPLES,tangents=False):
    """Path samples from t0 to t1 (t0 < t1), n uniform samples per piece part; joints not repeated.
    With tangents=True also the unit tangents in the direction of increasing t."""
    P=[];T=[]
    for piece,a,b in PIECES:
        lo,hi=max(t0,a),min(t1,b)
        if hi-lo<=TOL:continue
        ts=np.linspace(lo,hi,n);p=_eval(d,wall,piece,ts)
        tg=_eval(d,wall,piece,ts,True) if tangents else None
        if P:
            p=p[1:]
            if tangents:tg=tg[1:]
        P.append(p)
        if tangents:T.append(tg)
    P=np.vstack(P)
    if not tangents:return P
    T=np.vstack(T);T=T/np.maximum(np.linalg.norm(T,axis=1),1e-30)[:,None]
    return P,T

def _cone_on(d):
    from turboblade import runner_cone as rc
    return rc.geometric(d)

def anchors(d,key):
    """Used (inlet_t, outlet_t): the hub outlet anchor is 1 when an enabled cone owns the hub outlet."""
    g=d[key];t_out=1. if (WALL[key]=='hub' and _cone_on(d)) else float(g['outlet_t'])
    return float(g['inlet_t']),t_out

def _away_sign(d,wall):
    """+1 or -1 so that sign*(-t_r, t_z) points from the wall away from the fluid (constant along a smooth wall)."""
    mt=d['meridional_types'];u=np.array([.5])
    h=core.mer_curve(d['hub'],u,mt['hub'])[0];s=core.mer_curve(d['shroud'],u,mt['shroud'])[0]
    t=core.mer_curve(d[wall],u,mt[wall],True)[0];n=np.array([-t[1],t[0]])
    away=(h-s) if wall=='hub' else (s-h)
    return 1. if n@away>0 else -1.

def _normals(T,sign): return sign*np.c_[-T[:,1],T[:,0]]

# ---------- closing chain and profile ----------

def _segment_controls(d,key):
    """Control points of each chain segment, from W(outlet anchor) to W(inlet anchor)."""
    g=d[key];wall=WALL[key];t_in,t_out=anchors(d,key)
    start=path_point(d,wall,t_out);end=path_point(d,wall,t_in);out=[]
    segs=g['segments']
    for k,seg in enumerate(segs):
        pts=[np.asarray(p,float) for p in seg]
        cp=[start,*pts]+([end] if k==len(segs)-1 else [])
        out.append(np.vstack(cp));start=cp[-1]
    return out

def _dedupe(p):
    keep=np.r_[True,np.any(np.abs(np.diff(p,axis=0))>0,axis=1)]
    return p[keep]

def chain_samples(d,key,n=CHAIN_SAMPLES):
    """Chain samples from W(outlet anchor) to W(inlet anchor); repeated joints removed."""
    u=np.linspace(0,1,n)
    return _dedupe(np.vstack([core.mer_curve(cp,u,'bezier') for cp in _segment_controls(d,key)]))

def profile(d,key):
    """Closed profile polygon [z, r] (closed implicitly): wall path from inlet to outlet anchor, then the chain."""
    t_in,t_out=anchors(d,key)
    P=path_samples(d,WALL[key],t_in,t_out);C=chain_samples(d,key)
    p=_dedupe(np.vstack([P,C[1:]]))
    return p[:-1] if np.all(p[-1]==p[0]) else p

def passage_polygon(d):
    """Closed flow passage polygon: hub path, outlet (or cone, axis, outlet plane), shroud path back, inlet line."""
    from turboblade import runner_cone as rc
    sout=path_point(d,'shroud',2.)
    if _cone_on(d):
        q=rc.sample(d,CONE_SAMPLES);extra=[q[1:]]
        if d['runner_cone']['tip']=='flat':extra.append(np.array([[q[-1,0],0.]]))
        extra.append(np.array([[sout[0],0.]]))
        hub=np.vstack([path_samples(d,'hub',-1.,1.),*extra])
    else:hub=path_samples(d,'hub',-1.,2.)
    p=_dedupe(np.vstack([hub,path_samples(d,'shroud',-1.,2.)[::-1]]))
    return p[:-1] if np.all(p[-1]==p[0]) else p

# ---------- geometry screens ----------

def _cross(a,b): return a[...,0]*b[...,1]-a[...,1]*b[...,0]

def _edges_cross(a0,a1,b0,b1):
    """True when an edge a0-a1 crosses an edge b0-b1 properly (strict sign test, touching does not count)."""
    da=a1-a0;db=b1-b0
    o1=_cross(da[:,None,:],b0[None,:,:]-a0[:,None,:]);o2=_cross(da[:,None,:],b1[None,:,:]-a0[:,None,:])
    o3=_cross(db[None,:,:],a0[:,None,:]-b0[None,:,:]);o4=_cross(db[None,:,:],a1[:,None,:]-b0[None,:,:])
    return bool(np.any((o1*o2<0)&(o3*o4<0)))

def _inside(pts,poly):
    """Even-odd test: True for each point inside the closed polygon."""
    if len(pts)==0:return np.zeros(0,bool)
    a=poly;b=np.roll(poly,-1,axis=0)
    y=pts[:,1][:,None];x=pts[:,0][:,None]
    cond=(a[None,:,1]>y)!=(b[None,:,1]>y)
    dr=np.where(b[:,1]-a[:,1]==0,1e-300,b[:,1]-a[:,1])
    xi=a[None,:,0]+(y-a[None,:,1])*(b[None,:,0]-a[None,:,0])/dr[None,:]
    return (np.sum(cond&(x<xi),axis=1)%2)==1

def _closed_edges(p): return p,np.roll(p,-1,axis=0)

# ---------- validation ----------

def _number(x): return not isinstance(x,bool) and isinstance(x,(int,float)) and math.isfinite(x)

def _structure(g,key):
    if not isinstance(g,dict) or set(g)!=FIELDS:raise _err(key,'fields must be exactly enabled, inlet_t, outlet_t, segments')
    if not isinstance(g['enabled'],bool):raise _err(key,'enabled must be true or false')
    if not _number(g['inlet_t']) or not -1<=g['inlet_t']<=0:
        raise _err(key,'inlet_t must be a number in -1..0 (-1 = inlet region end, 0 = wall inlet end)')
    if not _number(g['outlet_t']) or not 1<=g['outlet_t']<=2:
        raise _err(key,'outlet_t must be a number in 1..2 (1 = wall outlet end, 2 = outlet region end)')
    s=g['segments']
    ok=isinstance(s,list) and 2<=len(s)<=24 and all(isinstance(seg,list) for seg in s)
    if ok:
        ok=(all(1<=len(seg)<=8 for seg in s[:-1]) and len(s[-1])<=7
            and all(isinstance(p,(list,tuple)) and len(p)==2 for seg in s for p in seg))
    if not ok:raise _err(key,'segments must be 2..24 lists of [z,r] points; each segment but the last has 1..8 points '
                             'and ends at its corner; the last has 0..7 points and ends at the inlet anchor')
    if any(not _number(x) or abs(x)>MAX_COORD for seg in s for p in seg for x in p):
        raise _err(key,'coordinates must be finite numbers with |value| <= 10000 mm')
    return {'enabled':g['enabled'],'inlet_t':float(g['inlet_t']),'outlet_t':float(g['outlet_t']),
            'segments':[[[float(x) for x in p] for p in seg] for seg in s]}

def _views(d):
    """The design as checked: as it is, and with an enabled cone switched off (the stored outlet anchor then applies)."""
    if not _cone_on(d):return [d]
    return [d,{**d,'runner_cone':{**d['runner_cone'],'enabled':False}}]

def _check_shape(v,key):
    wall=WALL[key];prof=profile(v,key)
    if prof[:,1].min()<MIN_R_MM-TOL:raise _err(key,'the profile must keep r >= 0.5 mm (open shaft bore; tool rule)')
    if _self_intersects(prof):raise _err(key,'the profile intersects itself')
    C=chain_samples(v,key);pas=passage_polygon(v)
    if _edges_cross(C[:-1],C[1:],*_closed_edges(pas)) or _inside(C[1:-1],pas).any():
        raise _err(key,f'the profile enters the flow passage; keep its points on the {SIDE[wall]} side of the {wall} wall')
    return prof

def _self_intersects(p):
    from turboblade import passage_regions as pr
    return pr.self_intersects(p)

def _overlap(a,b):
    return _edges_cross(*_closed_edges(a),*_closed_edges(b)) or _inside(a,b).any() or _inside(b,a).any()

def validate(d,key):
    """Check one key of a design whose walls, regions and cone are already checked; return it normalized.
    A disabled key gets only the structure checks (types, ranges, counts): its stored profile does not take part
    in the shape, so a wall edit that moves the passage onto it is accepted. Switching it on runs the geometric
    checks. When both keys are enabled, the two profiles must not overlap."""
    out=_structure(d[key],key)
    if not out['enabled']:return out
    other=KEYS[1-KEYS.index(key)]
    try:oth=_structure(d[other],other) if other in d else None
    except core.DesignError:oth=None   # the other key reports its own error
    if oth is not None and not oth['enabled']:oth=None   # a disabled profile cannot overlap
    for v in _views(d):
        v={**v,key:out}
        prof=_check_shape(v,key)
        if oth is not None:
            v[other]=oth
            try:po=_check_shape(v,other)
            except core.DesignError:continue   # the other key reports its own error first
            if _overlap(prof,po):raise core.DesignError('Hub solid and shroud solid overlap')
    return out

def geometric(d,key):
    """True when the design has this solid and it takes part in the shape (present and enabled)."""
    return key in d and d[key]['enabled']

# ---------- start shapes ----------

def _base(data):
    """Normalized design without the two solid keys (a start shape does not depend on them)."""
    return core.normalize({k:v for k,v in data.items() if k not in KEYS})

def _hub_default(d):
    t_out=1. if _cone_on(d) else 2.
    P,T=path_samples(d,'hub',-1.,t_out,tangents=True);N=_normals(T,_away_sign(d,'hub'))
    th=START_THICKNESS_MM;rb=START_BORE_FRACTION*float(P[:,1].min())
    # Outer end = larger r (back plate); with the cone the hub outlet is the inner end (the cone fills r < bore past it).
    outer_out=False if _cone_on(d) else bool(P[-1,1]>=P[0,1])
    i,j=(-1,0) if outer_out else (0,-1)
    C=P[i]+th*N[i];sgn=1. if C[0]>=P[j,0] else -1.
    # The back face is the plane z = C_z. A wall that bulges past that plane would cross it; then move the face
    # to keep th behind the farthest wall point.
    if sgn*(P[:,0]-C[0]).max()>TOL:C=np.array([sgn*(sgn*(P[:,0]+th*N[:,0])).max(),C[1]])
    if outer_out:corners=[C,np.array([C[0],rb]),np.array([P[0,0],rb])]
    else:corners=[np.array([P[-1,0],rb]),np.array([C[0],rb]),C]
    segs=[];prev=P[-1]
    for c in corners:
        if np.linalg.norm(c-prev)>TOL:segs.append([[float(c[0]),float(c[1])]]);prev=c
    segs.append([])
    return {'enabled':True,'inlet_t':-1.,'outlet_t':t_out,'segments':segs}

def _shroud_nodes(d):
    """Nodes (t, W, unit tangent, offset normal) on the shroud path: piece ends and midpoints, and the
    corner points of a linear wall (miter normal = bisector / cos(half angle))."""
    sign=_away_sign(d,'shroud');w=d['shroud'];lin=d['meridional_types']['shroud']=='linear'
    corners=[k/(len(w)-1) for k in range(1,len(w)-1)] if lin else []
    ts=sorted(set([-1.,-.5,0.,.5,1.,1.5,2.]+corners))
    ts=[t for k,t in enumerate(ts) if k==0 or t-ts[k-1]>TOL]
    nodes=[]
    for t in ts:
        W=path_point(d,'shroud',t)
        if any(abs(t-c)<=TOL for c in corners):
            p=np.asarray(w,float);k=int(round(t*(len(w)-1)))
            t1=(p[k]-p[k-1])/np.linalg.norm(p[k]-p[k-1]);t2=(p[k+1]-p[k])/np.linalg.norm(p[k+1]-p[k])
            n1,n2=_normals(np.vstack([t1,t2]),sign);s=n1+n2
            N=2*s/max(float(s@s),1e-30);T=(t1+t2)/max(float(np.linalg.norm(t1+t2)),1e-30)
        else:
            T=_eval(d,'shroud',_piece(t),np.array([t]),True)[0];T=T/max(float(np.linalg.norm(T)),1e-30);N=_normals(T[None],sign)[0]
        nodes.append((t,W,T,N))
    return nodes

def _shroud_default(d):
    th=START_THICKNESS_MM;nodes=_shroud_nodes(d)[::-1]   # walked from t = 2 to t = -1
    O=[W+th*N for _,W,_,N in nodes]
    segs=[[[float(O[0][0]),float(O[0][1])]]]
    for k in range(1,len(nodes)):
        Oa,Ob=O[k-1],O[k];Ta,Tb=nodes[k-1][2],nodes[k][2];Wa,Wb=nodes[k-1][1],nodes[k][1]
        if float((Ob-Oa)@(Wb-Wa))<=0:raise core.DesignError(SHROUD_START_REFUSAL)
        L=float(np.linalg.norm(Ob-Oa))
        segs.append([[float(x) for x in Oa-Ta*L/3],[float(x) for x in Ob+Tb*L/3],[float(x) for x in Ob]])
    segs.append([])
    return {'enabled':True,'inlet_t':-1.,'outlet_t':2.,'segments':segs}

def default(data,wall):
    """Start shape for wall 'hub' or 'shroud'. A geometric start, not a recommendation. Hub: a disc to an
    open bore (5 mm behind the wall, bore 0.3 x smallest hub radius). Shroud: a ring of constant 5 mm thickness.
    Raises SHROUD_START_REFUSAL when the ring folds."""
    if wall not in ('hub','shroud'):raise core.DesignError("wall must be 'hub' or 'shroud'")
    d=_base(data);key=wall+'_solid'
    if wall=='hub':g=_hub_default(d);return validate({**d,key:g},key)
    g=_shroud_default(d)
    try:return validate({**d,key:g},key)
    except core.DesignError as exc:raise core.DesignError(SHROUD_START_REFUSAL) from exc
