"""TurboBlade Lab: independent parametric rotor geometry, schema 0.3.
Canonical lengths mm, axis +Z, beta from meridional tangent toward +theta.
Design-point calculations are separate, explicitly assumed one-dimensional models.
"""
from __future__ import annotations
import copy, hashlib, json, math
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from turboblade.version import APP_VERSION as VERSION, GEOMETRY_SCHEMA_VERSION as SCHEMA_VERSION
class DesignError(ValueError): pass

def _finite(a, name):
    try: b=np.asarray(a,float)
    except (ValueError,TypeError) as exc: raise DesignError(name+' must be numeric') from exc
    if not np.isfinite(b).all(): raise DesignError(name+' must be finite')
    return b

def law(points,xs,x,kind='linear'):
    """Scalar law; Bezier treats xs as monotonically ordered control abscissae."""
    y=np.asarray(points,float); xs=np.asarray(xs,float); x=np.asarray(x,float)
    if kind=='linear': return np.interp(x,xs,y)
    if kind=='spline': return CubicSpline(xs,y,bc_type='natural',extrapolate=True)(x)
    if kind=='pchip': return PchipInterpolator(xs,y,extrapolate=True)(x)
    if kind=='bezier':
        n=len(xs)-1
        def ev(a,t):
            return sum(math.comb(n,k)*(1-t)**(n-k)*t**k*a[k] for k in range(n+1))
        lo=np.zeros_like(x); hi=np.ones_like(x)
        for _ in range(42):
            mid=(lo+hi)/2; below=ev(xs,mid)<x; lo=np.where(below,mid,lo); hi=np.where(below,hi,mid)
        return ev(y,(lo+hi)/2)
    raise DesignError('Unknown interpolation '+str(kind))

def mer_curve(ctrl,u,kind='bezier',derivative=False):
    p=np.asarray(ctrl,float); u=np.asarray(u,float)
    if kind=='bezier':
        if derivative: p=(len(p)-1)*np.diff(p,axis=0)
        n=len(p)-1
        return np.stack([math.comb(n,k)*(1-u)**(n-k)*u**k for k in range(n+1)],axis=-1)@p
    xs=np.linspace(0,1,len(p))
    if kind=='spline':
        c=CubicSpline(xs,p,axis=0,bc_type='natural'); return c(u,1 if derivative else 0)
    if derivative:
        i=np.clip(np.searchsorted(xs,u,side='right')-1,0,len(p)-2)
        return (p[i+1]-p[i])*(len(p)-1)
    return np.stack([np.interp(u,xs,p[:,k]) for k in range(2)],axis=-1)

def bezier(ctrl,u): return mer_curve(ctrl,u)
def bezier_derivative(ctrl,u): return mer_curve(ctrl,u,derivative=True)

def span_values(values,vs,v,method='general'):
    a=np.asarray(values,float); vs=np.asarray(vs,float); v=np.atleast_1d(v)
    if method=='endpoints': a=a[[0,-1]];vs=vs[[0,-1]]
    i=np.clip(np.searchsorted(vs,v,side='right')-1,0,len(vs)-2)
    f=(v-vs[i])/(vs[i+1]-vs[i])
    return a[i]*(1-f.reshape((-1,)+(1,)*(a.ndim-1)))+a[i+1]*f.reshape((-1,)+(1,)*(a.ndim-1))

def area_span(rh,rs,v):
    """Hub-to-shroud fraction f at which the annulus area from the hub is the fraction v of the whole annulus.
    The quasi-orthogonal is the straight line from hub to shroud, so r is linear in f and v*(rh+rs)/2 = rh*f+(rs-rh)*f**2/2.
    The root form below has no division by rs-rh, so equal radii give f = v. Outside 0..1 the map continues along its end tangents."""
    rh=np.asarray(rh,float);rs=np.asarray(rs,float);v=np.asarray(v,float);a=np.clip(v,0,1)
    f=a*(rh+rs)/(rh+np.sqrt(rh*rh+a*(rs-rh)*(rh+rs)))
    return np.where(v<0,v*(rh+rs)/(2*rh),np.where(v>1,1+(v-1)*(rh+rs)/(2*rs),f))

def migrate(data):
    d=copy.deepcopy(data)
    if d.get('schema_version')=='0.1.0':
        old_t=d['thickness']; old_scale=d.pop('span_scale')
        d.update(schema_version=SCHEMA_VERSION,machine='turbine' if 'turbine' in d['name'].lower() else 'pump',
                 configuration='axial' if 'axial' in d['name'].lower() else 'radial',
                 layers=[0,.5,1],stations=[0,.25,.5,.75,1],
                 thickness=[[x*k for x in old_t] for k in old_scale])
    if d.get('schema_version')=='0.2.0': d['schema_version']=SCHEMA_VERSION
    if d.get('schema_version')==SCHEMA_VERSION:
        defaults={'machine':'pump','configuration':'radial','layers':[0,.5,1],'stations':[0,.25,.5,.75,1],
            'angle_curve':'linear','thickness_curve':'linear','meridional_types':{'hub':'bezier','shroud':'bezier'},
            'span_method':'general','thickness_mode':'normal3d','thickness_law':'points',
            'naca_ratio':[.08]*len(d.get('layers',[0,.5,1])),
            'cuts':{'le':[0,0],'te':[1,1]},'edges':{'le':{'type':'square','ratio':[1,1]},'te':{'type':'square','ratio':[1,1]}},
            'splitters':[],'point_distribution':'uniform','design_point':{
              'enabled':False,'example_only':False,'flow_m3s':.02,'speed_rpm':1500.,'head_m':5.,'eta_h':.90,
              'rho_kgm3':1000.,'gravity_ms2':9.80665,'closure':'pump_inlet_swirl','swirl_le_ms':0.,'swirl_te_ms':0.,
              'swirl_law':'free_vortex','open_area_fraction':[1.,1.], 'incidence_target_deg':0.,'deviation_target_deg':0.}}
        from turboblade.manufacturing import defaults as mfg_defaults
        defaults.update(mfg_defaults())
        for k,v in defaults.items(): d.setdefault(k,copy.deepcopy(v))
        if 'side1' not in d or 'side2' not in d:
            d['side1']=[[q-1 for q in row] for row in d['theta']]
            d['side2']=[[q+1 for q in row] for row in d['theta']]
    return d

