"""Explicit one-dimensional design-point model, not a CFD solver.
C = U + W. Euler work to fluid is U_TE*Cu_TE - U_LE*Cu_LE.
Pump: work = g*H/eta_h. Turbine: work = -eta_h*g*H.
Incompressible by default. With the optional design key `gas` (perfect gas, pump only) the same work
feeds a compressible station model: head_m = isentropic total enthalpy rise / g, eta_h = isentropic
total-to-total efficiency, rho_kgm3 = inlet total density, flow_m3s = mass flow / rho_kgm3.
"""
from __future__ import annotations
import copy, math
import numpy as np

POINT_KEYS={'enabled','example_only','flow_m3s','speed_rpm','head_m','eta_h','rho_kgm3','gravity_ms2',
            'closure','swirl_le_ms','swirl_te_ms','swirl_law','open_area_fraction','incidence_target_deg','deviation_target_deg'}

def validate_point(point):
    from turboblade.blade_core import DesignError
    if not isinstance(point,dict) or set(point)!=POINT_KEYS: raise DesignError('Incorrect design_point fields')
    p=copy.deepcopy(point)
    for k in ('enabled','example_only'):
        if not isinstance(p[k],bool):raise DesignError(k+' must be boolean')
    bounds={'flow_m3s':(1e-10,1e6),'speed_rpm':(-1e6,1e6),'head_m':(1e-8,1e6),'eta_h':(.01,1),
            'rho_kgm3':(.01,30000),'gravity_ms2':(.001,100),'swirl_le_ms':(-1e5,1e5),'swirl_te_ms':(-1e5,1e5),
            'incidence_target_deg':(-30,30),'deviation_target_deg':(-30,30)}
    for k,(lo,hi) in bounds.items():
        if isinstance(p[k],bool) or not isinstance(p[k],(float,int)) or not math.isfinite(p[k]) or not lo<=p[k]<=hi:raise DesignError('Invalid design point '+k)
        p[k]=float(p[k])
    if abs(p['speed_rpm'])<.01:raise DesignError('Speed must be nonzero; sign defines rotation')
    if p['closure'] not in ('pump_inlet_swirl','turbine_exit_swirl','manual_swirl','blade_angles'):raise DesignError('Unknown hydraulic closure')
    if p['swirl_law'] not in ('free_vortex','constant','forced_vortex'):raise DesignError('Unknown swirl law')
    a=np.asarray(p['open_area_fraction'],float)
    if a.shape!=(2,) or not np.isfinite(a).all() or np.any(a<.1) or np.any(a>1):raise DesignError('Open-area fractions must be in [0.1,1]')
    p['open_area_fraction']=a.tolist()
    return p

GAS_KEYS={'t01_k','cp_jkgk','gamma'}
GAS_CLOSURES=('pump_inlet_swirl','manual_swirl')

def validate_gas(d):
    """Check the optional `gas` key of a normalized design; return a copy with float values."""
    from turboblade.blade_core import DesignError
    g=d['gas']
    if not isinstance(g,dict) or set(g)!=GAS_KEYS:raise DesignError('Incorrect gas fields: t01_k, cp_jkgk, gamma')
    out={}
    for k,lo,hi in (('t01_k',100,2000),('cp_jkgk',100,20000),('gamma',1.01,1.7)):
        v=g[k]
        if isinstance(v,bool) or not isinstance(v,(float,int)) or not math.isfinite(v) or not lo<=v<=hi:raise DesignError(f'Invalid gas {k}: {lo}..{hi}')
        out[k]=float(v)
    if d['machine']!='pump':raise DesignError('The gas model supports machine "pump" only; remove gas for a turbine.')
    if d['design_point']['closure'] not in GAS_CLOSURES:raise DesignError('The gas model supports the closures pump_inlet_swirl and manual_swirl only.')
    return out

class _Refusal(Exception):
    """A physical refusal of a valid design (choking, swirl above the total enthalpy, flow angle near 90 degrees, zero passage area). calculate returns it as data."""

