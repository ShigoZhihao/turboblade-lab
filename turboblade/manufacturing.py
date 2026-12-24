"""Optional manufacturing geometry and explicitly limited geometric checks.
No CFD, acoustic prediction, structural proof or machining certification.
"""
from __future__ import annotations
import copy, math
import numpy as np


def defaults():
    return {
        'manufacturing':{
            'pressure_side':'side1',
            'te_cut':{'enabled':False,'cut_side':'side1','cutback_fraction':.12,'land_mm':[.1,.1]},
            'fillets':{'hub_mm':0.,'shroud_mm':0.},
            'endwalls':{'hub_thickness_mm':5.,'shroud_thickness_mm':5.},
            'clearance':{'hub_mm':0.,'shroud_mm':0.}},
        'trim_profiles':{'enabled':False,'spans':[0.,1.],'le':[0.,0.],'te':[1.,1.],'curve':'pchip'},
        'surface_method':'general'}


def validate_settings(d):
    from turboblade.blade_core import DesignError, _finite, law
    m=d['manufacturing']
    if set(m)!=set(defaults()['manufacturing']):raise DesignError('Unknown/missing manufacturing fields')
    if m['pressure_side'] not in ('side1','side2'):raise DesignError('Assign a geometric pressure side explicitly')
    t=m['te_cut']
    if set(t)!={'enabled','cut_side','cutback_fraction','land_mm'} or not isinstance(t['enabled'],bool) or t['cut_side'] not in ('side1','side2'):
        raise DesignError('Invalid TE cut settings')
    a=_finite(t['cutback_fraction'],'TE cutback')
    if a.ndim or not .02<=float(a)<=.45:raise DesignError('TE cutback fraction must be 0.02..0.45 of trimmed chord parameter')
    a=_finite(t['land_mm'],'TE land')
    if a.shape!=(2,) or np.any(a<.02) or np.any(a>10):raise DesignError('TE finite land: 0.02..10 mm at hub/shroud')
    for key,fields,lo,hi in [('fillets',{'hub_mm','shroud_mm'},0,30),('endwalls',{'hub_thickness_mm','shroud_thickness_mm'},1,200),('clearance',{'hub_mm','shroud_mm'},0,30)]:
        if set(m[key])!=fields:raise DesignError('Unknown '+key+' fields')
        for k,v in m[key].items():
            a=_finite(v,key+'/'+k)
            if a.ndim or not lo<=float(a)<=hi:raise DesignError(key+': range '+str((lo,hi)))
    for key in ('hub','shroud'):
        rad=m['fillets'][key+'_mm']
        if 0<rad<.02:raise DesignError('A nonzero fillet radius must be at least 0.02 mm')
        if rad and m['clearance'][key+'_mm']>0:raise DesignError('A detached end gap and an attached junction fillet are mutually exclusive at '+key)
        if rad>m['endwalls'][key+'_thickness_mm']:raise DesignError('Fillet radius exceeds the support thickness')
    tr=d['trim_profiles']
    if set(tr)!={'enabled','spans','le','te','curve'} or not isinstance(tr['enabled'],bool) or tr['curve'] not in ('linear','pchip','spline'):
        raise DesignError('Invalid trim profiles')
    x=_finite(tr['spans'],'trim spans')
    if x.ndim!=1 or not 2<=len(x)<=15 or x[0]!=0 or x[-1]!=1 or np.any(np.diff(x)<.001):raise DesignError('Trim spans: 2..15 ordered stations from 0 to 1')
    for k in ('le','te'):
        a=_finite(tr[k],'trim '+k)
        if a.shape!=x.shape or np.any(a<0) or np.any(a>1):raise DesignError('Trim values must be in [0,1], one per trim span')
    q=np.linspace(0,1,201);le=law(tr['le'],x,q,tr['curve']);te=law(tr['te'],x,q,tr['curve'])
    if min(le)<-1e-12 or max(te)>1+1e-12 or np.min(te-le)<.1:raise DesignError('Interpolated trim profile must remain in [0,1] and retain >=10%')
    if d['surface_method'] not in ('general','ruled'):raise DesignError('Surface method: general or ruled')
    if d['surface_method']=='ruled' and (len(d['layers'])!=2 or d['layers']!=[0.,1.]):raise DesignError('Ruled construction requires exactly two defining layers [0,1]')