def normalize(data):
    if not isinstance(data,dict): raise DesignError('Design must be an object')
    d=migrate(data)
    required={'schema_version','name','units','blade_count','mode','extensions','hub','shroud','beta','theta','thickness','stacking','chord_samples','span_samples',
        'machine','configuration','layers','stations','angle_curve','thickness_curve','meridional_types','span_method','thickness_mode','thickness_law','naca_ratio','cuts','edges','splitters','point_distribution','design_point','side1','side2','manufacturing','trim_profiles','surface_method'}
    # The optional keys are never added by migrate, so designs without them keep their exact bytes and hashes.
    if 'runner_solid' in d: raise DesignError(RUNNER_SOLID_REFUSAL)
    keys=set(d)-OPTIONAL_KEYS
    if keys!=required: raise DesignError('Unknown/missing fields: '+str(keys^required))
    if d['schema_version']!=SCHEMA_VERSION or d['units']!='mm': raise DesignError('Use schema 0.3.0 and mm (0.1 imports migrate).')
    if not isinstance(d['name'],str) or not 1<=len(d['name'])<=100: raise DesignError('Name: 1..100 characters')
    for k,allowed in {'machine':['pump','turbine'],'configuration':['axial','mixed','radial'],'mode':['beta','theta','sides'],
        'angle_curve':['linear','spline','pchip','bezier'],'thickness_curve':['linear','spline','pchip','bezier'],
        'span_method':['general','endpoints','area'],'thickness_mode':['normal3d','tangential'],
        'thickness_law':['points','naca4'],'point_distribution':['uniform','cosine']}.items():
        if d[k] not in allowed: raise DesignError(k+' must be one of '+str(allowed))
    for k,lo,hi in [('blade_count',2,48),('chord_samples',17,161),('span_samples',5,31)]:
        if isinstance(d[k],bool) or not isinstance(d[k],int) or not lo<=d[k]<=hi: raise DesignError(f'{k}: integer {lo}..{hi}')
    for k,hi in [('layers',15),('stations',31)]:
        a=_finite(d[k],k)
        if a.ndim!=1 or not 2<=len(a)<=hi or abs(a[0])>1e-12 or abs(a[-1]-1)>1e-12 or np.min(np.diff(a))<.001:
            raise DesignError(k+': ordered from 0 to 1 with spacing >=0.001')
        d[k]=a.tolist()
    L,C=len(d['layers']),len(d['stations'])
    for k in ('hub','shroud'):
        a=_finite(d[k],k)
        if a.ndim!=2 or a.shape[1]!=2 or not 2<=len(a)<=16 or np.min(a[:,1])<2 or np.max(np.abs(a))>10000: raise DesignError(k+': 2..16 [z,r] points, r>=2, |coordinate|<=10000 mm')
        if d['meridional_types'].get(k) not in ('bezier','spline','linear'): raise DesignError('Invalid meridional curve type')
        d[k]=a.tolist()
    for k,shape,lo,hi in [('beta',(L,C),-82,82),('theta',(L,C),-720,720),('side1',(L,C),-720,720),('side2',(L,C),-720,720),
        ('thickness',(L,C),.02,100),('stacking',(L,),-180,180),('naca_ratio',(L,),.01,.3),('extensions',(2,),1,3000)]:
        a=_finite(d[k],k)
        if a.shape!=shape or np.min(a)<lo or np.max(a)>hi: raise DesignError(f'{k}: shape {shape}, range {lo}..{hi}')
        d[k]=a.tolist()
    if 'naca_clip' in d:
        c=d['naca_clip']
        if isinstance(c,bool) or not isinstance(c,(int,float)) or not .5<=c<=1: raise DesignError('naca_clip: number 0.5..1')
        d['naca_clip']=float(c)
    if 'meta' in d:d['meta']=validate_meta(d['meta'])
    if 'output_layers' in d:
        a=d['output_layers']
        if (not isinstance(a,list) or not 3<=len(a)<=31 or any(isinstance(x,bool) or not isinstance(x,(int,float)) or not math.isfinite(x) for x in a)
            or a[0]!=0 or a[-1]!=1 or any(y-x<.001 for x,y in zip(a,a[1:]))):raise DesignError(OUTPUT_LAYERS_RULE)
        d['output_layers']=[float(x) for x in a]
    for edge in ('le','te'):
        a=_finite(d['cuts'][edge],'cuts/'+edge)
        if a.shape!=(2,) or np.any(a<0) or np.any(a>1): raise DesignError('Cut fractions must be in [0,1]')
        e=d['edges'][edge]
        if set(e)!={'type','ratio'} or e['type'] not in ('square','ellipse'): raise DesignError('Edge type: square or ellipse')
        a=_finite(e['ratio'],'ellipse ratio')
        if a.shape!=(2,) or np.any(a<.2) or np.any(a>8): raise DesignError('Ellipse ratios: 0.2..8')
    if np.min(np.asarray(d['cuts']['te'])-d['cuts']['le'])<.1: raise DesignError('LE/TE must retain at least 10% of the design interval')
    if not isinstance(d['splitters'],list) or len(d['splitters'])>6: raise DesignError('At most six splitters')
    for b in d['splitters']:
        if set(b)!={'name','pitch_fraction','le','te','thickness_scale','angle_offset_deg','independent','beta','theta','thickness'}: raise DesignError('Incorrect splitter fields')
        if not isinstance(b['name'],str) or len(b['name'])>100: raise DesignError('Invalid splitter name')
        for k,lo,hi in [('pitch_fraction',.03,.97),('thickness_scale',.1,2),('angle_offset_deg',-90,90)]:
            a=_finite(b[k],k)
            if a.ndim or not lo<=float(a)<=hi: raise DesignError('Invalid splitter '+k)
        for k in ('le','te'):
            a=_finite(b[k],k)
            if a.shape!=(2,) or np.any(a<0) or np.any(a>1): raise DesignError('Invalid splitter cut')
        if np.min(np.asarray(b['te'])-b['le'])<.1: raise DesignError('Splitter interval too short')
        if not isinstance(b['independent'],bool): raise DesignError('independent must be boolean')
        for k,lo,hi in [('beta',-82,82),('theta',-720,720),('thickness',.02,100)]:
            a=_finite(b[k],k)
            if a.shape!=(L,C) or a.min()<lo or a.max()>hi: raise DesignError('Invalid independent splitter '+k)
    if d['mode']=='sides' and d['splitters']: raise DesignError('Splitters in direct-sides mode are not supported in 0.2; keep Ang/Thk mode.')
    # Regions first: the cone screen reads the outlet shroud side of present regions.
    if 'passage_regions' in d:
        from turboblade import passage_regions
        d['passage_regions']=passage_regions.validate(d)
    if 'runner_cone' in d:
        from turboblade import runner_cone
        d['runner_cone']=runner_cone.validate(d)
    # Hub solid, then shroud solid: they read the regions and the cone, and the second checks the overlap.
    for key in ('hub_solid','shroud_solid'):
        if key in d:
            from turboblade import wall_solids
            d[key]=wall_solids.validate(d,key)
    from turboblade.manufacturing import validate_settings
    validate_settings(d)
    # Hydraulic input validity is independent of whether it is enabled.
    from turboblade.hydraulics import validate_point
    d['design_point']=validate_point(d['design_point'])
    if 'gas' in d:
        from turboblade.hydraulics import validate_gas
        d['gas']=validate_gas(d)
    return d

OPTIONAL_KEYS={'runner_cone','passage_regions','hub_solid','shroud_solid','gas','naca_clip','meta','output_layers'}
OUTPUT_LAYERS_RULE='output_layers: 3..31 numbers from 0 to 1 in increasing order, spacing >= 0.001'
# Model properties: text for people. They are not shape, so the geometry id of study/planning.py leaves them out.
META_LIMITS={'description':500,'designer':100,'comment':2000}

def validate_meta(m):
    if not isinstance(m,dict) or not m or not set(m)<=set(META_LIMITS):raise DesignError('meta: an object with 1..3 of the fields description, designer, comment')
    for k in sorted(m):
        if not isinstance(m[k],str) or not 1<=len(m[k])<=META_LIMITS[k]:raise DesignError(f'meta {k}: text of 1..{META_LIMITS[k]} characters')
    return m
RUNNER_SOLID_REFUSAL=('Design key runner_solid is no longer supported: the tool does not estimate the hub and shroud solids. '
                      'Remove runner_solid from the design, then turn on Hub solid (and Shroud solid) in the Meridional step.')