def _gas_station(edge,md,A,p0,T0,cp,R,cu_rms):
    """Subsonic-meridional root of md = rho(T) A Cm, with T = T0 - (Cm^2 + Cu^2)/(2 cp) and isentropic density from (p0,T0).
    Returns Cm, T, rho, p. Refuses with the maximum mass flow when md reaches the choking maximum (meridional Mach 1)."""
    gm=cp/(cp-R);T0s=T0-cu_rms*cu_rms/(2*cp)
    if T0s<=0:raise _Refusal(f'Swirl at the {edge.upper()} station exceeds the total enthalpy.')
    f=lambda c:(p0/(R*T0))*((T0s-c*c/(2*cp))/T0)**(1/(gm-1))*A*c
    cmax=math.sqrt(2*cp*T0s*(gm-1)/(gm+1));fmax=f(cmax)
    if md>=fmax:raise _Refusal(f'Choked at the {edge.upper()} station: mass flow {md:.4g} kg/s is not below the maximum {fmax:.4g} kg/s '
        'for this flow area and these total conditions. Lower the mass flow or enlarge the passage.')
    lo,hi=0.,cmax
    for _ in range(100):
        mid=(lo+hi)/2
        if f(mid)<md:lo=mid
        else:hi=mid
    c=(lo+hi)/2;T=T0s-c*c/(2*cp)
    return c,T,(p0/(R*T0))*(T/T0)**(1/(gm-1)),p0*(T/T0)**(gm/(gm-1))

def _is_advanced(d):
    return bool(d['trim_profiles']['enabled'] or d['surface_method']=='ruled' or any(d['manufacturing']['clearance'].values()))

def _section_weights(points,across,stream,vs):
    """Quasi-orthogonal section of revolution: flow-area weights (across line projected normal to the unit stream
    direction) and surface weights, both in m2 per unit span. points, across and stream are (n,2) arrays in (z,r) mm."""
    stream=stream/np.linalg.norm(stream,axis=1)[:,None]
    projected=np.abs(stream[:,0]*across[:,1]-stream[:,1]*across[:,0])
    return 2*np.pi*points[:,1]*projected*1e-6,2*np.pi*points[:,1]*np.linalg.norm(across,axis=1)*1e-6

def _cut_section(d,cuts,vs):
    """Points, across vectors and raw stream tangents of the section whose hub and shroud ends sit at the cuts [lo,hi]."""
    from turboblade import blade_core as core
    u=(1-vs)*cuts[0]+vs*cuts[1]
    h=core.mer_curve(d['hub'],u,d['meridional_types']['hub']);s=core.mer_curve(d['shroud'],u,d['meridional_types']['shroud'])
    dh=core.mer_curve(d['hub'],u,d['meridional_types']['hub'],True);ds=core.mer_curve(d['shroud'],u,d['meridional_types']['shroud'],True)
    p=h*(1-vs[:,None])+s*vs[:,None];stream=dh*(1-vs[:,None])+ds*vs[:,None]
    return u,p,s-h+stream*(cuts[1]-cuts[0]),stream

def _station(d,edge,vs):
    from turboblade import blade_core as core
    if _is_advanced(d):
        # Idealized active blade span. All Q is assigned here; no gap leakage model.
        g=core.sample(d,layer_values=vs);idx=0 if edge=='le' else -1
        points=g['meridional'][:,idx];across=np.gradient(points,vs,axis=0,edge_order=2)
        stream=np.gradient(g['meridional'],g['u'],axis=1,edge_order=2)[:,idx]
        weights,surf=_section_weights(points,across,stream,vs)
        area=float(np.trapezoid(weights,vs));surface=float(np.trapezoid(surf,vs))
        if area<=1e-12:raise _Refusal('Zero projected flow area at '+edge)
        r=points[:,1]*.001;rmean=float(np.trapezoid(r*weights,vs)/area)
        return {'radius':r,'weights':weights,'area':area,'surface':surface,'rmean':rmean,'u':g['actual_u'][:,idx]}
    u,p,across,stream=_cut_section(d,d['cuts'][edge],vs)
    # Project revolved edge surface normal onto assumed meridional flow.
    weights,surf=_section_weights(p,across,stream,vs)
    area=float(np.trapezoid(weights,vs));surface=float(np.trapezoid(surf,vs))
    if area<=1e-12:raise _Refusal('Zero projected flow area at '+edge)
    r=p[:,1]*.001;rmean=float(np.trapezoid(r*weights,vs)/area)
    return {'radius':r,'weights':weights,'area':area,'surface':surface,'rmean':rmean,'u':u}