def _stock_design(d):
    from turboblade import blade_core as core
    # Explicit sampled normal-offset support stock; the fluid-facing surface
    # is always taken from the ORIGINAL envelope, never this approximation.
    w=copy.deepcopy(d);u=np.linspace(0,1,16)
    # The cone is a separate body fused to the stock (make_assembly_and_fluid), not an offset wall.
    w.pop('runner_cone',None)
    # The hub and shroud solids belong to the runner solid, not to this offset stock; their stored points would
    # not fit the offset walls.
    w.pop('hub_solid',None);w.pop('shroud_solid',None)
    h=core.mer_curve(d['hub'],u,d['meridional_types']['hub'])
    s=core.mer_curve(d['shroud'],u,d['meridional_types']['shroud'])
    for key,pts in [('hub',h),('shroud',s)]:
        tangent=core.mer_curve(d[key],u,d['meridional_types'][key],True)
        normal=np.c_[-tangent[:,1],tangent[:,0]];normal/=np.linalg.norm(normal,axis=1)[:,None]
        sign=np.where(np.sum(normal*(s-h),axis=1)<0,-1.,1.)
        normal*=sign[:,None]*(1 if key=='shroud' else -1)
        t=d['manufacturing']['endwalls'][key+'_thickness_mm']
        off=pts+normal*t
        w[key]=off.tolist();w['meridional_types'][key]='spline'
        # Region sides move with their wall end, so the stock follows the requested regions.
        for end,i in (('inlet',0),('outlet',-1)):
            if 'passage_regions' in w:
                side=w['passage_regions'][end][key]
                side['controls']=(np.asarray(side['controls'])+(off[i]-pts[i])).tolist()
    w['manufacturing']=defaults()['manufacturing'];w['trim_profiles']['enabled']=False
    # Extend the stock to fully support the inlet/outlet blends without silently
    # changing the requested fluid domain.
    w['extensions']=d['extensions'][:] # preserve radial inlet/outlet stations; avoid crossing the axis
    return w


def _expanded_stock(d):
    from turboblade import blade_core as core
    return core.make_envelope(_stock_design(d))


def _wall_faces(d,envelope):
    import cadquery as cq
    from turboblade import blade_core as core
    walls={}
    for key in ('hub','shroud'):
        pts=core.mer_curve(d[key],[.2,.5,.8],d['meridional_types'][key])
        vertices=[cq.Vertex.makeVertex(float(r),0,float(z)) for z,r in pts]
        fs=[f for f in envelope.Faces() if max(v.distance(f) for v in vertices)<1e-4]
        if not fs:raise core.DesignError('Could not identify '+key+' envelope face for filleting')
        walls[key]=fs
    return walls


def _fillet_edges(solid,walls,radii,envelope):
    import cadquery as cq
    from OCP.TopExp import TopExp
    from OCP.TopTools import TopTools_IndexedDataMapOfShapeListOfShape
    from OCP.TopAbs import TopAbs_EDGE,TopAbs_FACE
    from OCP.TopoDS import TopoDS
    mapping=TopTools_IndexedDataMapOfShapeListOfShape()
    TopExp.MapShapesAndAncestors_s(solid.wrapped,TopAbs_EDGE,TopAbs_FACE,mapping)
    selected={'hub':[],'shroud':[]}
    for i in range(1,mapping.Extent()+1):
        edge=cq.Edge(TopoDS.Edge_s(mapping.FindKey(i)))
        faces=[cq.Face(TopoDS.Face_s(f)) for f in mapping.FindFromIndex(i)]
        if len(faces)!=2 or faces[0].isSame(faces[1]) or edge.Length()<1e-7:continue
        vv=[cq.Vertex.makeVertex(*edge.positionAt(q).toTuple()) for q in (.17,.5,.83)]
        # Do not round inlet/outlet rims or the meridional-domain seams.
        if any(max(v.distance(e) for v in vv)<1e-4 for e in envelope.Edges()):continue
        for key,fs in walls.items():
            if radii[key+'_mm'] and any(max(v.distance(f) for v in vv)<1e-4 for f in fs):
                selected[key].append(edge)
    return selected


def _tight_volume(shape):
    from OCP.BRepGProp import BRepGProp
    from OCP.GProp import GProp_GProps
    props=GProp_GProps();BRepGProp.VolumeProperties_s(shape.wrapped,props,1e-8,True,False)
    return float(props.Mass())


