"""Runner solid for structural analysis: the full 360 degree runner body (hub solid, blades, shroud solid when
enabled, junction fillet material and, when enabled, the runner cone). It is not a block of stock material.

The tool does not estimate the hub or shroud shape. The user designs them as the optional keys `hub_solid` and
`shroud_solid` (data, path, checks and start shapes: wall_solids.py). This module only builds them in CAD.
A solid export needs an enabled hub solid. Without an enabled shroud solid the runner is open (no shroud body).

Construction (one Boolean chain that reuses the fluid domain):
    W = flow envelope U hub solid (U shroud solid) (U cone),   runner = W - fluid.
Because fluid is inside the envelope and the envelope is inside W, V(runner) = V(W) - V(fluid) exactly.
The wall part of each profile uses the same edges as blade_core.make_envelope, so the faces of W lie on the same
surfaces as the envelope faces. Meridional plane (z, r) in mm, axis +Z. Not a mechanical design check.
"""
from __future__ import annotations
import time
import numpy as np
from turboblade import blade_core as core
from turboblade import wall_solids as ws

MIN_BORE_MM=ws.MIN_R_MM
SAMPLES=81        # as the 81 wall samples of make_envelope
TOL=1e-9
VOLUME_EPS=1e-10
HUB_GAP_REFUSAL='The runner solid needs blades attached to the hub (hub end gap 0).'
HUB_SOLID_REFUSAL=('Solid export needs a hub solid. Turn on Hub solid in the Meridional step and set its control points. '
                   'The tool does not estimate the hub shape.')
SHROUD_GAP_REFUSAL=('Shroud solid needs blades attached to the shroud (shroud end gap 0). '
                    'Turn Shroud solid off for an open runner.')
NAME={'hub_solid':'hub solid','shroud_solid':'shroud solid'}

def _err(msg): return core.DesignError('Runner solid: '+msg)

# ---------- walls in the meridional plane ----------

def _V(p):
    import cadquery as cq
    return cq.Vector(float(p[1]),0,float(p[0]))

def _wall_piece(d,k):
    """Blade-row wall k (u = 0..1): edges built as make_envelope builds them, from the inlet end to the outlet end."""
    import cadquery as cq
    t=d['meridional_types'][k]
    if t=='bezier':return [cq.Edge.makeBezier([_V(p) for p in d[k]])]
    if t=='linear':return [cq.Edge.makeLine(_V(a),_V(b)) for a,b in zip(d[k][:-1],d[k][1:])]
    return [cq.Edge.makeSpline([_V(p) for p in core.mer_curve(d[k],np.linspace(0,1,SAMPLES),t)])]

def _side_piece(g,s1):
    """Region side or straight extension (from envelope_inputs) walked from the wall end, for side parameter 0..s1.
    A partial Bezier side is the same Geom curve trimmed to [0, s1] (not a re-fitted curve), so the face of W stays
    on the surface of the envelope face."""
    import cadquery as cq
    pts=np.asarray(g['points'],float)
    if g['kind']=='line':return [cq.Edge.makeLine(_V(pts[0]),_V(pts[0]+s1*(pts[1]-pts[0])))]
    e=cq.Edge.makeBezier([_V(q) for q in pts])
    if s1>=1-TOL:return [e]
    from OCP.BRep import BRep_Tool
    from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge
    curve=BRep_Tool.Curve_s(e.wrapped,0.,1.)
    return [cq.Edge(BRepBuilderAPI_MakeEdge(curve,0.,float(s1)).Edge())]

def _reverse(edges):
    import cadquery as cq
    return [cq.Edge(e.wrapped.Reversed()) for e in edges[::-1]]

def wall_path_edges(d,wall,t0,t1):
    """Edges of the wall path W(t) from t0 (-1..0) to t1 (1..2), the same edges as blade_core.make_envelope.
    The hub outlet side does not exist when the runner cone owns it."""
    from turboblade import passage_regions as pr
    ends=pr.envelope_inputs(d);edges=[]
    if t0<-TOL:edges+=_reverse(_side_piece(ends['inlet'][wall],-t0))
    edges+=_wall_piece(d,wall)
    if t1>1+TOL:
        g=ends['outlet'][wall]
        if g['kind']=='runner_cone':raise _err('the runner cone owns the hub outlet side')
        edges+=_side_piece(g,t1-1)
    return edges

def wall_path(d,wall):
    """[z, r] samples of the full wall path from the inlet region end to the outlet region end (t = -1..2).
    The hub path stops at the wall outlet end (t = 1) when an enabled runner cone owns the hub outlet side."""
    t1=1. if (wall=='hub' and ws._cone_on(d)) else 2.
    return ws.path_samples(d,wall,-1.,t1)