def area_along_m(data,n=41):
    """Quasi-orthogonal flow area along the meridional path, from the LE station (fraction 0) to the TE station (fraction 1).
    A plain design moves the hub and shroud cuts linearly from the LE cuts to the TE cuts, so the end values equal the
    projected_area_m2 of the velocity triangles. A design with trim, ruled surface or end gaps uses the sampled blade
    stations. m_mm is the length along the mid-span meridional path; areas in m2, surface_area_m2 is the revolved section."""
    from turboblade import blade_core as core
    d=core.normalize(data);core.validate(d);vs=np.linspace(0,1,201)
    if _is_advanced(d):
        g=core.sample(d,layer_values=vs);mer=g['meridional'];across=np.gradient(mer,vs,axis=0,edge_order=2)
        stream=np.gradient(mer,g['u'],axis=1,edge_order=2);mid=mer[100];count=mer.shape[1]
        sections=[(mer[:,i],across[:,i],stream[:,i]) for i in range(count)]
    else:
        count=int(n);fr=np.linspace(0,1,count);le,te=d['cuts']['le'],d['cuts']['te'];sections=[];mid=[]
        for t in fr:
            _,p,across,stream=_cut_section(d,[(1-t)*le[0]+t*te[0],(1-t)*le[1]+t*te[1]],vs);sections.append((p,across,stream));mid.append(p[100])
        mid=np.asarray(mid)
    area=[];surface=[]
    for points,across,stream in sections:
        weights,surf=_section_weights(points,across,stream,vs);area.append(float(np.trapezoid(weights,vs)));surface.append(float(np.trapezoid(surf,vs)))
    if min(area)<=1e-12:raise core.DesignError('Zero projected flow area along M')
    m=np.r_[0,np.cumsum(np.linalg.norm(np.diff(mid,axis=0),axis=1))]
    return {'fraction':[i/(count-1) for i in range(count)],'m_mm':m.tolist(),'percent_m':(100*m/max(m[-1],1e-12)).tolist(),'area_m2':area,'surface_area_m2':surface}