def clean_valid(shape,fallbacks=None,what='shape'):
    """shape.clean() (merge faces of the same surface), or the Boolean result itself when the merge gives an invalid
    B-rep (a guard: the merge can turn a valid Boolean result into an invalid one).
    The fallback applies only when the Boolean result is valid and its cleaned copy is not. The returned shape then
    keeps the faces that clean() would merge (more faces, same volume). No tested design triggers it; when it
    triggers, `what` is appended to the list `fallbacks` (the callers put that list in the export report as
    'clean_fallback') and a warning is logged, so an extra-face result is never silent."""
    cleaned=shape.clean()
    if cleaned.isValid() or not shape.isValid():return cleaned
    import logging
    logging.getLogger(__name__).warning('clean() gave an invalid B-rep for the %s; the uncleaned Boolean result is used',what)
    if fallbacks is not None:fallbacks.append(what)
    return shape


# Fuzzy value (mm) of the fluid Boolean for designs with splitter blades. radial_pump with one splitter (LE 0.35):
# the plain cut is valid but 2.4 % too small, with 20 extra faces; with the fuzzy value the volume equals
# V(envelope) - Z x (V(envelope ∩ main) + V(envelope ∩ splitter)) within 6e-7. The legacy kinds (fluid, assembly,
# fluid_sector) keep the plain cut for designs without splitters. The six export choices use the fuzzy cut on every
# design: without splitters it gives the same face count and a volume error of 2.1e-7 against 1.7e-7 for the plain
# cut.
SPLITTER_FUZZY_MM=1e-5
# Fluid volume gate of the export choices: V(fluid) against V(envelope) - Z x sum over the blade shapes of
# V(envelope ∩ blade), relative. Measured 1.1e-7..2.0e-7 on six presets and on radial_pump with a splitter (note H2:
# 5.8e-7); the plain cut with a splitter fails by 2.4e-2 (a lost part of a passage). manufacturing_turbine (TE bevel)
# measures 3.8e-5: the plain and the fuzzy cut agree to 8e-10, but they remove 24 mm3 more than three independent
# estimates of the blade volume inside the envelope (intersect, common, blade minus outside). Cause not found yet.
# Not the fillets (the gate runs on the unfilleted fluid) and not integration precision (the estimates agree to 1e-9).
# Limit 1e-3: 26 x the largest measured value, and 24 x below the known failure (2.4e-2).
FLUID_GATE_REL=1e-3


def fluid_volume_gate(envelope,blades,blade_count,fluid):
    """Relative error of V(fluid) against V(envelope) - Z x sum V(envelope ∩ blade). The blades of one passage are
    disjoint and the Z passages are rotated copies, so the sum over one passage times Z is the blade volume inside
    the envelope. Raises DesignError above FLUID_GATE_REL."""
    from turboblade import blade_core as core
    ve=_tight_volume(envelope)
    vb=sum(_tight_volume(s) for b in blades for s in envelope.intersect(b).Solids())
    expected=ve-blade_count*vb
    err=abs(_tight_volume(fluid)-expected)/expected
    if err>FLUID_GATE_REL:
        raise core.DesignError('Fluid volume gate failed: V(fluid) differs from V(envelope) - Z x V(envelope ∩ blades) '
                               'by %.2e (limit %.0e); the blade Boolean lost or kept material'%(err,FLUID_GATE_REL))
    return float(err)


def _cut_fuzzy(shape,tools,fuzzy):
    """shape minus all tools in one BRepAlgoAPI_Cut with a fuzzy value (mm)."""
    from turboblade import blade_core as core
    import cadquery as cq
    from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
    from OCP.TopTools import TopTools_ListOfShape
    args=TopTools_ListOfShape();args.Append(shape.wrapped)
    cut_tools=TopTools_ListOfShape()
    for tool in tools:cut_tools.Append(tool.wrapped)
    op=BRepAlgoAPI_Cut();op.SetArguments(args);op.SetTools(cut_tools);op.SetFuzzyValue(fuzzy)
    op.SetRunParallel(True);op.Build()   # as CadQuery's own Boolean operations
    if not op.IsDone():raise core.DesignError('Unfilleted fluid Boolean failed')
    return cq.Shape.cast(op.Shape())


