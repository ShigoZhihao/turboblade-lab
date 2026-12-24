"""Optional inlet and outlet passage regions in the meridional (z,r) plane, mm, axis +Z.
Each region side continues one wall end (hub or shroud; inlet = u 0, outlet = u 1) as one
Bezier [P0, P1, P2..Pn]. P0 is the wall end and is not stored, so wall edits carry the
regions. P1 = P0 + s*tangent_mm*T, T = unit wall derivative at the end, s = -1 at the inlet
and +1 at the outlet: tangent (G1) continuity, no curvature (G2) continuity. `controls` are
the user-movable P2..Pn (1..8); the last one is the side end, where the domain is cut.
Controls on the tangent line give a straight side (the default shape).
Absent key: the straight `extensions` apply exactly as before. Present key: it replaces
`extensions` for the passage shape. An enabled runner cone owns the hub outlet; the outlet
hub side is then kept and checked, but it is not shape.
Mirrored in web/geometry.js (regionWallEnd/regionSample/regionsValidate/regionsDefault).
A geometric construction and screen, not a hydraulic recommendation.
"""
from __future__ import annotations
import math
import numpy as np
from turboblade import blade_core as core

KEY='passage_regions'
ENDS=('inlet','outlet')
WALLS=('hub','shroud')
SIDE_FIELDS={'controls','tangent_mm'}
SIGN={'inlet':-1.,'outlet':1.}
SAMPLES=81       # samples per side, as the 81 wall samples of make_envelope
GAP_MM=.5        # same 0.5 mm limit as the hub/shroud channel gap screen
MIN_R=2.         # same 2 mm radius limit as hub and shroud points
JAC_TOL=1e-5     # same threshold as the wall map fold screen
TOL=1e-9

def _err(msg): return core.DesignError('Passage regions: '+msg)

def _u(end): return 0. if end=='inlet' else 1.

def wall_end(d,wall,end):
    """Wall end point P0 and unit tangent T (direction of increasing u)."""
    k=d['meridional_types'][wall];u=np.array([_u(end)])
    p0=core.mer_curve(d[wall],u,k)[0];t=core.mer_curve(d[wall],u,k,derivative=True)[0]
    n=float(np.linalg.norm(t))
    if n<1e-9:raise _err(end+' '+wall+' side: the wall end tangent is undefined (repeated end points)')
    return p0,t/n

def control_points(d,end,wall,regions=None):
    g=d[KEY] if regions is None else regions
    side=g[end][wall];p0,t=wall_end(d,wall,end)
    return np.vstack([p0,p0+SIGN[end]*side['tangent_mm']*t,np.asarray(side['controls'],float)])

def sample(d,end,wall,n=SAMPLES,regions=None,derivative=False):
    """[z,r] side samples at n uniform Bezier parameters from the wall end (0) to the side end (1)."""
    return core.mer_curve(control_points(d,end,wall,regions),np.linspace(0,1,n),'bezier',derivative)

def straight_end(d,end,wall):
    """End of the straight extension along the end chord of 81 wall samples, as make_envelope built it."""
    s=core.mer_curve(d[wall],np.linspace(0,1,81),d['meridional_types'][wall])
    if end=='inlet':return s[0],s[0]-(s[1]-s[0])/np.linalg.norm(s[1]-s[0])*d['extensions'][0]
    return s[-1],s[-1]+(s[-1]-s[-2])/np.linalg.norm(s[-1]-s[-2])*d['extensions'][1]

def cone_owns_hub_outlet(d):
    return 'runner_cone' in d and d['runner_cone']['enabled']

def envelope_inputs(d):
    """The four side definitions of the flow envelope beyond the walls.
    line: [wall end, extension end]; bezier: [P0, P1, controls...]; runner_cone: the cone owns the hub outlet."""
    out={}
    for end in ENDS:
        out[end]={}
        for wall in WALLS:
            if end=='outlet' and wall=='hub' and cone_owns_hub_outlet(d):out[end][wall]={'kind':'runner_cone'}
            elif KEY in d:out[end][wall]={'kind':'bezier','points':control_points(d,end,wall).tolist()}
            else:out[end][wall]={'kind':'line','points':[p.tolist() for p in straight_end(d,end,wall)]}
    return out

def _structure(g):
    if not isinstance(g,dict) or set(g)!=set(ENDS):raise _err('fields must be exactly inlet and outlet')
    out={}
    for end in ENDS:
        if not isinstance(g[end],dict) or set(g[end])!=set(WALLS):raise _err(end+': fields must be exactly hub and shroud')
        out[end]={}
        for wall in WALLS:
            side=g[end][wall];where=end+' '+wall+' side: '
            if not isinstance(side,dict) or set(side)!=SIDE_FIELDS:raise _err(where+'fields must be exactly tangent_mm and controls')
            c=side['controls']
            if (not isinstance(c,(list,tuple)) or not 1<=len(c)<=8 or any(not isinstance(p,(list,tuple)) or len(p)!=2 for p in c)
                    or any(isinstance(x,bool) or not isinstance(x,(int,float)) or not math.isfinite(x) or abs(x)>10000 for p in c for x in p)):
                raise _err(where+'controls must be 1..8 finite [z,r] points with |coordinate| <= 10000 mm')
            if min(p[1] for p in c)<MIN_R:raise _err(where+'control radii must be at least 2 mm (same limit as hub and shroud points)')
            tm=side['tangent_mm']
            if isinstance(tm,bool) or not isinstance(tm,(int,float)) or not math.isfinite(tm) or not .5<=tm<=3000:
                raise _err(where+'tangent_mm must be a number in 0.5..3000 mm')
            out[end][wall]={'tangent_mm':float(tm),'controls':[[float(x) for x in p] for p in c]}
    return out

