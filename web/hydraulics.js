(function(root){'use strict';
const B=root.BladeGeometry,{V,R,lin,lerp,interp}=B;
const R_=Math.PI/180,g4=x=>String(Number(x.toPrecision(4)));// 4 significant digits, no trailing zeros: same text as Python '{:.4g}'
const trap=(a,x)=>a.slice(1).reduce((s,v,i)=>s+.5*(a[i]+v)*(x[i+1]-x[i]),0);
// Design point check, mirror of hydraulics.validate_point: same fields, bounds, order and messages, so the page refuses what the server refuses.
const POINT_KEYS=['enabled','example_only','flow_m3s','speed_rpm','head_m','eta_h','rho_kgm3','gravity_ms2','closure','swirl_le_ms','swirl_te_ms','swirl_law','open_area_fraction','incidence_target_deg','deviation_target_deg'];
const POINT_BOUNDS=[['flow_m3s',1e-10,1e6],['speed_rpm',-1e6,1e6],['head_m',1e-8,1e6],['eta_h',.01,1],['rho_kgm3',.01,30000],['gravity_ms2',.001,100],
 ['swirl_le_ms',-1e5,1e5],['swirl_te_ms',-1e5,1e5],['incidence_target_deg',-30,30],['deviation_target_deg',-30,30]];
function validate(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==POINT_KEYS.length||POINT_KEYS.some(k=>!(k in p)))throw Error('Incorrect design_point fields');
 for(let k of ['enabled','example_only'])if(typeof p[k]!=='boolean')throw Error(k+' must be boolean');
 for(let [k,lo,hi] of POINT_BOUNDS)if(typeof p[k]!=='number'||!Number.isFinite(p[k])||!(lo<=p[k]&&p[k]<=hi))throw Error('Invalid design point '+k);
 if(Math.abs(p.speed_rpm)<.01)throw Error('Speed must be nonzero; sign defines rotation');
 if(!['pump_inlet_swirl','turbine_exit_swirl','manual_swirl','blade_angles'].includes(p.closure))throw Error('Unknown hydraulic closure');
 if(!['free_vortex','constant','forced_vortex'].includes(p.swirl_law))throw Error('Unknown swirl law');
 let a=p.open_area_fraction;if(!Array.isArray(a)||a.length!==2||a.some(x=>typeof x!=='number'||!Number.isFinite(x)||x<.1||x>1))throw Error('Open-area fractions must be in [0.1,1]');
}
// A physical refusal of a valid design (choking, swirl above the total enthalpy, flow angle near 90 degrees, zero passage area); calculate returns it as data.
class Refusal extends Error{}
function station(d,key,vs){
 if(d.trim_profiles.enabled||d.surface_method==='ruled'||Object.values(d.manufacturing.clearance).some(x=>x>0)){
  let g=B.sample(d,0,vs),idx=key==='le'?0:g.u.length-1,points=g.meridional.map(row=>row[idx]),r=[],weights=[],areas=[];
  for(let i=0;i<vs.length;i++){
   let across=B.gradient(points,vs,i),stream=V.unit(B.gradient(g.meridional[i],g.u,idx)),p=points[i];
   r.push(p[1]*.001);weights.push(2*Math.PI*p[1]*Math.abs(stream[0]*across[1]-stream[1]*across[0])*1e-6);areas.push(2*Math.PI*p[1]*V.norm(across)*1e-6);
  }
  let area=trap(weights,vs),surface=trap(areas,vs),rmean=trap(r.map((x,i)=>x*weights[i]),vs)/area;
  if(area<=1e-12)throw new Refusal('Zero projected flow area.');return{radius:r,weights,area,surface,rmean};
 }
 let {r,weights,areas}=cutSection(B.merEval(d.hub,d.meridional_types.hub),B.merEval(d.shroud,d.meridional_types.shroud),d.cuts[key],vs);
 let area=trap(weights,vs),surface=trap(areas,vs),rmean=trap(r.map((x,i)=>x*weights[i]),vs)/area;
 if(area<=1e-12)throw new Refusal('Zero projected flow area.');return{radius:r,weights,area,surface,rmean};
}
// Quasi-orthogonal section whose hub and shroud ends sit at the cuts [lo,hi]: per span point the radius [m], the flow-area weight and the surface weight [m2 per unit span]. Mirror of hydraulics._cut_section.
function cutSection(he,se,cuts,vs){
 let r=[],weights=[],areas=[];
 for(let v of vs){
  let u=lerp(...cuts,v),h=he(u),s=se(u),dh=he(u,true),ds=se(u,true),p=h.map((x,i)=>lerp(x,s[i],v)),raw=dh.map((x,i)=>lerp(x,ds[i],v)),across=V.add(V.sub(s,h),V.mul(raw,cuts[1]-cuts[0])),stream=V.unit(raw);
  r.push(p[1]*.001);weights.push(2*Math.PI*p[1]*Math.abs(stream[0]*across[1]-stream[1]*across[0])*1e-6);areas.push(2*Math.PI*p[1]*V.norm(across)*1e-6);
 }
 return{r,weights,areas};
}
// Quasi-orthogonal flow area along the meridional path, fraction 0 = LE station, 1 = TE station; mirror of hydraulics.area_along_m.
// A plain design moves the hub and shroud cuts linearly from the LE cuts to the TE cuts, so the end values equal the station areas of the velocity triangles.
// A design with trim, ruled surface or end gaps uses the sampled blade stations. m_mm is the length along the mid-span meridional path.
function areaAlongM(d,n=41){
 B.validate(d);let vs=lin(201),area=[],surface=[],mid=[],count;
 if(d.trim_profiles.enabled||d.surface_method==='ruled'||Object.values(d.manufacturing.clearance).some(x=>x>0)){
  let g=B.sample(d,0,vs);count=g.u.length;
  for(let idx=0;idx<count;idx++){
   let points=g.meridional.map(row=>row[idx]),w=[],a=[];
   for(let i=0;i<vs.length;i++){let across=B.gradient(points,vs,i),stream=V.unit(B.gradient(g.meridional[i],g.u,idx)),p=points[i];
    w.push(2*Math.PI*p[1]*Math.abs(stream[0]*across[1]-stream[1]*across[0])*1e-6);a.push(2*Math.PI*p[1]*V.norm(across)*1e-6)}
   area.push(trap(w,vs));surface.push(trap(a,vs));mid.push(points[100]);
  }
 }else{
  let he=B.merEval(d.hub,d.meridional_types.hub),se=B.merEval(d.shroud,d.meridional_types.shroud),le=d.cuts.le,te=d.cuts.te;count=n;
  for(let k=0;k<count;k++){let t=k/(count-1),cuts=[(1-t)*le[0]+t*te[0],(1-t)*le[1]+t*te[1]],c=cutSection(he,se,cuts,vs);
   area.push(trap(c.weights,vs));surface.push(trap(c.areas,vs));
   let u=lerp(...cuts,.5),h=he(u),s=se(u);mid.push(h.map((x,i)=>lerp(x,s[i],.5)));}
 }
 if(Math.min(...area)<=1e-12)throw Error('Zero projected flow area along M.');
 let m=[0];for(let i=1;i<mid.length;i++)m.push(m[i-1]+V.norm(V.sub(mid[i],mid[i-1])));
 return{fraction:m.map((_,i)=>i/(count-1)),m_mm:m,percent_m:m.map(x=>100*x/Math.max(m.at(-1),1e-12)),area_m2:area,surface_area_m2:surface};
}
// Subsonic-meridional root of md = rho(T) A Cm, isentropic from (p0,T0); mirror of hydraulics._gas_station. Refuses with the maximum mass flow at choking.
function gasStation(edge,md,A,p0,T0,cp,R,cu){
 let gm=cp/(cp-R),T0s=T0-cu*cu/(2*cp);
 if(T0s<=0)throw new Refusal('Swirl at the '+edge.toUpperCase()+' station exceeds the total enthalpy.');
 let f=c=>(p0/(R*T0))*((T0s-c*c/(2*cp))/T0)**(1/(gm-1))*A*c,cmax=Math.sqrt(2*cp*T0s*(gm-1)/(gm+1)),fmax=f(cmax);
 if(md>=fmax)throw new Refusal('Choked at the '+edge.toUpperCase()+' station: mass flow '+g4(md)+' kg/s is not below the maximum '+g4(fmax)+' kg/s for this flow area and these total conditions. Lower the mass flow or enlarge the passage.');
 let lo=0,hi=cmax;for(let k=0;k<100;k++){let mid=(lo+hi)/2;if(f(mid)<md)lo=mid;else hi=mid}
 let c=(lo+hi)/2,T=T0s-c*c/(2*cp);return{Cm:c,T,rho:(p0/(R*T0))*(T/T0)**(1/(gm-1)),p:p0*(T/T0)**(gm/(gm-1))};
}
function gasState(d,gas,ss,vs,E,avg){
 let p=d.design_point,cp=gas.cp_jkgk,gm=gas.gamma,T01=gas.t01_k,R=cp*(gm-1)/gm,p01=p.rho_kgm3*R*T01,md=p.rho_kgm3*p.flow_m3s,T02=T01+E/cp,p02=p01*(1+p.eta_h*E/(cp*T01))**(gm/(gm-1));
 [[T01,p01,'le'],[T02,p02,'te']].forEach(([T0,p0,edge],j)=>{
  let s=ss[j],r=gasStation(edge,md,s.area*p.open_area_fraction[j],p0,T0,cp,R,Math.sqrt(avg(s.Cu.map(x=>x*x),s)));
  s.Cm=r.Cm;s.T=r.T;s.rho=r.rho;s.p=r.p;s.a=Math.sqrt(gm*R*r.T);s.T0=T0;s.p0=p0;
 });
 // LE throat estimate: choked relative mass flow through 2 pi r cos(beta metal) - Z t, per span slice.
 let s=ss[0],gg=B.sample(d,0,vs),flux=0,vals=vs.map((v,i)=>{
  let b=gg.beta[i][0]*R_,t=Math.max(...gg.thickness[i].slice(0,8))*1e-3,rad=s.radius[i],h=s.weights[i]/(2*Math.PI*rad),W2=s.Cm**2+(s.Cu[i]-s.U[i])**2,T0r=s.T+W2/(2*cp),p0r=s.p*(T0r/s.T)**(gm/(gm-1));
  return p0r/Math.sqrt(T0r)*Math.sqrt(gm/R)*((gm+1)/2)**(-(gm+1)/(2*(gm-1)))*Math.max(2*Math.PI*rad*Math.cos(b)-d.blade_count*t,0)*h;
 });
 return{t01_k:T01,cp_jkgk:cp,gamma:gm,gas_constant_jkgk:R,mass_flow_kgs:md,p01_pa:p01,T02_k:T02,p02_pa:p02,total_pressure_ratio:p02/p01,total_temperature_ratio:T02/T01,le_throat_estimate_kgs:trap(vals,vs)};
}
function calculate(d){
 let p=d.design_point;validate(p);let gas=d.gas;if(gas)B.gasValidate(d);if(!p.enabled)return{status:'DISABLED',cfd_run:false};
 try{
  let vs=lin(201),ss=['le','te'].map(k=>station(d,k,vs)),omega=2*Math.PI*p.speed_rpm/60,exp={free_vortex:-1,constant:0,forced_vortex:1}[p.swirl_law];
  const avg=(a,s)=>trap(a.map((x,i)=>x*s.weights[i]),vs)/s.area;
  let K=ss.map((s,j)=>{s.Cm=gas?null:p.flow_m3s/(s.area*p.open_area_fraction[j]);s.U=s.radius.map(r=>omega*r);s.f=s.radius.map(r=>(r/s.rmean)**exp);return avg(s.U.map((u,i)=>u*s.f[i]),s)});
  let target=d.machine==='pump'?p.gravity_ms2*p.head_m/p.eta_h:-p.eta_h*p.gravity_ms2*p.head_m,le=p.swirl_le_ms,te=p.swirl_te_ms;
  if(p.closure==='pump_inlet_swirl')te=(target+K[0]*le)/K[1];if(p.closure==='turbine_exit_swirl')le=(K[1]*te-target)/K[0];
  if(p.closure==='blade_angles'){
   let g=B.sample(d,0,vs);ss.forEach((s,j)=>{s.Cu=g.beta.map((row,i)=>{let b=row[j?row.length-1:0]+p[j?'deviation_target_deg':'incidence_target_deg'];if(Math.abs(b)>=89)throw new Refusal('Flow angle approaches 90 degrees.');return s.U[i]+s.Cm*Math.tan(b*R)})});
  }else ss.forEach((s,j)=>s.Cu=s.f.map(x=>x*(j?te:le)));
  let E=avg(ss[1].U.map((x,i)=>x*ss[1].Cu[i]),ss[1])-avg(ss[0].U.map((x,i)=>x*ss[0].Cu[i]),ss[0]);
  let implied=d.machine==='pump'?E*p.eta_h/p.gravity_ms2:-E/(p.eta_h*p.gravity_ms2),gs=gas?gasState(d,gas,ss,vs,E,avg):null,vl=[...new Set(lin(Math.max(5,d.layers.length)).concat(d.layers))].sort((a,b)=>a-b),g=B.sample(d,0,vl);
  let layers=d.layers.map(v=>{
   let row={span:v},jj=vl.indexOf(v);
   ss.forEach((s,j)=>{let r=interp(s.radius,vs,v),U=omega*r,Cm=s.Cm,Cu=interp(s.Cu,vs,v),Wu=Cu-U,beta=Math.atan2(Wu,Cm)/R,metal=g.beta[jj][j?g.u.length-1:0];row[j?'te':'le']={radius_m:r,U_ms:U,Cm_ms:Cm,Cu_ms:Cu,Wu_ms:Wu,C_ms:Math.hypot(Cu,Cm),W_ms:Math.hypot(Wu,Cm),alpha_meridional_deg:Math.atan2(Cu,Cm)/R,beta_meridional_deg:beta,beta_from_negative_tangent_deg:90+beta,metal_beta_meridional_deg:metal,flow_minus_metal_deg:beta-metal,vector_closure_error_ms:Math.abs(Cu-(U+Wu))};if(gs){let o=row[j?'te':'le'];o.mach_abs=o.C_ms/s.a;o.mach_rel=o.W_ms/s.a}});
   row.euler_work_to_fluid_Jkg=row.te.U_ms*row.te.Cu_ms-row.le.U_ms*row.le.Cu_ms;return row;
  });
  let warnings=['ASSUMED 1D design point, not achieved performance.','Uniform meridional velocity; no radial-equilibrium solution.','Open-area fractions are supplied, not calculated blade blockage.','No independent slip, leakage, cavitation or loss models.','Flow-minus-metal angles use a signed meridional reference.'];
  if(Object.values(d.manufacturing.clearance).some(x=>x>0))warnings.push('All Q assigned to active blade span. Gap leakage is neglected, not predicted.');
  if(Object.values(d.manufacturing.fillets).some(x=>x>0))warnings.push('Fillet blockage requires a supplied open-area fraction; nominal geometry is used.');
  if(d.manufacturing.te_cut.enabled)warnings.push('TE metal angle is nominal camber, not bevel slope.');
  if(gs){
   warnings[1]='Perfect gas, steady, uniform meridional velocity, density and sound speed at each edge; no radial-equilibrium solution.';
   warnings[3]='Slip, leakage, disk friction, shocks, diffuser and losses by type are not independently modeled; eta_h is the given isentropic total-to-total efficiency.';
   if(gs.mass_flow_kgs>gs.le_throat_estimate_kgs)warnings.push('LE throat ESTIMATE '+g4(gs.le_throat_estimate_kgs)+' kg/s (relative totals, area 2 pi r cos(beta) - Z t) is below the mass flow '+g4(gs.mass_flow_kgs)+' kg/s: the inducer throat may choke. This is an estimate, not a refusal.');
  }
  if(p.example_only)warnings.unshift('EXAMPLE inputs, not a user-approved operating point.');
  if(Math.abs(implied-p.head_m)>.01*p.head_m)warnings.push('Requested head is NOT satisfied by the selected closure.');
  if(implied<=0)warnings.push('Head sign is inconsistent with the selected machine.');
  if(d.splitters.length)warnings.push('Triangles are for main-blade LE/TE, not splitter stations.');
  if(['le','te'].some(k=>d.edges[k].type==='ellipse'))warnings.push('Stations are base cut planes, not protruding ellipse tips.');
  let out={status:'ASSUMED_1D',example_only:p.example_only,machine:d.machine,inputs:p,closure:p.closure,layers,
   stations:ss.map((s,j)=>({edge:j?'te':'le',projected_area_m2:s.area,surface_area_m2:s.surface,effective_area_m2:s.area*p.open_area_fraction[j],mean_radius_m:s.rmean,Cm_ms:s.Cm,mean_Cu_ms:avg(s.Cu,s)})),
   euler_work_to_fluid_Jkg:E,target_work_to_fluid_Jkg:target,implied_head_m:implied,target_head_m:p.head_m,head_residual_m:implied-p.head_m,rotor_power_to_fluid_W:p.rho_kgm3*p.flow_m3s*E,torque_to_fluid_Nm:p.rho_kgm3*p.flow_m3s*E/omega,hydraulic_power_rho_g_Q_H_W:p.rho_kgm3*p.gravity_ms2*p.flow_m3s*p.head_m,warnings,cfd_run:false};
  if(gs){out.stations.forEach((st,j)=>{let s=ss[j];Object.assign(st,{T_static_K:s.T,p_static_Pa:s.p,rho_static_kgm3:s.rho,sound_speed_ms:s.a,T0_K:s.T0,p0_Pa:s.p0})});out.gas=gs}
  return out;
 }catch(e){if(e instanceof Refusal)return{status:'REFUSED',message:e.message,cfd_run:false};throw e}
}
function fit(d){
 if(d.mode!=='beta')throw Error('Switch to beta mode before fitting.');
 if(d.trim_profiles.enabled||d.surface_method==='ruled'||d.cuts.le.some(x=>x!==0)||d.cuts.te.some(x=>x!==1))throw Error('Fitting requires untrimmed main blade.');
 if(d.design_point.closure==='blade_angles')throw Error('Metal-angle closure cannot prescribe independent new metal angles.');
 let r=calculate(d);if(r.status!=='ASSUMED_1D')throw Error(r.message||'Enable design point first.');let n=B.clone(d);
 r.layers.forEach((l,i)=>{n.beta[i][0]=l.le.beta_meridional_deg-d.design_point.incidence_target_deg;n.beta[i][n.stations.length-1]=l.te.beta_meridional_deg-d.design_point.deviation_target_deg});B.validate(n);return n;
}
/* Page values of a design with gas. The design stores rho_kgm3 = p01/(R T01), flow_m3s = mass flow / rho_kgm3,
   head_m = isentropic total enthalpy rise / g = cp T01 (PR^((gamma-1)/gamma) - 1) / g, and eta_h = isentropic total-to-total efficiency. */
function gasInputs(d){let g=d.gas,p=d.design_point,R=g.cp_jkgk*(g.gamma-1)/g.gamma;
 return{p01_pa:p.rho_kgm3*R*g.t01_k,t01_k:g.t01_k,mass_flow_kgs:p.rho_kgm3*p.flow_m3s,pressure_ratio:(1+p.gravity_ms2*p.head_m/(g.cp_jkgk*g.t01_k))**(g.gamma/(g.gamma-1)),eta_s:p.eta_h,cp_jkgk:g.cp_jkgk,gamma:g.gamma}}
// Write changed page values into d. A stored field is written only when a value it depends on changed, so the others keep their exact numbers.
function gasEdit(d,changes){
 if(!d.gas)throw Error('Turn on Compressible gas first (gas_enable).');
 let v={...gasInputs(d),...changes},p=d.design_point,has=ks=>ks.some(k=>k in changes),R=v.cp_jkgk*(v.gamma-1)/v.gamma;
 d.gas={t01_k:v.t01_k,cp_jkgk:v.cp_jkgk,gamma:v.gamma};
 if(has(['p01_pa','t01_k','cp_jkgk','gamma']))p.rho_kgm3=v.p01_pa/(R*v.t01_k);
 if(has(['p01_pa','t01_k','cp_jkgk','gamma','mass_flow_kgs']))p.flow_m3s=v.mass_flow_kgs/p.rho_kgm3;
 if(has(['pressure_ratio','t01_k','cp_jkgk','gamma']))p.head_m=v.cp_jkgk*v.t01_k*(v.pressure_ratio**((v.gamma-1)/v.gamma)-1)/p.gravity_ms2;
 if(has(['eta_s']))p.eta_h=v.eta_s;
 p.example_only=false;return d;
}
// Start values: air at 101325 Pa and 288.15 K. Volume flow and head are kept, so only the density changes.
function gasStart(d){
 if(d.machine!=='pump')throw Error('Compressible gas needs a driven machine (pump, compressor, fan, inducer).');
 d.gas={t01_k:288.15,cp_jkgk:1005,gamma:1.4};d.design_point.rho_kgm3=101325/(1005*.4/1.4*288.15);d.design_point.example_only=false;return d;
}
root.BladeHydraulics={calculate,fit,validate,station,areaAlongM,gasInputs,gasEdit,gasStart};
if(typeof module!=='undefined')module.exports=root.BladeHydraulics;
})(typeof window!=='undefined'?window:globalThis);