def _fluid_domain(d,kind,choice=False):
    """Full-annulus fluid (envelope minus all blades, with requested junction fillets) and its report.
    choice=True (the six export choices): fuzzy cut on every design and the fluid volume gate before the fillets.
    choice=False (legacy kinds): the plain cut for designs without splitters, no gate (unchanged code and volumes).
    Returns (fluid, report, envelope, span extension of the cutters)."""
    from turboblade import blade_core as core
    import cadquery as cq
    from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet
    envelope=core.make_envelope(d);m=d['manufacturing'];rads=m['fillets']
    # Recompute span-extended cutters as in prior releases, but do NOT bridge
    # a requested detached tip/root gap. This remains a sampling approximation.
    extension=[.12 if m['clearance'][k+'_mm']==0 else 0. for k in ('hub','shroud')]
    blades=[core.make_blade(d,extension,i) for i in range(1+len(d['splitters']))]
    cutters=[b.rotate((0,0,0),(0,0,1),i*360/d['blade_count']) for i in range(d['blade_count']) for b in blades]
    fallbacks=[]
    if choice:fluid=clean_valid(_cut_fuzzy(envelope,cutters,SPLITTER_FUZZY_MM),fallbacks,'fluid')
    else:fluid=clean_valid(_cut_fuzzy(envelope,cutters,SPLITTER_FUZZY_MM) if d['splitters'] else envelope.cut(*cutters))
    if not fluid.isValid() or len(fluid.Solids())!=1:raise core.DesignError('Unfilleted fluid Boolean failed')
    gate=fluid_volume_gate(envelope,blades,d['blade_count'],fluid) if choice else None
    report={'te_bevel':copy.deepcopy(m['te_cut']),'pressure_side_assignment':m['pressure_side'],
            'requested_fillet_mm':copy.deepcopy(rads),'fillet_status':'NOT_REQUESTED',
            'end_gaps_mm':copy.deepcopy(m['clearance']),'stock_definition':'Sampled normal-offset endwall stock; not a complete rotor mechanical design',
            'fluid_domain':'Full annulus' if kind!='fluid_sector' else 'One radial periodic sector, face names/mesh not assigned',
            'performance_verified':False,'separate_blade_cutter_exact_identity':False,**core.envelope_features(d)}
    if gate is not None:report['fluid_volume_gate_rel_err']=gate
    if fallbacks:report['clean_fallback']=fallbacks
    if any(rads.values()):
        selected=_fillet_edges(fluid,_wall_faces(d,envelope),rads,envelope)
        for key in ('hub','shroud'):
            if rads[key+'_mm'] and not selected[key]:raise core.DesignError('No supported junction contour found on '+key+'; no fillet was silently omitted')
        builder=BRepFilletAPI_MakeFillet(fluid.wrapped)
        for key,edges in selected.items():
            for edge in edges:builder.Add(float(rads[key+'_mm']),edge.wrapped)
        try:builder.Build()
        except Exception as exc:raise core.DesignError('Junction fillet kernel failed; requested radius retained: '+str(exc)) from exc
        if not builder.IsDone():raise core.DesignError('Junction fillet kernel rejected this geometry/radius. Change radius or simplify end geometry; no partial fillet exported.')
        blended=cq.Shape.cast(builder.Shape()).fix()
        if not blended.isValid() or len(blended.Solids())!=1:raise core.DesignError('Fillet B-rep validity/solid-count gate failed')
        removed=fluid.Volume()-blended.Volume()
        if removed<=1e-8:raise core.DesignError('Selected operation did not remove fluid at an attached junction (add material fillet)')
        fluid=blended
        report.update(fillet_status='KERNEL_BUILT',selected_junction_edges={k:len(v) for k,v in selected.items()},
                      added_material_total_mm3=float(removed),fillet_contours=int(builder.NbContours()),
                      construction='Kernel convex rounding of fluid corner; exact complementary material fillet')
    if not fluid.isValid() or len(fluid.Solids())!=1 or fluid.Volume()<=0:raise core.DesignError('Fluid Boolean is invalid/disconnected')
    return fluid,report,envelope,extension