def _cross(a,b): return a[...,0]*b[...,1]-a[...,1]*b[...,0]

def profile(d,regions=None):
    """Closed meridional profile: inlet hub side (corner to wall), hub wall, outlet hub side, outlet line,
    outlet shroud side back, shroud wall back, inlet shroud side, inlet line. Repeated points removed."""
    w={k:core.mer_curve(d[k],np.linspace(0,1,81),d['meridional_types'][k]) for k in WALLS}
    q={(e,k):sample(d,e,k,SAMPLES,regions) for e in ENDS for k in WALLS}
    p=np.vstack([q['inlet','hub'][::-1],w['hub'],q['outlet','hub'],q['outlet','shroud'][::-1],w['shroud'][::-1],q['inlet','shroud']])
    keep=np.r_[True,np.any(p[1:]!=p[:-1],axis=1)]
    p=p[keep]
    return p[:-1] if np.all(p[-1]==p[0]) else p

def self_intersects(p):
    """True when two non-adjacent edges of the closed polygon p cross properly (strict sign test)."""
    a=p;b=np.roll(p,-1,axis=0);n=len(p)
    ab=b-a
    o1=_cross(ab[:,None,:],a[None,:,:]-a[:,None,:]);o2=_cross(ab[:,None,:],b[None,:,:]-a[:,None,:])
    o3=_cross(ab[None,:,:],a[:,None,:]-a[None,:,:]);o4=_cross(ab[None,:,:],b[:,None,:]-a[None,:,:])
    i,j=np.meshgrid(np.arange(n),np.arange(n),indexing='ij')
    far=(j>i+1)&~((i==0)&(j==n-1))
    return bool(np.any(far&(o1*o2<0)&(o3*o4<0)))

def validate(d):
    """Check the regions of a design whose walls are already checked; return them normalized.
    The outlet hub side is checked even when an enabled cone owns the hub outlet, so switching
    the cone off cannot fail later."""
    out=_structure(d[KEY])
    for end in ENDS:
        s=SIGN[end];q={}
        for wall in WALLS:
            p0,t=wall_end(d,wall,end);q[wall]=sample(d,end,wall,SAMPLES,out);where=end+' '+wall+' side: '
            if np.any(np.diff((q[wall]-p0)@(s*t))< -TOL):
                raise _err(where+'the side must advance away from the wall end along the end tangent; '
                           'this is a tool rule, not a physical law')
            if q[wall][:,1].min()<MIN_R-TOL:raise _err(where+'the side must keep r >= 2 mm (axis guard, tool rule)')
        if np.linalg.norm(q['shroud']-q['hub'],axis=1).min()<GAP_MM:
            raise _err(end+': hub and shroud sides come closer than 0.5 mm')
        # Fold screen as for the walls: the blend (1-v)H+vS keeps the sign of the wall map at the joint.
        u=np.array([_u(end)]);mt=d['meridional_types']
        h=core.mer_curve(d['hub'],u,mt['hub'])[0];sh=core.mer_curve(d['shroud'],u,mt['shroud'])[0]
        dh=core.mer_curve(d['hub'],u,mt['hub'],True)[0];ds=core.mer_curve(d['shroud'],u,mt['shroud'],True)[0]
        ref=float(_cross(.5*(dh+ds),sh-h))
        dq={k:s*sample(d,end,k,SAMPLES,out,derivative=True) for k in WALLS}
        b=q['shroud']-q['hub']
        jac=np.array([_cross((1-v)*dq['hub']+v*dq['shroud'],b) for v in np.linspace(0,1,17)])
        if abs(ref)<=JAC_TOL or not np.all(np.sign(ref)*jac>JAC_TOL):raise _err(end+': the region map folds or degenerates')
    if self_intersects(profile(d,out)):raise _err('the closed meridional profile intersects itself')
    return out

def default(d):
    """Start shape from `extensions`: straight sides on the exact wall end tangents, one control
    (the side end) at the extension length, tangent_mm half of it. The ends differ slightly from
    the straight extension ends, which follow the end chord of 81 samples."""
    out={}
    for end,ext in zip(ENDS,d['extensions']):
        out[end]={}
        for wall in WALLS:
            p0,t=wall_end(d,wall,end)
            out[end][wall]={'tangent_mm':.5*float(ext),'controls':[(p0+SIGN[end]*ext*t).tolist()]}
    return out
