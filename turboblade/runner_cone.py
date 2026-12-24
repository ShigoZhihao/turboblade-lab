"""Optional runner cone: one Bezier in the meridional (z,r) plane, mm, axis +Z.
P0 is the hub curve at u=1 and is not stored, so hub edits carry the cone.
P1 = P0 + tangent_mm*T with T the unit hub derivative at u=1: tangent (G1)
continuity only, no curvature (G2) continuity. `controls` are P2..Pn.
With passage regions present, the shroud outlet extension is the regions' outlet shroud side.
Mirrored in web/geometry.js (coneValidate/coneSample/coneDefault); keep both equal.
A geometric start shape and screen, not a hydraulic recommendation.
"""
from __future__ import annotations
import numpy as np
from turboblade import blade_core as core

KEY='runner_cone'
FIELDS={'enabled','tangent_mm','controls','tip'}
TIPS=('round','flat')
MIN_TZ=.5        # tool rule: the cone continues an axial or near-axial hub outlet
GAP_MM=.5        # same 0.5 mm limit as the hub/shroud channel gap screen
SCREEN_SAMPLES=201
TOL=1e-9

def _err(msg): return core.DesignError('Runner cone: '+msg)

def hub_end(d):
    """Hub outlet point P0 and unit tangent T (direction of increasing u)."""
    k=d['meridional_types']['hub']
    p0=core.mer_curve(d['hub'],np.array([1.]),k)[0]
    t=core.mer_curve(d['hub'],np.array([1.]),k,derivative=True)[0]
    n=float(np.linalg.norm(t))
    if n<1e-9:raise _err('hub outlet tangent is undefined (repeated end points)')
    return p0,t/n

def shroud_outlet_path(d):
    """Shroud outlet continuation from the wall end: the straight extension built as in make_envelope
    (81 samples), or the outlet shroud side of present passage regions (the cone owns only the hub outlet)."""
    from turboblade import passage_regions as pr
    if pr.KEY in d:return pr.sample(d,'outlet','shroud')
    return np.vstack(pr.straight_end(d,'outlet','shroud'))

def shroud_outlet(d):
    """Shroud wall samples (81) and the shroud outlet end sout."""
    s=core.mer_curve(d['shroud'],np.linspace(0,1,81),d['meridional_types']['shroud'])
    return s,shroud_outlet_path(d)[-1]

def control_points(d,cone=None):
    c=d[KEY] if cone is None else cone
    p0,t=hub_end(d)
    return np.vstack([p0,p0+c['tangent_mm']*t,np.asarray(c['controls'],float)])

def sample(d,n=121,cone=None,derivative=False):
    """[z,r] cone samples at n uniform Bezier parameters from P0 (hub end) to the cone end."""
    return core.mer_curve(control_points(d,cone),np.linspace(0,1,n),'bezier',derivative)

def _seg_dist(p,a,b):
    """Distance of each point p to each segment a-b; returns min over segments per point."""
    ab=b-a;l2=np.maximum(np.sum(ab*ab,axis=1),1e-30)
    t=np.clip((np.einsum('pk,sk->ps',p,ab)-np.sum(a*ab,axis=1)[None,:])/l2[None,:],0,1)
    q=a[None,:,:]+t[:,:,None]*ab[None,:,:]
    return np.linalg.norm(p[:,None,:]-q,axis=2).min(axis=1)

def validate(d):
    """Check the cone object of an otherwise checked design; return it normalized.
    Disabled cones are checked too, so switching one on cannot fail later."""
    c=d[KEY]
    if not isinstance(c,dict) or set(c)!=FIELDS:raise _err('fields must be exactly enabled, tangent_mm, controls, tip')
    if not isinstance(c['enabled'],bool):raise _err('enabled must be true or false')
    tm=c['tangent_mm']
    if isinstance(tm,bool) or not isinstance(tm,(int,float)) or not np.isfinite(tm) or not .5<=tm<=1000:
        raise _err('tangent_mm must be a number in 0.5..1000 mm')
    try:ctrl=np.asarray(c['controls'],float)
    except (ValueError,TypeError):ctrl=None
    if (ctrl is None or ctrl.ndim!=2 or ctrl.shape[1]!=2 or not 1<=len(ctrl)<=8 or not np.isfinite(ctrl).all()
            or np.max(np.abs(ctrl))>10000 or any(isinstance(x,bool) for p in c['controls'] for x in p)):
        raise _err('controls must be 1..8 finite [z,r] points with |coordinate| <= 10000 mm')
    if c['tip'] not in TIPS:raise _err('tip must be round or flat')
    out={'enabled':c['enabled'],'tangent_mm':float(tm),'controls':ctrl.tolist(),'tip':c['tip']}
    p0,t=hub_end(d)
    if abs(t[0])<MIN_TZ:
        raise _err('the hub outlet must be axial or near-axial (|T_z| >= 0.5); this is a tool rule, not a physical law')
    s=1. if t[0]>0 else -1.
    if out['tip']=='round':
        if len(ctrl)<2 or ctrl[-1,1]!=0 or ctrl[-2,0]!=ctrl[-1,0]:
            raise _err('a round tip needs 2+ controls, the last on the axis (r = 0) and the one before it at the same z')
    elif not .5<=ctrl[-1,1]<=p0[1]-.5:
        raise _err('a flat tip needs an end radius from 0.5 mm to the hub outlet radius minus 0.5 mm')
    q=sample(d,SCREEN_SAMPLES,out)
    if np.any(s*np.diff(q[:,0])< -TOL):raise _err('the curve must advance monotonically along the axis in the hub outlet direction')
    if np.any(np.diff(q[:,1])>TOL):raise _err('the radius must not increase along the cone (tool rule, not a physical law)')
    if q[:,1].min()< -TOL:raise _err('the curve crosses the axis (r < 0)')
    path=shroud_outlet_path(d);sout=path[-1]
    poly=np.vstack([core.mer_curve(d['shroud'],np.linspace(0,1,SCREEN_SAMPLES),d['meridional_types']['shroud']),path[1:]])
    if _seg_dist(q,poly[:-1],poly[1:]).min()<GAP_MM:raise _err('less than 0.5 mm from the shroud or its outlet extension')
    if s*(sout[0]-q[-1,0])<GAP_MM:raise _err('the cone end must lie at least 0.5 mm before the outlet plane z(sout)')
    return out

def default(d):
    """Start shape: L = min(r0, 0.9*axial outlet extension), round tip on the axis."""
    p0,t=hub_end(d)
    if abs(t[0])<MIN_TZ:
        raise _err('the hub outlet must be axial or near-axial (|T_z| >= 0.5); this is a tool rule, not a physical law')
    s=1. if t[0]>0 else -1.
    _,sout=shroud_outlet(d)
    L=float(min(p0[1],.9*s*(sout[0]-p0[0])))
    z=float(p0[0]+s*L)
    return {'enabled':True,'tangent_mm':.35*L,'controls':[[z,.45*float(p0[1])],[z,0.]],'tip':'round'}

def geometric(d):
    """True when the design has a cone that takes part in the shape (present and enabled)."""
    return KEY in d and d[KEY]['enabled']