def _support_stock(d,envelope,cone):
    """Endwall support stock that contains the fluid envelope; with a cone, the cone body is fused to it."""
    from turboblade import blade_core as core
    stock=_expanded_stock(d)
    # Containment is checked against the cone-free envelope: past the cone the fluid reaches the axis, outside the stock.
    if cone:
        free=copy.deepcopy(d);free.pop('runner_cone')
        gate=core.make_envelope(free)
    else:gate=envelope
    missing=gate.cut(stock)
    missing_volume=sum(s.Volume() for s in missing.Solids())
    if missing_volume>max(1e-5,gate.Volume()*1e-8):raise core.DesignError('Support stock does not contain the requested fluid envelope')
    if cone:
        stock=stock.fuse(core.make_cone_body(d)).clean()
        if not stock.isValid() or len(stock.Solids())!=1:raise core.DesignError('Stock and runner cone did not fuse into one valid solid')
    return stock


def _sector_wedge(d,extension,bb):
    """Planar periodic wedge of one pitch, centred on the angular mid-point of every blade (incl. span-extended
    cutter), large enough to hold the bounding box bb. Returns (wedge, start angle deg, blade wrap deg, pitch deg)."""
    from turboblade import blade_core as core
    import cadquery as cq
    radius=1.2*max(abs(bb.xmin),abs(bb.xmax),abs(bb.ymin),abs(bb.ymax))*math.sqrt(2)
    pitch=360/d['blade_count'];height=bb.zlen+2
    wedge=cq.Solid.makeCylinder(radius,height,cq.Vector(0,0,bb.zmin-1),cq.Vector(0,0,1),pitch)
    ang=[]
    for i in range(1+len(d['splitters'])):
        g=core.sample(d,max(extension),i)
        pts=[g['plus'],g['minus']]+[g[k] for k in ('le_cap','te_cap') if k in g]
        ang+=[np.degrees(np.arctan2(p[...,1],p[...,0])).ravel() for p in pts]
    ang=np.concatenate(ang);ref=float(np.median(ang))
    ang=ref+(ang-ref+180)%360-180
    lo,hi=float(ang.min()),float(ang.max());wrap=hi-lo
    if wrap+0.5>pitch:raise core.DesignError('Blade wraps %.2f deg, more than the pitch %.2f deg; a planar periodic sector cannot contain it. Use periodic surfaces that follow the camber.'%(wrap,pitch))
    theta0=(lo+hi)/2-pitch/2
    return wedge.rotate((0,0,0),(0,0,1),theta0),theta0,wrap,pitch


def _sector(shape,wedge,d,expected_solids,role):
    """Intersect a rotationally periodic body with the wedge. Gate: valid, solid count, Z x sector volume = full volume."""
    from turboblade import blade_core as core
    result=shape.intersect(wedge).clean()
    vol_sector=_tight_volume(result);vol_full=_tight_volume(shape)
    err=abs(vol_sector*d['blade_count']-vol_full)/vol_full
    # The gate catches a missing or duplicated piece (error of order 1/blade_count). Filleted junctions are not
    # exactly rotation-symmetric in the B-rep: manufacturing_turbine gives 3.3e-5, so 1e-5 rejected valid sectors.
    if not result.isValid() or len(result.Solids())!=expected_solids or err>1e-4:
        body='' if role=='fluid' else ' for the '+role+' body'
        raise core.DesignError('Periodic-sector volume/solid gate failed%s (relative volume error %.2e)'%(body,err))
    return result,float(err)


# The revolved bodies have a seam at theta = 0; a blade that starts there can make the fluid cut fail a kernel gate.
# The helper builds as given first (designs that build today keep their result), then with all blades turned by
# 2/3 and 1/3 pitch, and turns the bodies back. A refusal that turning cannot change is raised at once.
BLADE_TURNS=(2/3,1/3)


def _turned_build(data,build,rotate):
    """build(design) -> result; rotate(result, deg) turns the result about +Z. Raises the first error if every turn fails."""
    from turboblade import blade_core as core
    from turboblade import periodic_sheet
    try:return build(data)
    except core.DesignError as first:
        if str(first) in (core.CONE_SECTOR_REFUSAL,periodic_sheet.REFUSAL_TOUCH):raise
        err=first
    d=core.normalize(data);pitch=360./d['blade_count']
    for turn in BLADE_TURNS:
        t=copy.deepcopy(d);t['stacking']=[float(x)+turn*pitch for x in d['stacking']]
        try:result=build(t)
        except core.DesignError:continue
        return rotate(result,-turn*pitch)
    raise err