def design_hash(d): return hashlib.sha256(json.dumps(normalize(d),sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()

def _blade_definition(d,index=0):
    b=copy.deepcopy(d)
    if index:
        if not 1<=index<=len(d['splitters']): raise DesignError('Unknown blade index')
        sp=d['splitters'][index-1]; b['cuts']={'le':sp['le'],'te':sp['te']}; b['trim_profiles']['enabled']=False
        if sp['independent']:
            for k in ('beta','theta','thickness'):b[k]=sp[k]
        b['thickness']=(np.asarray(b['thickness'])*sp['thickness_scale']).tolist()
        b['stacking']=(np.asarray(b['stacking'])+sp['angle_offset_deg']+sp['pitch_fraction']*360/d['blade_count']).tolist()
    return b

def _grid(d,u,v):
    h=mer_curve(d['hub'],u,d['meridional_types']['hub']);s=mer_curve(d['shroud'],u,d['meridional_types']['shroud'])
    gap=np.linalg.norm(s-h,axis=-1)
    c=d.get('manufacturing',{}).get('clearance',{'hub_mm':0.,'shroud_mm':0.})
    if d.get('span_method')=='area':
        # v is the area fraction of the bladed annulus between the end gaps, not the distance fraction.
        f0=c['hub_mm']/gap;f1=1-c['shroud_mm']/gap;r0=h[...,1]+(s[...,1]-h[...,1])*f0;r1=h[...,1]+(s[...,1]-h[...,1])*f1
        f=f0+area_span(r0,r1,v)*(f1-f0)
    else:f=c['hub_mm']/gap+v*(1-(c['hub_mm']+c['shroud_mm'])/gap)
    return h*(1-f[...,None])+s*f[...,None]

def sample(data,span_extension=0.,blade_index=0,layer_values=None):
    d=_blade_definition(normalize(data),blade_index)
    n=d['chord_samples']; u=np.linspace(0,1,n)
    if d['point_distribution']=='cosine':u=.5*(1-np.cos(np.pi*u))
    tc=d['manufacturing']['te_cut']
    if tc['enabled']:
        u=np.unique(np.r_[u,1-tc['cutback_fraction']]);n=len(u)
    ext=np.broadcast_to(np.asarray(span_extension,float),(2,))
    if layer_values is not None:v=np.asarray(layer_values,float)
    # Output layers replace the uniform span samples; an extension stretches them over -ext0..1+ext1.
    elif 'output_layers' in d:v=-ext[0]+(1+ext[0]+ext[1])*np.asarray(d['output_layers'],float)
    else:v=np.linspace(-ext[0],1+ext[1],d['span_samples'])
    if len(v)<3: raise DesignError('At least three output layers are needed for normals')
    # Integrate full base definition, then trim. Cutting cannot reset theta.
    base_u=np.linspace(0,1,max(4*n+1,401)); mer=[]; theta=[]; beta=[]; thickness=[]; surf1=[];surf2=[]; actual=[]
    angle_values=span_values(d['beta'],d['layers'],v,d['span_method'])
    theta_values=span_values(d['theta'],d['layers'],v,d['span_method'])
    t_values=span_values(d['thickness'],d['layers'],v)
    stacks=span_values(d['stacking'],d['layers'],v)
    s1=span_values(d['side1'],d['layers'],v);s2=span_values(d['side2'],d['layers'],v)
    for j,x in enumerate(v):
        le=(1-x)*d['cuts']['le'][0]+x*d['cuts']['le'][1];te=(1-x)*d['cuts']['te'][0]+x*d['cuts']['te'][1]
        tr=d['trim_profiles']
        if tr['enabled']:
            le=float(law(tr['le'],tr['spans'],np.clip(x,0,1),tr['curve']));te=float(law(tr['te'],tr['spans'],np.clip(x,0,1),tr['curve']))
        us=le+u*(te-le);actual.append(us)
        mr=_grid(d,us,np.full(n,x)); base=_grid(d,base_u,np.full(len(base_u),x)); r=mr[:,1]
        if min(r.min(),base[:,1].min())<.5:raise DesignError('A streamline approaches the axis')
        b0=law(angle_values[j],d['stations'],base_u,d['angle_curve'])
        if d['mode']=='beta':
            if np.max(np.abs(b0))>=85:raise DesignError('Interpolated beta exceeds 85 degrees')
            rate=np.tan(np.deg2rad(b0))/base[:,1];dm=np.linalg.norm(np.diff(base,axis=0),axis=1)
            th=np.r_[0.,np.cumsum(.5*(rate[:-1]+rate[1:])*dm)]+np.deg2rad(stacks[j])
            th=np.interp(us,base_u,th);b=law(angle_values[j],d['stations'],us,d['angle_curve'])
        else:
            if d['mode']=='theta':th=np.deg2rad(law(theta_values[j],d['stations'],us,d['angle_curve'])+stacks[j])
            else:
                q1=np.deg2rad(law(s1[j],d['stations'],us,d['angle_curve'])+stacks[j]);q2=np.deg2rad(law(s2[j],d['stations'],us,d['angle_curve'])+stacks[j])
                if np.any(q2-q1<1e-5) or np.any(q2-q1>.5):raise DesignError('Side2 must exceed Side1, with separation <=0.5 rad')
                th=(q1+q2)/2
                surf1.append(np.c_[r*np.cos(q1),r*np.sin(q1),mr[:,0]])
                surf2.append(np.c_[r*np.cos(q2),r*np.sin(q2),mr[:,0]])
            m=np.r_[0,np.cumsum(np.linalg.norm(np.diff(mr,axis=0),axis=1))]
            b=np.rad2deg(np.arctan(r*np.gradient(th)/np.maximum(np.gradient(m),1e-12)))
        t=law(t_values[j],d['stations'],us,d['thickness_curve'])
        if d['thickness_law']=='naca4' and d['mode']!='sides':
            ratio=float(span_values(d['naca_ratio'],d['layers'],[x])[0]); chord=np.linalg.norm(base[-1]-base[0]); z=us*d.get('naca_clip',1.)
            t=np.maximum(.02,10*ratio*chord*(.2969*np.sqrt(np.maximum(z,0))-.1260*z-.3516*z*z+.2843*z**3-.1015*z**4))
        mer.append(mr);theta.append(th);beta.append(b);thickness.append(t)
    mer=np.array(mer);th=np.array(theta);t=np.array(thickness);r=mer[:,:,1];z=mer[:,:,0]
    camber=np.stack([r*np.cos(th),r*np.sin(th),z],axis=2)
    du=np.gradient(camber,u,axis=1,edge_order=2);dv=np.gradient(camber,v,axis=0,edge_order=2)
    normals=np.cross(du,dv);nn=np.linalg.norm(normals,axis=2)
    if nn.min()<1e-9:raise DesignError('Degenerate camber surface')
    normals/=nn[:,:,None]
    # Give both pump and turbine sides a consistent increasing-theta normal.
    et=np.stack([-np.sin(th),np.cos(th),np.zeros_like(th)],axis=2)
    sign=np.where(np.sum(normals*et,axis=2)<0,-1.,1.);normals*=sign[:,:,None]
    if d['mode']=='sides':
        plus=np.array(surf2);minus=np.array(surf1);t=np.linalg.norm(plus-minus,axis=2);camber=(plus+minus)/2
    elif d['thickness_mode']=='tangential':
        delta=t/(2*r)
        plus=np.stack([r*np.cos(th+delta),r*np.sin(th+delta),z],axis=2)
        minus=np.stack([r*np.cos(th-delta),r*np.sin(th-delta),z],axis=2)
    else:plus=camber+.5*t[:,:,None]*normals;minus=camber-.5*t[:,:,None]*normals
    if d['surface_method']=='ruled':
        # Straight 3D rulings between the two actual endpoint profiles.
        # The CAD builder also uses degree-one span interpolation.
        w=((v-v[0])/(v[-1]-v[0]))[:,None,None]
        plus=plus[0:1]*(1-w)+plus[-1:] *w
        minus=minus[0:1]*(1-w)+minus[-1:] *w
        camber=(plus+minus)/2;t=np.linalg.norm(plus-minus,axis=2)
        r=np.linalg.norm(camber[:,:,:2],axis=2);z=camber[:,:,2]
        mer=np.stack([z,r],axis=2);th=np.unwrap(np.arctan2(camber[:,:,1],camber[:,:,0]),axis=1)
        mm=np.c_[np.zeros(len(v)),np.cumsum(np.linalg.norm(np.diff(mer,axis=1),axis=2),axis=1)]
        beta=np.rad2deg(np.arctan(r*np.gradient(th,axis=1)/np.maximum(np.gradient(mm,axis=1),1e-12)))
        du=np.gradient(camber,u,axis=1,edge_order=2)
    cut_index=None
    nominal_t=t.copy()
    if tc['enabled']:
        cut_index=int(np.argmin(np.abs(u-(1-tc['cutback_fraction']))))
        land=np.interp(v,[0,1],tc['land_mm'])
        original_width=np.linalg.norm(plus[:,-1]-minus[:,-1],axis=1)
        if np.any(land>original_width+1e-8):raise DesignError('TE land exceeds the uncut end thickness; a cut cannot add material')
        cut=minus if tc['cut_side']=='side1' else plus
        keep=plus if tc['cut_side']=='side1' else minus
        tip=keep[:,-1]+(cut[:,-1]-keep[:,-1])*(land/original_width)[:,None]
        f=(u[cut_index:]-u[cut_index])/(1-u[cut_index])
        cut[:,cut_index:]=cut[:,cut_index:cut_index+1]*(1-f)[None,:,None]+tip[:,None,:]*f[None,:,None]
        # Keep the nominal camber/metal angle for velocity-triangle comparisons.
        t=np.linalg.norm(plus-minus,axis=2)
    dm=np.linalg.norm(np.diff(mer,axis=1),axis=2);m=np.c_[np.zeros(len(v)),np.cumsum(dm,axis=1)]
    mp=np.c_[np.zeros(len(v)),np.cumsum(.5*(1/r[:,:-1]+1/r[:,1:])*dm,axis=1)]
    g={'u':u,'v':v,'actual_u':np.array(actual),'meridional':mer,'camber':camber,'plus':plus,'minus':minus,
       'thickness':t,'nominal_thickness':nominal_t,'beta':np.array(beta),'theta':th,'m':m,'mprime':mp,'normal':normals}
    if cut_index is not None:g['te_cut_index']=np.asarray(cut_index)
    # Rounded end contours add material outside LE/TE cap planes, not a fillet.
    for k,col,out in [('le',0,-1),('te',n-1,1)]:
        if d['edges'][k]['type']=='ellipse' and not (k=='te' and tc['enabled']):
            a=np.linspace(0,np.pi,13);center=(plus[:,col]+minus[:,col])/2;off=(plus[:,col]-minus[:,col])/2
            tang=du[:,col];axis=off/np.linalg.norm(off,axis=1)[:,None]
            tang=tang-axis*np.sum(tang*axis,axis=1)[:,None];tang/=np.linalg.norm(tang,axis=1)[:,None]
            ratio=np.interp(v,[0,1],d['edges'][k]['ratio'])
            g[k+'_cap']=center[:,None,:]+off[:,None,:]*np.cos(a)[None,:,None]+out*tang[:,None,:]*(np.linalg.norm(off,axis=1)*ratio)[:,None,None]*np.sin(a)[None,:,None]
    return g

def validate(data):
    d=normalize(data);u=np.linspace(0,1,201)
    h=mer_curve(d['hub'],u,d['meridional_types']['hub']);s=mer_curve(d['shroud'],u,d['meridional_types']['shroud'])
    dh=mer_curve(d['hub'],u,d['meridional_types']['hub'],True);ds=mer_curve(d['shroud'],u,d['meridional_types']['shroud'],True)
    gap=np.linalg.norm(s-h,axis=1)
    if gap.min()<.5:raise DesignError('Hub/shroud gap below 0.5 mm')
    c=d['manufacturing']['clearance']
    if c['hub_mm']+c['shroud_mm']>=gap.min()-.5:raise DesignError('End gaps leave less than 0.5 mm blade span')
    jac=[]
    for v in np.linspace(0,1,17):
        a=(1-v)*dh+v*ds;b=s-h;jac.extend(a[:,0]*b[:,1]-a[:,1]*b[:,0])
    jac=np.asarray(jac)
    if not (np.all(jac>1e-5) or np.all(jac<-1e-5)):raise DesignError('Meridional map folds or degenerates')
    allg=[sample(d,blade_index=i) for i in range(len(d['splitters'])+1)]
    pitch=float('inf');max_t=0
    for g in allg:
        if np.max(np.abs(g['beta']))>=85:raise DesignError('Derived beta exceeds 85 degrees')
        if g['thickness'].min()<.01:raise DesignError('Interpolated thickness is nonpositive/too small')
        r=g['meridional'][:,:,1]
        pg=2*np.pi*r/d['blade_count']*np.cos(np.deg2rad(g['beta']))-g['thickness']
        pitch=min(pitch,float(pg.min()));max_t=max(max_t,float(g['thickness'].max()))
        if np.max(np.abs(np.rad2deg(g['theta'][:,-1]-g['theta'][:,0])))>720:raise DesignError('Wrap exceeds 720 degrees')
    if pitch<=0:raise DesignError('Local pitch/thickness screen fails')
    warnings=['Parameter screen is not a global self-intersection or inter-blade collision proof.',
       'No CFD, efficiency, cavitation, stress or manufacturability verification.',
       'CAD interpolates samples: run chord/span convergence tests.',
       'Tangential and 3D-normal thickness conventions differ from some legacy 2D-normal tools.']
    if d['splitters']:warnings.append('Local pitch screen does not certify main-to-splitter clearance. Verify full CAD interference.')
    if any(e['type']=='ellipse' for e in d['edges'].values()):warnings.append('Ellipse caps use sampled curves; cap-to-side tangency and radius need independent checks.')
    if d['manufacturing']['te_cut']['enabled']:warnings.append('TE bevel is a straight sectional cut with finite land; no vortex/noise suppression is certified. Nominal camber angles are retained.')
    if any(d['manufacturing']['fillets'].values()):warnings.append('Fillets require an assembly/fluid CAD build. Offline preview does not contain kernel fillets.')
    if d['surface_method']=='ruled':warnings.append('Straight 3D rulings do not certify a collision-free flank-milling tool path.')
    return {'status':'PASS_SCREEN','design_id':design_hash(d),'units':'mm','channel_min_gap_mm':float(gap.min()),'screen_min_pitch_gap_mm':pitch,
        'max_thickness_mm':max_t,'wrap_deg':np.rad2deg(allg[0]['theta'][:,-1]-allg[0]['theta'][:,0]).tolist(),
        'mesh_samples':[len(d.get('output_layers',()))or d['span_samples'],d['chord_samples']],'blade_sets':d['blade_count'],'splitters_per_set':len(d['splitters']),
        'beta_convention':'signed angle from local meridional tangent toward +theta','warnings':warnings,'cfd_run':False}

def apply_patch(data,changes):
    d=normalize(data)
    if not isinstance(changes,list) or not 1<=len(changes)<=100:raise DesignError('1..100 replacements required')
    for op in changes:
        if set(op)!={'path','value'} or not isinstance(op['path'],str) or not op['path'].startswith('/'):raise DesignError('Use path/value replacements')
        parts=op['path'][1:].split('/')
        if parts[0] in ('schema_version','units'):raise DesignError('Immutable field')
        # Optional keys are the only keys a patch may add (object) or remove (null) as a whole.
        if len(parts)==1 and parts[0] in OPTIONAL_KEYS:
            if op['value'] is None:d.pop(parts[0],None)
            else:d[parts[0]]=copy.deepcopy(op['value'])
            continue
        target=d
        try:
            for p in parts[:-1]:target=target[int(p)] if isinstance(target,list) else target[p]
            p=parts[-1]
            if isinstance(target,list):
                if not p.isdigit() or int(p)>=len(target):raise KeyError()
                target[int(p)]=copy.deepcopy(op['value'])
            elif isinstance(target,dict) and p in target:target[p]=copy.deepcopy(op['value'])
            else:raise KeyError()
        except (KeyError,IndexError,ValueError,TypeError) as exc:raise DesignError('Invalid patch path '+op['path']) from exc
    validate(d);return normalize(d)

# Whole-design transforms. Twin: transform in web/geometry.js (same rules, same messages).
TRANSFORMS=('scale','shift_z','flip_z','reverse_span','reverse_rotation','zero_mean_theta','stack_centroid')
ROTATION_POINT_KEYS=('speed_rpm','swirl_le_ms','swirl_te_ms','incidence_target_deg','deviation_target_deg')

def _zr_lists(d):
    """Every stored list of [z,r] points: walls, cone, region sides, solid segments."""
    out=[d['hub'],d['shroud']]
    if 'runner_cone' in d:out.append(d['runner_cone']['controls'])
    for end in ('inlet','outlet'):
        if 'passage_regions' in d:out+=[d['passage_regions'][end][w]['controls'] for w in ('hub','shroud')]
    for k in ('hub_solid','shroud_solid'):
        if k in d:out+=d[k]['segments']
    return out

def _neg(x):return [_neg(a) for a in x] if isinstance(x,list) else 0.0-x   # 0.0-x gives +0.0 for 0, never -0.0

def _centroid_theta(g,j):
    """Theta (deg) of the section centroid on layer row j: camber theta weighted by thickness along the meridional length."""
    t=g['thickness'][j];m=g['m'][j];th=g['theta'][j];w=.5*(t[1:]+t[:-1])*np.diff(m)
    return float(np.rad2deg(np.sum(w*.5*(th[1:]+th[:-1]))/np.sum(w)))

def transform(data,op,value=None):
    """Return the normalized design after one transform. The caller validates it (normalize checks only ranges and shapes).
    scale: every length times value (angles, fractions and the design point stay). shift_z: add value mm to every Z.
    flip_z: mirror in the plane Z = 0. reverse_span: hub layer data to the shroud and back (walls stay).
    reverse_rotation: mirror in theta, with the rotation sign and swirl of the design point. zero_mean_theta: rotate
    the whole blade so the mean camber theta is 0. stack_centroid: rotate each data layer so the section centroids
    have the hub section theta. Twice flip_z, reverse_span or reverse_rotation gives the start design, if each span
    fraction x below 0.5 is exactly 1-(1-x) in floating point (true for 0.25, 0.5 and the like)."""
    d=normalize(data)
    if op not in TRANSFORMS:raise DesignError('Transform must be one of: '+', '.join(TRANSFORMS))
    takes=op in ('scale','shift_z')
    if value is not None and not takes:raise DesignError('Transform '+op+' takes no value')
    num=not isinstance(value,bool) and isinstance(value,(int,float)) and math.isfinite(value)
    if op=='scale' and not (num and .01<=value<=100):raise DesignError('Scale factor: a number from 0.01 to 100')
    if op=='shift_z' and not (num and abs(value)<=10000):raise DesignError('Shift Z: a number from -10000 to 10000 mm')
    m=d['manufacturing']
    if op=='scale':
        f=float(value);mul=lambda x:[mul(a) for a in x] if isinstance(x,list) else x*f
        for pts in _zr_lists(d):pts[:]=mul(pts)
        for k in ('extensions','thickness'):d[k]=mul(d[k])
        for sp in d['splitters']:sp['thickness']=mul(sp['thickness'])
        m['te_cut']['land_mm']=mul(m['te_cut']['land_mm'])
        for k in ('fillets','endwalls','clearance'):m[k]={a:b*f for a,b in m[k].items()}
        if 'runner_cone' in d:d['runner_cone']['tangent_mm']*=f
        if 'passage_regions' in d:
            for end in d['passage_regions'].values():
                for side in end.values():side['tangent_mm']*=f
    elif op in ('shift_z','flip_z'):
        z=(lambda x:x+float(value)) if op=='shift_z' else (lambda x:0.0-x)
        for pts in _zr_lists(d):
            for p in pts:p[0]=z(p[0])
    elif op=='reverse_span':
        flip=lambda a:[1.0-x for x in a[::-1]]
        d['layers']=flip(d['layers'])
        if 'output_layers' in d:d['output_layers']=flip(d['output_layers'])
        for k in ('beta','theta','side1','side2','thickness','stacking','naca_ratio'):d[k]=d[k][::-1]
        for sp in d['splitters']:
            for k in ('beta','theta','thickness','le','te'):sp[k]=sp[k][::-1]
        for e in ('le','te'):d['cuts'][e]=d['cuts'][e][::-1];d['edges'][e]['ratio']=d['edges'][e]['ratio'][::-1]
        tr=d['trim_profiles'];tr['spans']=flip(tr['spans']);tr['le']=tr['le'][::-1];tr['te']=tr['te'][::-1]
        m['te_cut']['land_mm']=m['te_cut']['land_mm'][::-1]
    elif op=='reverse_rotation':
        for k in ('beta','theta','stacking'):d[k]=_neg(d[k])
        d['side1'],d['side2']=_neg(d['side2']),_neg(d['side1'])
        for sp in d['splitters']:
            sp['beta'],sp['theta']=_neg(sp['beta']),_neg(sp['theta'])
            sp['angle_offset_deg']=0.0-sp['angle_offset_deg'];sp['pitch_fraction']=1.0-sp['pitch_fraction']
        other={'side1':'side2','side2':'side1'}
        m['pressure_side']=other[m['pressure_side']];m['te_cut']['cut_side']=other[m['te_cut']['cut_side']]
        for k in ROTATION_POINT_KEYS:d['design_point'][k]=0.0-d['design_point'][k]
    elif op=='zero_mean_theta':
        mean=float(np.rad2deg(np.mean(sample(d)['theta'])))
        d['stacking']=[x-mean for x in d['stacking']]
    else:
        L=len(d['layers']);vs=d['layers'] if L>2 else [0.,.5,1.];g=sample(d,layer_values=vs)
        c=[_centroid_theta(g,j) for j in (range(L) if L>2 else (0,2))]
        d['stacking']=[s-(cj-c[0]) for s,cj in zip(d['stacking'],c)]
    return normalize(d)

def preset(name='radial_pump'):
    if name not in PRESETS:raise DesignError('Unknown seed '+str(name))
    return copy.deepcopy(PRESETS[name])

PRESETS=json.loads((Path(__file__).parent/'presets.json').read_text())
# CAD imports are lazy: lightweight validation/preview do not import the kernel.
def _surface(points):
    import cadquery as cq
    from OCP.TColgp import TColgp_Array2OfPnt
    from OCP.gp import gp_Pnt
    from OCP.GeomAPI import GeomAPI_PointsToBSplineSurface
    from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace
    a=TColgp_Array2OfPnt(1,points.shape[0],1,points.shape[1])
    for i,row in enumerate(points):
        for j,p in enumerate(row): a.SetValue(i+1,j+1,gp_Pnt(*map(float,p)))
    builder=GeomAPI_PointsToBSplineSurface()
    from OCP.Approx import Approx_ParametrizationType
    builder.Interpolate(a,Approx_ParametrizationType.Approx_IsoParametric)
    surf=builder.Surface()
    return surf,cq.Face(BRepBuilderAPI_MakeFace(surf,1e-7).Face())

def make_blade(data,span_extension=0.,blade_index=0):
    import cadquery as cq
    from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge,BRepBuilderAPI_Sewing
    from OCP.BRepFill import BRepFill
    from OCP.BRepLib import BRepLib
    d=normalize(data);validate(d);g=sample(d,span_extension,blade_index)
    plus=g['plus'];minus=g['minus'];cutidx=int(g['te_cut_index']) if 'te_cut_index' in g else None
    if 'le_cap' in g:
        plus=np.concatenate([g['le_cap'][:,6:0:-1],plus],axis=1)
        minus=np.concatenate([g['le_cap'][:,6:12],minus],axis=1)
        if cutidx is not None:cutidx+=6
    if 'te_cap' in g:
        plus=np.concatenate([plus,g['te_cap'][:,1:7]],axis=1)
        minus=np.concatenate([minus,g['te_cap'][:,11:5:-1]],axis=1)
    breaks=[0]+([cutidx] if cutidx is not None else [])+[plus.shape[1]-1]
    # Preserve analytic extrusion when present. Avoid degenerate high-degree
    # tensor splines that make an otherwise simple root fillet unnecessarily hard.
    delta=plus[:,0]-plus[0,0]
    straight=max(np.max(np.abs((plus-plus[0:1])-delta[:,None])),
                 np.max(np.abs((minus-minus[0:1])-delta[:,None])))<1e-7
    def segment_edge(points,is_line=False):
        vv=[cq.Vector(*map(float,p)) for p in points]
        if is_line or len(vv)==2:return cq.Edge.makeLine(vv[0],vv[-1])
        return cq.Edge.makeSpline(vv)
    if straight:
        edges=[]
        for key,arr in [('side2',plus),('side1',minus)]:
            ee=[]
            bb=breaks if cutidx is not None and d['manufacturing']['te_cut']['cut_side']==key else [0,plus.shape[1]-1]
            for a,b in zip(bb[:-1],bb[1:]):
                line=cutidx is not None and a==cutidx and d['manufacturing']['te_cut']['cut_side']==key
                ee.append(segment_edge(arr[0,a:b+1],line))
            if key=='side2':
                edges+=ee
                if 'te_cap' not in g:edges.append(cq.Edge.makeLine(cq.Vector(*plus[0,-1]),cq.Vector(*minus[0,-1])))
            else:
                edges += [cq.Edge(e.wrapped.Reversed()) for e in ee[::-1]]
                if 'le_cap' not in g:edges.append(cq.Edge.makeLine(cq.Vector(*minus[0,0]),cq.Vector(*plus[0,0])))
        wire=cq.Wire.assembleEdges(edges)
        solid=cq.Solid.extrudeLinear(wire,[],cq.Vector(*delta[-1])).fix()
    else:
        faces=[]
        for seg,(a,b) in enumerate(zip(breaks[:-1],breaks[1:])):
            surfaces=[]
            for key,arr in [('side2',plus),('side1',minus)]:
                pts=arr[:,a:b+1]
                if d['surface_method']=='ruled':pts=pts[[0,-1]]
                if cutidx is not None and a==cutidx and d['manufacturing']['te_cut']['cut_side']==key:pts=pts[:,[0,-1]]
                surf,face=_surface(pts);surfaces.append(surf);faces.append(face)
            for dim in (0,1):
                for end in (0,1):
                    if dim==1 and ((end==0 and seg>0) or (end==1 and seg<len(breaks)-2)):continue
                    if dim==1 and ('le_cap' if end==0 else 'te_cap') in g:continue
                    ee=[]
                    for surf in surfaces:
                        u0,u1,v0,v1=surf.Bounds()
                        if dim==0:curve=surf.UIso(u0 if end==0 else u1);lo,hi=v0,v1
                        else:curve=surf.VIso(v0 if end==0 else v1);lo,hi=u0,u1
                        ee.append(BRepBuilderAPI_MakeEdge(curve,lo,hi).Edge())
                    faces.append(cq.Face(BRepFill.Face_s(*ee)))
        sew=BRepBuilderAPI_Sewing(1e-6)
        for f in faces:sew.Add(f.wrapped)
        sew.Perform();shape=cq.Shape.cast(sew.SewedShape());shells=shape.Shells()
        if len(shells)!=1:raise DesignError('CAD sewing did not yield one shell')
        solid=cq.Solid.makeSolid(shells[0]);BRepLib.OrientClosedSolid_s(solid.wrapped);solid=solid.fix()
    if not solid.isValid() or len(solid.Solids())!=1 or solid.Volume()<=1e-8:raise DesignError('CAD closed-solid gate failed')
    return solid

# Export choice ids (manufacturing.EXPORT_CHOICES): one periodic passage or the full 360 degrees; fluid, solid or both.
EXPORT_CHOICE_IDS=('periodic_fluid','periodic_solid','periodic_both','full_fluid','full_solid','full_both')
CAD_KINDS=('blade','set','row','envelope','assembly','fluid','fluid_sector')+EXPORT_CHOICE_IDS

CONE_SECTOR_REFUSAL=('Runner cone CAD is not available for fluid_sector: with an enabled runner cone the fluid domain '
                     'is exported for the full 360 degrees only (kind fluid). This is a tool rule, not a physical law.')

def cone_edges(d):
    """Exact meridional cone edges in the XZ plane (x = r): the Bezier from P0 (hub outlet) to the cone end,
    plus the disc line to the axis for a flat tip. Returns (edges, axis point at the cone end)."""
    import cadquery as cq
    from turboblade import runner_cone
    cp=runner_cone.control_points(d);V=lambda p:cq.Vector(float(p[1]),0,float(p[0]))
    edges=[cq.Edge.makeBezier([V(p) for p in cp])];z_end=float(cp[-1,0])
    if d['runner_cone']['tip']=='flat':edges.append(cq.Edge.makeLine(V(cp[-1]),V((z_end,0.))))
    return edges,V((z_end,0.))

def make_cone_body(d):
    """Solid cone: revolve of the cone curve, the axis and the radial line at P0 (stock side of the cone)."""
    import cadquery as cq
    from turboblade import runner_cone
    p0=runner_cone.control_points(d)[0];edges,tip=cone_edges(d)
    base=cq.Vector(0,0,float(p0[0]))
    edges+=[cq.Edge.makeLine(tip,base),cq.Edge.makeLine(base,cq.Vector(float(p0[1]),0,float(p0[0])))]
    body=cq.Solid.revolve(cq.Wire.assembleEdges(edges),[],360,(0,0,0),(0,0,1)).fix()
    if not body.isValid() or len(body.Solids())!=1 or body.Volume()<=0:raise DesignError('Invalid revolved runner cone body')
    return body

def make_envelope(data):
    import cadquery as cq
    d=normalize(data);validate(d)
    from turboblade import passage_regions
    def points(k):return [cq.Vector(float(r),0,float(z)) for z,r in mer_curve(d[k],np.linspace(0,1,81),d['meridional_types'][k])]
    h=points('hub');s=points('shroud')
    ends=passage_regions.envelope_inputs(d)
    V=lambda p:cq.Vector(float(p[1]),0,float(p[0]))
    def side(e,k):
        """Edge from the wall end to the side end: the straight extension, or the exact region Bezier; and the side end."""
        g=ends[e][k];pts=g['points']
        if g['kind']=='line':return None,V(pts[1])
        return cq.Edge.makeBezier([V(p) for p in pts]),V(pts[-1])
    cone=ends['outlet']['hub']['kind']=='runner_cone'
    (ein_h,hin),(ein_s,sin),(eout_s,sout)=side('inlet','hub'),side('inlet','shroud'),side('outlet','shroud')
    eout_h,hout=(None,None) if cone else side('outlet','hub')
    if min(p.x for p in (hin,sin,hout,sout) if p is not None)<=1:raise DesignError('Flow extensions approach the rotation axis')
    def curve(k,ps):
        if d['meridional_types'][k]=='bezier':
            cs=[cq.Vector(r,0,z) for z,r in d[k]]
            if k=='shroud':cs=cs[::-1]
            return [cq.Edge.makeBezier(cs)]
        if d['meridional_types'][k]=='linear':
            cs=[cq.Vector(r,0,z) for z,r in d[k]]
            if k=='shroud':cs=cs[::-1]
            return [cq.Edge.makeLine(a,b) for a,b in zip(cs[:-1],cs[1:])]
        return [cq.Edge.makeSpline(ps)]
    rev=lambda e:cq.Edge(e.wrapped.Reversed())
    # Profile order: inlet hub side, hub, outlet hub side, outlet line, outlet shroud side, shroud, inlet shroud side, inlet line.
    edges=[cq.Edge.makeLine(hin,h[0]) if ein_h is None else rev(ein_h),*curve('hub',h)]
    if cone:
        # The cone replaces the hub outlet side; the fluid reaches the axis past the cone end up to the outlet plane z(sout).
        ce,tip=cone_edges(d);axis_out=cq.Vector(0,0,sout.z)
        edges+=[*ce,cq.Edge.makeLine(tip,axis_out),cq.Edge.makeLine(axis_out,sout)]
    else:edges+=[cq.Edge.makeLine(h[-1],hout) if eout_h is None else eout_h,cq.Edge.makeLine(hout,sout)]
    edges+=[cq.Edge.makeLine(sout,s[-1]) if eout_s is None else rev(eout_s),*curve('shroud',s[::-1]),
            cq.Edge.makeLine(s[0],sin) if ein_s is None else ein_s,cq.Edge.makeLine(sin,hin)]
    wire=cq.Wire.assembleEdges(edges);solid=cq.Solid.revolve(wire,[],360,(0,0,0),(0,0,1)).fix()
    if not solid.isValid() or solid.Volume()<=0:raise DesignError('Invalid revolved flow envelope')
    return solid

def envelope_features(d):
    """Report entries for the optional meridional shape keys of the envelope-based kinds."""
    from turboblade import runner_cone
    out={}
    if runner_cone.geometric(d):
        cp=runner_cone.control_points(d)
        out['runner_cone']={'included':True,'tip':d['runner_cone']['tip'],'axial_length_mm':float(abs(cp[-1,0]-cp[0,0]))}
    elif 'runner_cone' in d:out['runner_cone']={'included':False,'reason':'disabled'}
    if 'passage_regions' in d:
        out['passage_regions']={'included':True,'side_edges':'exact Bezier',
                                'outlet_hub_side':'replaced by the runner cone' if runner_cone.geometric(d) else 'included'}
    return out

def make_cad(data,kind='blade'):
    d=normalize(data)
    # A periodic sector cannot hold the cone: owner rule, the fluid domain with a cone is full 360 degrees only.
    if kind in ('fluid_sector','periodic_fluid','periodic_solid','periodic_both') and d.get('runner_cone',{}).get('enabled'):raise DesignError(CONE_SECTOR_REFUSAL)
    import cadquery as cq
    if kind in EXPORT_CHOICE_IDS:
        bodies,report=export_bodies(d,kind)
        shape=cq.Compound.makeCompound([b['shape'] for b in bodies]);shape.tb_features=report;shape.tb_bodies=bodies
        return shape
    if kind in ('assembly','fluid','fluid_sector'):
        from turboblade.manufacturing import make_assembly_and_fluid
        return make_assembly_and_fluid(d,kind)
    if kind=='envelope':
        shape=make_envelope(d);shape.tb_features=envelope_features(d)
        return shape
    if any(d['manufacturing']['fillets'].values()):raise DesignError('A standalone blade has no endwall junction. Select assembly or fluid to include requested fillets.')
    if kind=='blade':return make_blade(d)
    if kind=='set':return cq.Compound.makeCompound([make_blade(d,blade_index=i) for i in range(1+len(d['splitters']))])
    if kind=='row':
        blades=[make_blade(d,blade_index=i) for i in range(1+len(d['splitters']))]
        return cq.Compound.makeCompound([b.rotate((0,0,0),(0,0,1),i*360/d['blade_count']) for i in range(d['blade_count']) for b in blades])
    raise DesignError('kind must be blade, set, row, envelope, assembly, fluid, fluid_sector or an export choice ('+', '.join(EXPORT_CHOICE_IDS)+')')

def cad_metrics(shape) -> dict:
    from OCP.BRepGProp import BRepGProp
    from OCP.GProp import GProp_GProps
    from OCP.BRep import BRep_Tool
    properties=GProp_GProps()
    quadrature_error=BRepGProp.VolumeProperties_s(shape.wrapped,properties,1e-8,True,False)
    bb=shape.BoundingBox()
    return {'brep_valid':bool(shape.isValid()),'solid_count':len(shape.Solids()),
            'face_count':len(shape.Faces()),'volume_mm3':float(properties.Mass()),
            'all_shells_closed':all(BRep_Tool.IsClosed_s(sh.wrapped) for sh in shape.Shells()),
            'volume_quadrature_error_estimate':float(quadrature_error),
            'bbox_mm':{'x':bb.xlen,'y':bb.ylen,'z':bb.zlen}}

def export_step(data:dict,path:Path,kind:str='blade') -> dict:
    import cadquery as cq
    if kind in EXPORT_CHOICE_IDS:return export_choice_step(data,path,kind)
    shape=make_cad(data,kind)
    metrics=cad_metrics(shape)
    metrics['features']=getattr(shape,'tb_features',{})
    d=normalize(data)
    expected_solids=d['blade_count']*(1+len(d['splitters'])) if kind=='row' else (1+len(d['splitters']) if kind=='set' else 1)
    if kind=='assembly':
        gaps=sum(d['manufacturing']['clearance'][k]>0 for k in ('hub_mm','shroud_mm'))
        expected_solids=1 if gaps==0 else 2 if gaps==1 else 2+d['blade_count']*(1+len(d['splitters']))
    if not (metrics['brep_valid'] and metrics['all_shells_closed'] and
            metrics['volume_mm3']>0 and metrics['solid_count']==expected_solids):
        raise DesignError('Source CAD failed the closed-solid export gate')
    path=Path(path); path.parent.mkdir(parents=True,exist_ok=True)
    cq.exporters.export(shape,str(path),exportType='STEP')
    reloaded=cq.importers.importStep(str(path)).val()
    metrics['roundtrip']=cad_metrics(reloaded)
    rt=metrics['roundtrip']
    if not (rt['brep_valid'] and rt['all_shells_closed'] and
            rt['volume_mm3']>0 and rt['solid_count']==expected_solids):
        path.unlink(missing_ok=True)
        raise DesignError('STEP round-trip validation failed')
    rel=abs(metrics['volume_mm3']-metrics['roundtrip']['volume_mm3'])/max(metrics['volume_mm3'],1e-12)
    metrics['relative_volume_error']=rel
    if rel>1e-5:
        path.unlink(missing_ok=True)
        raise DesignError('STEP round-trip volume changed more than 1e-5 relative')
    metrics['sha256']=hashlib.sha256(path.read_bytes()).hexdigest()
    return metrics


def export_bodies(data,choice):
    """Named bodies of an export choice, as the STEP file and the preview hold them. For fluid and solid together
    a general fuse splits both at their contact, so the two bodies share their interface faces (same B-rep faces)."""
    import cadquery as cq
    from turboblade.manufacturing import make_export_bodies
    bodies,report=make_export_bodies(data,choice)
    if len(bodies)>1:
        from OCP.BOPAlgo import BOPAlgo_Builder
        from OCP.TopTools import TopTools_ListOfShape
        builder=BOPAlgo_Builder()
        for b in bodies:builder.AddArgument(b['shape'].wrapped)
        builder.SetRunParallel(False);builder.Perform()
        if builder.HasErrors():raise DesignError('General fuse of the fluid and solid bodies failed')
        for b in bodies:
            parts=[]
            for s in b['shape'].Solids():
                images=builder.Modified(s.wrapped)
                parts+=[cq.Shape.cast(x) for x in images] if images.Size() else [s]
            b['shape']=parts[0] if len(parts)==1 else cq.Compound.makeCompound(parts)
        faces=[{hash(f) for f in b['shape'].Faces()} for b in bodies]
        report['interface_faces_shared']=len(faces[0]&faces[1])
    for b in bodies:b['expected_solids']=len(b['shape'].Solids())
    return bodies,report

INTERFACE_AREA_REL,INTERFACE_CENTRE_MM=1e-7,1e-5

def export_choice_step(data:dict,path:Path,choice:str) -> dict:
    """Write the bodies of an export choice as named parts of one STEP file, re-import each part and gate it."""
    import cadquery as cq
    d=normalize(data)
    bodies,report=export_bodies(d,choice)
    expected={'fluid':1,'solid':1}   # the runner is one solid in both scopes (runner_solid refuses hub end gaps)
    assy=cq.Assembly(name='turboblade_'+choice)
    out=[]
    for b in bodies:
        m=cad_metrics(b['shape'])
        if not (m['brep_valid'] and m['all_shells_closed'] and m['volume_mm3']>0 and m['solid_count']==expected[b['role']]):
            raise DesignError('Source CAD failed the closed-solid export gate for the '+b['name']+' body')
        assy.add(b['shape'],name=b['name'])
        out.append({'name':b['name'],'role':b['role'],**m})
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    assy.export(str(path),exportType='STEP')
    try:
        back=cq.Assembly.importStep(str(path))
        reloaded={node.name:node.toCompound() for _,node in back.traverse() if not node.children}
        for b in out:
            if b['name'] not in reloaded:raise DesignError('STEP round-trip lost the '+b['name']+' body')
            rt=cad_metrics(reloaded[b['name']]);b['roundtrip']=rt
            if not (rt['brep_valid'] and rt['all_shells_closed'] and rt['volume_mm3']>0 and rt['solid_count']==expected[b['role']]):
                raise DesignError('STEP round-trip validation failed for the '+b['name']+' body')
            b['relative_volume_error']=abs(b['volume_mm3']-rt['volume_mm3'])/max(b['volume_mm3'],1e-12)
            if b['relative_volume_error']>1e-5:raise DesignError('STEP round-trip volume of the '+b['name']+' body changed more than 1e-5 relative')
        if 'interface_faces_shared' in report:
            # STEP writes each part with its own copy of a shared face: check the copies still coincide. The two re-read
            # copies are integrated separately, so compare with tolerances, not rounded keys: area within
            # max(1e-6 mm2, 1e-7 relative), centre within 1e-5 mm (every pair a rounded key matched still matches).
            # Measured on the splitter sectors (edges with the 1e-5 mm fuzzy tolerance): up to 2.1e-8 relative area
            # (7e-5 mm2 on a 3400 mm2 face) and 7e-7 mm centre, which a key rounded to 1e-6 mm2 splits.
            # Area and centre by adaptive integration (relative error 1e-9): the fixed-order default of Face.Area() is
            # not accurate enough on trimmed faces with short boundary edges. Measured on a cone face of
            # radial_pump with spline walls and no shroud band: the two re-read copies gave 1171.179 and 1171.478 mm2
            # by default (true 1173.836), but 1173.835643976 and 1173.835643978 mm2 with eps 1e-9.
            from OCP.BRepGProp import BRepGProp
            from OCP.GProp import GProp_GProps
            def props(f):
                g=GProp_GProps();BRepGProp.SurfaceProperties_s(f.wrapped,g,1e-9)
                c=g.CentreOfMass();return g.Mass(),np.array([c.X(),c.Y(),c.Z()])
            solid_props=[props(f) for f in reloaded['solid'].Faces()]
            same=lambda a,b:(abs(a[0]-b[0])<=max(1e-6,INTERFACE_AREA_REL*max(a[0],b[0]))
                             and np.abs(a[1]-b[1]).max()<=INTERFACE_CENTRE_MM)
            report['interface_faces_coincident_after_reimport']=sum(any(same(props(f),s) for s in solid_props) for f in reloaded['fluid'].Faces())
            if report['interface_faces_coincident_after_reimport']<report['interface_faces_shared']:
                raise DesignError('STEP round-trip: fluid and solid interface faces no longer coincide')
    except Exception:
        path.unlink(missing_ok=True);raise
    whole=cq.Compound.makeCompound([b['shape'] for b in bodies])
    metrics=cad_metrics(whole)
    metrics.update(features=report,choice=choice,bodies=out,step_body_names=[b['name'] for b in out],
                   roundtrip=cad_metrics(cq.Compound.makeCompound(list(reloaded.values()))),
                   relative_volume_error=max(b['relative_volume_error'] for b in out),
                   sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    return metrics

if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser();p.add_argument('--preset',default='radial_pump',choices=list(PRESETS));p.add_argument('--design',type=Path)
    p.add_argument('--kind',default='blade',choices=list(CAD_KINDS));p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();d=json.loads(a.design.read_text()) if a.design else preset(a.preset)
    print(json.dumps(export_step(d,a.out,a.kind),indent=2))