def profile_edges(d,key):
    """Closed edge list of a hub or shroud solid profile: wall path between the anchors, then one Bezier edge per
    chain segment (a one-point segment is a straight line)."""
    import cadquery as cq
    t_in,t_out=ws.anchors(d,key)
    edges=wall_path_edges(d,ws.WALL[key],t_in,t_out)
    for cp in ws._segment_controls(d,key):
        cp=ws._dedupe(cp)
        if len(cp)<2:continue
        edges.append(cq.Edge.makeLine(_V(cp[0]),_V(cp[1])) if len(cp)==2 else cq.Edge.makeBezier([_V(p) for p in cp]))
    return edges

def volume(shape,eps=VOLUME_EPS):
    """Volume by adaptive Gauss integration. eps 1e-10: at 1e-8 the integration error on W alone reached 1e-6 of the
    runner volume (axial_pump open runner), larger than the Boolean error."""
    from OCP.BRepGProp import BRepGProp
    from OCP.GProp import GProp_GProps
    props=GProp_GProps();BRepGProp.VolumeProperties_s(shape.wrapped,props,eps,True,False)
    return float(props.Mass())

def _revolve(edges,what):
    import cadquery as cq
    body=cq.Solid.revolve(cq.Wire.assembleEdges(edges),[],360,(0,0,0),(0,0,1)).fix()
    if not body.isValid() or len(body.Solids())!=1 or body.Volume()<=0:raise _err('the revolved '+what+' is not a valid solid')
    return body

def make_body(data,key):
    """Revolved hub solid or shroud solid, or None when the key is absent or disabled."""
    d=core.normalize(data)
    if not ws.geometric(d,key):return None
    return _revolve(profile_edges(d,key),NAME[key])

def check(data):
    """Run every refusal of the runner solid without CAD. Returns {hub, shroud, cone, min_r_mm}:
    which bodies take part and the smallest radius of the hub profile."""
    d=core.normalize(data)
    if d['manufacturing']['clearance']['hub_mm']>0:raise core.DesignError(HUB_GAP_REFUSAL)
    if not ws.geometric(d,'hub_solid'):raise core.DesignError(HUB_SOLID_REFUSAL)
    shroud=ws.geometric(d,'shroud_solid')
    if shroud and d['manufacturing']['clearance']['shroud_mm']>0:raise core.DesignError(SHROUD_GAP_REFUSAL)
    return {'hub':True,'shroud':bool(shroud),'cone':bool(ws._cone_on(d)),
            'min_r_mm':float(ws.profile(d,'hub_solid')[:,1].min())}

def _solid_report(d,key):
    t_in,t_out=ws.anchors(d,key)
    return {'inlet_t':t_in,'outlet_t':t_out,'min_r_mm':float(ws.profile(d,key)[:,1].min())}

def union(d,envelope):
    """W: the envelope fused with the hub solid, the shroud solid and the cone (the runner is W minus the fluid)."""
    s=check(d);tools=[make_body(d,'hub_solid')]
    if s['shroud']:tools.append(make_body(d,'shroud_solid'))
    if s['cone']:tools.append(core.make_cone_body(d))
    W=envelope.fuse(*tools).clean()
    if not W.isValid() or len(W.Solids())!=1:raise _err('the union of the envelope, hub solid, shroud solid and cone is not one valid solid')
    return W


def make_runner(data,fluid_parts=None):
    """Full 360 runner solid and its report. fluid_parts: optional (fluid, report, envelope, extension) from
    manufacturing._fluid_domain(d, 'fluid', choice=True), to reuse a fluid that is already built."""
    from turboblade import manufacturing as mf
    d=core.normalize(data);s=check(d);t0=time.time()
    if fluid_parts is None:fluid_parts=mf._fluid_domain(d,'fluid',choice=True)
    fluid,frep,envelope=fluid_parts[0],fluid_parts[1],fluid_parts[2];t1=time.time()
    W=union(d,envelope)
    fallbacks=[];runner=mf.clean_valid(W.cut(fluid),fallbacks,'runner')
    if not runner.isValid() or len(runner.Solids())!=1 or runner.Volume()<=0:
        raise _err(f'the runner Boolean gave {len(runner.Solids())} solid(s), valid={runner.isValid()}; expected one valid solid')
    vw,vf,vr=volume(W),volume(fluid),volume(runner)
    parts=(['hub solid','blades']+(['shroud solid'] if s['shroud'] else [])
           +(['fillets'] if frep.get('fillet_status')=='KERNEL_BUILT' else [])+(['cone'] if s['cone'] else []))
    report={'solid_definition':'Runner: '+', '.join(parts),'hub_solid':_solid_report(d,'hub_solid'),
            **({'shroud_solid':_solid_report(d,'shroud_solid')} if s['shroud'] else {}),
            'volume_W_mm3':vw,'volume_fluid_mm3':vf,'volume_runner_mm3':vr,'identity_rel_err':abs(vr-(vw-vf))/vr,
            'fluid_s':round(t1-t0,2),'runner_s':round(time.time()-t1,2),
            **({'clean_fallback':fallbacks} if fallbacks else {}),
            'limits':'Hub and shroud shapes as designed by the user. Not a mechanical design check.'}
    return runner,report