def make_assembly_and_fluid(data,kind):
    def turn(shape,deg):
        out=shape.rotate((0,0,0),(0,0,1),deg);out.tb_features=shape.tb_features;return out
    return _turned_build(data,lambda d:_assembly_and_fluid(d,kind),turn)


def _assembly_and_fluid(data,kind):
    from turboblade import blade_core as core
    from turboblade import runner_cone
    d=core.normalize(data);core.validate(d)
    cone=runner_cone.geometric(d)
    if kind=='fluid_sector' and cone:raise core.DesignError(core.CONE_SECTOR_REFUSAL)
    stock=_support_stock(d,core.make_envelope(d),cone) if kind=='assembly' else None
    fluid,report,envelope,extension=_fluid_domain(d,kind)
    if kind=='assembly':
        result=stock.cut(fluid).clean()
        if not result.isValid():raise core.DesignError('Assembly Boolean failed')
        report['fluid_volume_mm3']=float(fluid.Volume())
    elif kind=='fluid_sector':
        wedge,theta0,wrap,pitch=_sector_wedge(d,extension,fluid.BoundingBox())
        result,err=_sector(fluid,wedge,d,1,'fluid')
        report['sector_blade_wrap_deg']=wrap
        report.update(sector_pitch_deg=pitch,sector_start_deg=theta0,sector_volume_relative_error=err)
    else:result=fluid
    result.tb_features=report
    return result


# Export choices: scope (one periodic passage or the full 360 degrees) and the bodies written, in file order.
EXPORT_CHOICES={'periodic_fluid':('periodic',('fluid',)),'periodic_solid':('periodic',('solid',)),
                'periodic_both':('periodic',('fluid','solid')),'full_fluid':('full',('fluid',)),
                'full_solid':('full',('solid',)),'full_both':('full',('fluid','solid'))}
# Choice whose one body is the same shape as an older CAD kind.
CHOICE_KIND={'full_fluid':'fluid'}


def periodic_box(d,envelope):
    """(z0, z1, r0, r1) rectangle of the periodic sheets, sized from W = envelope U hub solid U shroud solid (the
    runner's outer body, which holds the fluid and the runner), using the solids that are present and enabled.
    Fluid-only choices use the same rectangle, so every periodic choice of one design gets the same pair of sheets.
    Without an enabled hub solid the rectangle comes from the envelope with r_min 2 mm; the solid choices refuse
    that design anyway."""
    from turboblade import periodic_sheet
    from turboblade import runner_solid
    from turboblade import wall_solids
    bb=envelope.BoundingBox();r_min=2.
    if wall_solids.geometric(d,'hub_solid'):
        # The sheets must reach below the smallest hub profile radius (the bore) to cut the hub ring.
        r_min=min(2.,float(wall_solids.profile(d,'hub_solid')[:,1].min())/2)
    for key in wall_solids.KEYS:
        body=runner_solid.make_body(d,key)
        if body is not None:bb=bb.add(body.BoundingBox())
    return periodic_sheet.box_for(bb,r_min)


def periodic_sheets(d,envelope):
    """(A, B, box): the curved periodic sheets of one design (periodic_sheet.sheets) on the periodic_box rectangle."""
    from turboblade import periodic_sheet
    box=periodic_box(d,envelope);A,B=periodic_sheet.sheets(d,box)
    return A,B,box


def make_export_bodies(data,choice):
    """Bodies of one export choice (see _export_bodies), retried with turned blades when a kernel gate fails."""
    def turn(result,deg):
        bodies,report=result
        for b in bodies:b['shape']=b['shape'].rotate((0,0,0),(0,0,1),deg)
        return bodies,report
    return _turned_build(data,lambda d:_export_bodies(d,choice),turn)