def calculate(data):
    from turboblade import blade_core as core
    d=core.normalize(data);p=d['design_point'];gas=d.get('gas')
    if not p['enabled']:return {'status':'DISABLED','message':'Enable and review explicit design-point assumptions.','cfd_run':False}
    try:
        core.validate(d)
        vs=np.linspace(0,1,201);stations=[_station(d,e,vs) for e in ('le','te')]
        omega=2*np.pi*p['speed_rpm']/60;Q=p['flow_m3s'];grav=p['gravity_ms2'];eta=p['eta_h']
        exponent={'free_vortex':-1,'constant':0,'forced_vortex':1}[p['swirl_law']]
        def average(a,s):return float(np.trapezoid(a*s['weights'],vs)/s['area'])
        K=[]
        for j,s in enumerate(stations):
            s['Cm']=None if gas else Q/(s['area']*p['open_area_fraction'][j]);s['U']=omega*s['radius'];s['f']=(s['radius']/s['rmean'])**exponent
            K.append(average(s['U']*s['f'],s))
        target=(grav*p['head_m']/eta) if d['machine']=='pump' else (-eta*grav*p['head_m'])
        le,te=p['swirl_le_ms'],p['swirl_te_ms'];closure=p['closure']
        if closure=='pump_inlet_swirl':te=(target+K[0]*le)/K[1]
        if closure=='turbine_exit_swirl':le=(K[1]*te-target)/K[0]
        if closure!='blade_angles':
            for s,val in zip(stations,[le,te]):s['Cu']=val*s['f']
        else:
            # Use metal direction at each edge, with explicit flow-minus-metal offsets.
            geom=core.sample(d,layer_values=vs)
            for j,s in enumerate(stations):
                beta=geom['beta'][:,0 if j==0 else -1]+p['incidence_target_deg' if j==0 else 'deviation_target_deg']
                if np.max(np.abs(beta))>=89:raise _Refusal('Metal angle plus incidence/deviation approaches 90 degrees')
                s['Cu']=s['U']+s['Cm']*np.tan(np.deg2rad(beta))
        g=core.sample(d,layer_values=np.unique(np.r_[np.linspace(0,1,max(5,len(d['layers']))),d['layers']]))
        E=average(stations[1]['U']*stations[1]['Cu'],stations[1])-average(stations[0]['U']*stations[0]['Cu'],stations[0])
        implied=E*eta/grav if d['machine']=='pump' else -E/(eta*grav)
        gs=_gas_state(d,gas,stations,vs,E,average) if gas else None
        result=[]
        for v in d['layers']:
            row={'span':v}; jj=int(np.argmin(np.abs(g['v']-v)))
            for j,key in enumerate(('le','te')):
                s=stations[j];r=float(np.interp(v,vs,s['radius']));U=omega*r;Cm=s['Cm'];Cu=float(np.interp(v,vs,s['Cu']));Wu=Cu-U
                beta=math.degrees(math.atan2(Wu,Cm));alpha=math.degrees(math.atan2(Cu,Cm));metal=float(g['beta'][jj,0 if j==0 else -1])
                row[key]={'radius_m':r,'U_ms':U,'Cm_ms':Cm,'Cu_ms':Cu,'Wu_ms':Wu,'C_ms':math.hypot(Cu,Cm),'W_ms':math.hypot(Wu,Cm),
                    'alpha_meridional_deg':alpha,'beta_meridional_deg':beta,'beta_from_negative_tangent_deg':90+beta,
                    'metal_beta_meridional_deg':metal,'flow_minus_metal_deg':beta-metal,
                    'vector_closure_error_ms':abs(Cu-(U+Wu))}
                if gs:row[key]['mach_abs']=row[key]['C_ms']/s['a'];row[key]['mach_rel']=row[key]['W_ms']/s['a']
            row['euler_work_to_fluid_Jkg']=row['te']['U_ms']*row['te']['Cu_ms']-row['le']['U_ms']*row['le']['Cu_ms'];result.append(row)
        warnings=['ASSUMED 1D DESIGN POINT: not an achieved head or efficiency prediction.',
           'Incompressible, steady, uniform meridional velocity at each edge; no radial-equilibrium solution.',
           'Open-area fraction is user supplied, not inferred from blade blockage.',
           'Slip, leakage, disk friction, cavitation, compressibility and stator/draft-tube losses are not independently modeled.',
           'Incidence/deviation are signed flow angle minus metal angle, both from +meridional toward +theta.']
        if gs:
            warnings[1]='Perfect gas, steady, uniform meridional velocity, density and sound speed at each edge; no radial-equilibrium solution.'
            warnings[3]='Slip, leakage, disk friction, shocks, diffuser and losses by type are not independently modeled; eta_h is the given isentropic total-to-total efficiency.'
            if gs['mass_flow_kgs']>gs['le_throat_estimate_kgs']:warnings.append(
                f"LE throat ESTIMATE {gs['le_throat_estimate_kgs']:.4g} kg/s (relative totals, area 2 pi r cos(beta) - Z t) is below the mass flow {gs['mass_flow_kgs']:.4g} kg/s: "
                'the inducer throat may choke. This is an estimate, not a refusal.')
        if p['example_only']:warnings.insert(0,'EXAMPLE inputs: not supplied or approved by the user.')
        if d['splitters']:warnings.append('Velocity triangles describe main blade LE/TE only, not internal splitter stations.')
        if any(e['type']=='ellipse' for e in d['edges'].values()):warnings.append('Flow stations are the base cut planes, not the protruding ellipse tips.')
        if any(d['manufacturing']['clearance'].values()):warnings.append('All specified Q is assigned to the active blade span; tip/root-gap leakage is neglected. This is an explicit idealization, not a flow split prediction.')
        if any(d['manufacturing']['fillets'].values()):warnings.append('Fillet blockage is not inferred; provide a reviewed open-area fraction. Triangles use nominal geometry.')
        if d['manufacturing']['te_cut']['enabled']:warnings.append('TE metal angle is the nominal uncut camber tangent, not the bevel slope.')
        if implied<=0:warnings.append('Sign inconsistency: inferred head is nonpositive for selected machine type.')
        if abs(implied-p['head_m'])>max(1e-8,.01*p['head_m']):warnings.append('Inferred head differs from requested head; manual/metal closure does not enforce the target.')
        out={'status':'ASSUMED_1D','machine':d['machine'],'closure':closure,'example_only':p['example_only'],'inputs':p,'layers':result,
            'stations':[{'edge':key,'projected_area_m2':s['area'],'surface_area_m2':s['surface'],'effective_area_m2':s['area']*p['open_area_fraction'][j],
                 'mean_radius_m':s['rmean'],'Cm_ms':s['Cm'],'mean_Cu_ms':average(s['Cu'],s),'reference_Cu_ms':float(np.interp(s['rmean'],np.sort(s['radius']),s['Cu'][np.argsort(s['radius'])]))}
                 for j,(key,s) in enumerate(zip(('le','te'),stations))],
            'euler_work_to_fluid_Jkg':E,'target_work_to_fluid_Jkg':target,'implied_head_m':implied,'target_head_m':p['head_m'],
            'head_residual_m':implied-p['head_m'],'rotor_power_to_fluid_W':p['rho_kgm3']*Q*E,
            'torque_to_fluid_Nm':p['rho_kgm3']*Q*E/omega,'hydraulic_power_rho_g_Q_H_W':p['rho_kgm3']*grav*Q*p['head_m'],
            'warnings':warnings,'cfd_run':False}
        if gs:
            for st,s in zip(out['stations'],stations):
                st.update({'T_static_K':s['T'],'p_static_Pa':s['p'],'rho_static_kgm3':s['rho'],'sound_speed_ms':s['a'],'T0_K':s['T0'],'p0_Pa':s['p0']})
            out['gas']=gs
        return out
    except _Refusal as e:return {'status':'REFUSED','message':str(e),'cfd_run':False}