def _export_bodies(data,choice):
    """Bodies of one export choice, on one code path. Fluid: the full fluid domain. Solid: the runner
    (runner_solid.make_runner: hub solid, blades, shroud solid, junction fillets, cone), built from the same fluid.
    A solid choice without an enabled hub solid is refused by runner_solid.check before any CAD.
    Periodic choices split each body with the same two curved sheets A and B (periodic_sheet), so the fluid and the
    solid sectors share their periodic faces and B is A rotated by one pitch.
    Returns (list of {'name','role','shape'} in file order, report)."""
    from turboblade import blade_core as core
    from turboblade import runner_cone
    from turboblade import runner_solid
    from turboblade import periodic_sheet
    if choice not in EXPORT_CHOICES:raise core.DesignError('Unknown export choice '+str(choice))
    scope,roles=EXPORT_CHOICES[choice]
    d=core.normalize(data);core.validate(d)
    cone=runner_cone.geometric(d)
    if scope=='periodic' and cone:raise core.DesignError(core.CONE_SECTOR_REFUSAL)
    if 'solid' in roles:runner_solid.check(d)
    parts=_fluid_domain(d,'fluid_sector' if scope=='periodic' else 'fluid',choice=True)
    fluid,report,envelope,extension=parts
    # These choices do not use the offset support stock of the legacy kind `assembly`.
    report.pop('stock_definition',None)
    shapes={'fluid':fluid}
    if 'solid' in roles:
        shapes['solid'],runner_report=runner_solid.make_runner(d,parts)
        report.update(solid_definition=runner_report['solid_definition'],runner=runner_report)
    report.update(export_choice=choice,export_scope=scope,bodies=list(roles))
    if scope=='periodic':
        A,B,box=periodic_sheets(d,envelope)
        clear=periodic_sheet.check_clear(d,A)
        z=d['blade_count'];errs={}
        # The runner sector is cut from the W sector by the fluid sector (periodic_sheet.split_runner_sector), so that
        # fluid and solid hold one copy of each edge where a sheet meets a shared wall.
        full=dict(shapes)
        for role in ('fluid','solid'):
            if role not in roles:continue
            if role=='solid' and 'fluid' in roles:
                shapes[role],rep=periodic_sheet.split_runner_sector(full['solid'],runner_solid.union(d,envelope),shapes['fluid'],A,B,z)
            else:shapes[role],rep=periodic_sheet.split_sector(full[role],A,B,z)
            errs[role]=rep['rel_err']
        report.update(sector_pitch_deg=360/z,sector_volume_relative_error=errs,sheet_box_mm=[float(x) for x in box],
                      sheet_blade_distance_mm=clear,
                      periodic_faces='Two curved sheets: A follows the mid-passage line of the blade (theta = camber - pitch/2; with splitters '
                                     'the mid line between the last splitter and the next main blade), '
                                     'B is A rotated by sector_pitch_deg about +Z; fluid and solid share A and B')
    return [{'name':role,'role':role,'shape':shapes[role]} for role in roles],report


def cad_clearance(data):
    """Kernel minimum distance, not a flow-normal throat-area calculation."""
    from turboblade import blade_core as core
    from OCP.BRepExtrema import BRepExtrema_DistShapeShape
    d=core.normalize(data);core.validate(d)
    # Use unfilleted standalone material: report this scope explicitly.
    clean=copy.deepcopy(d);clean['manufacturing']['fillets']={'hub_mm':0.,'shroud_mm':0.}
    # Blade shells: the kernel distance to a solid reports 0 (inside) where a shell gives the true gap.
    blades=[core.make_blade(clean,blade_index=i).Shells()[0] for i in range(1+len(d['splitters']))]
    comparisons=[]
    for i,a in enumerate(blades):
        for j,b in enumerate(blades):
            offsets=[1] if i==j else ([0,1] if i<j else [1])
            for k in offsets:
                other=b.rotate((0,0,0),(0,0,1),k*360/d['blade_count'])
                dist=BRepExtrema_DistShapeShape(a.wrapped,other.wrapped);dist.Perform()
                if not dist.IsDone():raise core.DesignError('CAD distance operation failed')
                val=float(dist.Value());pa=dist.PointOnShape1(1);pb=dist.PointOnShape2(1)
                comparisons.append({'blade_a':i,'blade_b':j,'pitch_offset':k,'distance_mm':val,
                    'point_a_mm':[pa.X(),pa.Y(),pa.Z()],'point_b_mm':[pb.X(),pb.Y(),pb.Z()]})
    return {'status':'CAD_DISTANCE','minimum_distance_mm':min(x['distance_mm'] for x in comparisons),
            'adjacent_pair_comparisons':comparisons,'scope':'Unfilleted standalone blades, same and adjacent pitch only; not a global row collision proof',
            'is_flow_normal_throat':False,'includes_fillets':False,'cfd_run':False,
            'contact_or_interference_possible':any(x['distance_mm']<1e-6 for x in comparisons),
            'warning':'Zero/near-zero distance requires explicit contact/interference inspection; a passing parameter screen is not a collision certificate.'}