def _gas_state(d,gas,stations,vs,E,average):
    """Totals, static states and Cm at both stations of a design with `gas`; also the LE throat estimate."""
    from turboblade import blade_core as core
    p=d['design_point'];cp,gm,T01=gas['cp_jkgk'],gas['gamma'],gas['t01_k'];R=cp*(gm-1)/gm
    p01=p['rho_kgm3']*R*T01;md=p['rho_kgm3']*p['flow_m3s']
    T02=T01+E/cp;p02=p01*(1+p['eta_h']*E/(cp*T01))**(gm/(gm-1))
    for j,(s,(T0,p0,edge)) in enumerate(zip(stations,((T01,p01,'le'),(T02,p02,'te')))):
        cu=math.sqrt(average(s['Cu']**2,s))
        s['Cm'],s['T'],s['rho'],s['p']=_gas_station(edge,md,s['area']*p['open_area_fraction'][j],p0,T0,cp,R,cu)
        s['a']=math.sqrt(gm*R*s['T']);s['T0']=T0;s['p0']=p0
    # LE throat estimate: choked mass flow of the relative flow through the area 2 pi r cos(beta metal) - Z t, per span slice.
    s=stations[0];gg=core.sample(d,layer_values=vs)
    b=np.radians(gg['beta'][:,0]);t=np.max(gg['thickness'][:,:8],axis=1)*1e-3;rad=s['radius'];h=s['weights']/(2*np.pi*rad)
    W2=s['Cm']**2+(s['Cu']-s['U'])**2;T0r=s['T']+W2/(2*cp);p0r=s['p']*(T0r/s['T'])**(gm/(gm-1))
    flux=p0r/np.sqrt(T0r)*math.sqrt(gm/R)*((gm+1)/2)**(-(gm+1)/(2*(gm-1)))
    gap=np.maximum(2*np.pi*rad*np.cos(b)-d['blade_count']*t,0)
    return {'t01_k':T01,'cp_jkgk':cp,'gamma':gm,'gas_constant_jkgk':R,'mass_flow_kgs':md,'p01_pa':p01,'T02_k':T02,'p02_pa':p02,
        'total_pressure_ratio':p02/p01,'total_temperature_ratio':T02/T01,'le_throat_estimate_kgs':float(np.trapezoid(flux*gap*h,vs))}

def fit_edge_angles(data):
    from turboblade import blade_core as core
    d=core.normalize(data);result=calculate(d)
    if result['status']!='ASSUMED_1D':raise core.DesignError(result.get('message','Design point is disabled'))
    if d['mode']!='beta':raise core.DesignError('Apply endpoint angles only in beta mode; no silent mode conversion')
    if d['trim_profiles']['enabled'] or d['surface_method']=='ruled' or d['cuts']!={'le':[0,0],'te':[1,1]}:raise core.DesignError('Endpoint fitting requires untrimmed main blade')
    if d['design_point']['closure']=='blade_angles':raise core.DesignError('Metal-angle closure cannot independently prescribe new metal angles')
    changes=[]
    for i,row in enumerate(result['layers']):
        for k,j,target in [('le',0,'incidence_target_deg'),('te',len(d['stations'])-1,'deviation_target_deg')]:
            val=row[k]['beta_meridional_deg']-d['design_point'][target]
            changes.append({'path':f'/beta/{i}/{j}','value':val})
    new=core.apply_patch(d,changes)
    return {'design':new,'changes':changes,'before':result,'after':calculate(new)}
