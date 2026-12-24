/* Independent numerical model. Canonical units mm and signed meridional beta.
   No remote JavaScript or LLM dependency. Geometry is NOT a flow solution. */
(function(root){'use strict';
const R=Math.PI/180;
const V={add:(a,b)=>a.map((x,i)=>x+b[i]),sub:(a,b)=>a.map((x,i)=>x-b[i]),mul:(a,s)=>a.map(x=>x*s),dot:(a,b)=>a.reduce((t,x,i)=>t+x*b[i],0),cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm:a=>Math.hypot(...a)};
V.unit=a=>V.mul(a,1/Math.max(V.norm(a),1e-15));
const clone=a=>JSON.parse(JSON.stringify(a)),lerp=(a,b,t)=>a+(b-a)*t,lin=(n,a=0,b=1)=>Array.from({length:n},(_,i)=>lerp(a,b,i/(n-1)));
function interp(y,xs,x){let i=0;if(x<=xs[0])return y[0];if(x>=xs.at(-1))return y.at(-1);while(xs[i+1]<x)i++;return lerp(y[i],y[i+1],(x-xs[i])/(xs[i+1]-xs[i]))}
function binom(n,k){let v=1;for(let i=1;i<=k;i++)v=v*(n-i+1)/i;return v}
function bez(p,t){let n=p.length-1;return p[0].map((_,j)=>p.reduce((s,a,i)=>s+binom(n,i)*(1-t)**(n-i)*t**i*a[j],0))}
const db=(p,t)=>bez(p.slice(1).map((a,i)=>V.mul(V.sub(a,p[i]),p.length-1)),t);
function evaluator(y,x,kind='linear'){
 const n=x.length,h=x.slice(1).map((v,i)=>v-x[i]),delta=h.map((a,i)=>(y[i+1]-y[i])/a);
 let d=null,z=null;
 if(kind==='pchip'){
  d=Array(n).fill(0);
  for(let i=1;i<n-1;i++){if(delta[i-1]*delta[i]>0){let a=2*h[i]+h[i-1],b=h[i]+2*h[i-1];d[i]=(a+b)/(a/delta[i-1]+b/delta[i])}}
  const end=(h0,h1,a,b)=>{let k=((2*h0+h1)*a-h0*b)/(h0+h1);if(k*a<=0)return 0;if(a*b<0&&Math.abs(k)>3*Math.abs(a))return 3*a;return k};
  if(n===2)d=[delta[0],delta[0]];else{d[0]=end(h[0],h[1],delta[0],delta[1]);d[n-1]=end(h.at(-1),h.at(-2),delta.at(-1),delta.at(-2))}
 }
 if(kind==='spline'){
  let a=Array(n).fill(0),b=Array(n).fill(1),c=Array(n).fill(0),v=Array(n).fill(0);
  for(let i=1;i<n-1;i++){a[i]=h[i-1];b[i]=2*(h[i-1]+h[i]);c[i]=h[i];v[i]=6*(delta[i]-delta[i-1])}
  for(let i=1;i<n;i++){let t=a[i]/b[i-1];b[i]-=t*c[i-1];v[i]-=t*v[i-1]}
  z=Array(n).fill(0);z[n-1]=v[n-1]/b[n-1];for(let i=n-2;i>=0;i--)z[i]=(v[i]-c[i]*z[i+1])/b[i];
 }
 return function(q,derivative=false){
  if(kind==='bezier'){
   let lo=0,hi=1;const ev=(a,t)=>a.reduce((s,v,i)=>s+binom(a.length-1,i)*(1-t)**(a.length-1-i)*t**i*v,0);
   for(let k=0;k<42;k++){let m=(lo+hi)/2;if(ev(x,m)<q)lo=m;else hi=m}let t=(lo+hi)/2;
   if(derivative){let dy=y.slice(1).map((v,i)=>(n-1)*(v-y[i])),dx=x.slice(1).map((v,i)=>(n-1)*(v-x[i]));return ev(dy,t)/ev(dx,t)}
   return ev(y,t);
  }
  let i=0;while(i<n-2&&x[i+1]<=q)i++;let t=(q-x[i])/h[i];
  if(kind==='linear')return derivative?delta[i]:interp(y,x,q);
  if(kind==='pchip'){
   if(derivative)return ((6*t*t-6*t)*y[i]+(3*t*t-4*t+1)*h[i]*d[i]+(-6*t*t+6*t)*y[i+1]+(3*t*t-2*t)*h[i]*d[i+1])/h[i];
   return (2*t**3-3*t*t+1)*y[i]+(t**3-2*t*t+t)*h[i]*d[i]+(-2*t**3+3*t*t)*y[i+1]+(t**3-t*t)*h[i]*d[i+1];
  }
  let A=1-t,B=t;
  if(derivative)return delta[i]+h[i]/6*((-3*A*A+1)*z[i]+(3*B*B-1)*z[i+1]);
  return A*y[i]+B*y[i+1]+((A**3-A)*z[i]+(B**3-B)*z[i+1])*h[i]*h[i]/6;
 };
}
function merEval(ctrl,kind='bezier'){
 if(kind==='bezier')return (u,der=false)=>der?db(ctrl,u):bez(ctrl,u);
 const fs=[0,1].map(j=>evaluator(ctrl.map(p=>p[j]),lin(ctrl.length),kind));return (u,der=false)=>fs.map(f=>f(u,der));
}
function span(a,vs,v,method='general'){
 if(method==='endpoints'){a=[a[0],a.at(-1)];vs=[0,1]}
 let i=0;while(i<vs.length-2&&vs[i+1]<=v)i++;let t=(v-vs[i])/(vs[i+1]-vs[i]);return Array.isArray(a[0])?a[i].map((x,j)=>lerp(x,a[i+1][j],t)):lerp(a[i],a[i+1],t);
}
function gradient(a,x,i,second=true){
 const n=a.length;if(n===2)return V.mul(V.sub(a[1],a[0]),1/(x[1]-x[0]));
 let ids,co;
 if(i===0){let h1=x[1]-x[0],h2=x[2]-x[1];ids=[0,1,2];co=[-(2*h1+h2)/(h1*(h1+h2)),(h1+h2)/(h1*h2),-h1/(h2*(h1+h2))]}
 else if(i===n-1){let h1=x[n-2]-x[n-3],h2=x[n-1]-x[n-2];ids=[n-3,n-2,n-1];co=[h2/(h1*(h1+h2)),-(h1+h2)/(h1*h2),(h1+2*h2)/(h2*(h1+h2))]}
 else{let h1=x[i]-x[i-1],h2=x[i+1]-x[i];ids=[i-1,i,i+1];co=[-h2/(h1*(h1+h2)),(h2-h1)/(h1*h2),h1/(h2*(h1+h2))]}
 return a[0].map((_,k)=>ids.reduce((s,j,l)=>s+co[l]*a[j][k],0));
}
function normalize(input){
 let d=clone(input);
 if(d.schema_version==='0.1.0'){
  let t=d.thickness,sc=d.span_scale;delete d.span_scale;
  Object.assign(d,{schema_version:'0.2.0',layers:[0,.5,1],stations:[0,.25,.5,.75,1],thickness:sc.map(v=>t.map(x=>x*v))});
  let base=clone(root.PRESETS[/turbine/i.test(d.name)?'axial_turbine':'radial_pump']);
  for(let [k,v] of Object.entries(base))if(!(k in d))d[k]=v;
  d.angle_curve='linear';d.thickness_curve='linear';d.point_distribution='uniform';d.design_point.enabled=false;
 }
 if(d.schema_version==='0.2.0')d.schema_version='0.3.0';
 if(d.schema_version==='0.3.0'){
  d.manufacturing??={pressure_side:'side1',te_cut:{enabled:false,cut_side:'side1',cutback_fraction:.12,land_mm:[.1,.1]},fillets:{hub_mm:0,shroud_mm:0},endwalls:{hub_thickness_mm:5,shroud_thickness_mm:5},clearance:{hub_mm:0,shroud_mm:0}};
  d.trim_profiles??={enabled:false,spans:[0,1],le:[0,0],te:[1,1],curve:'pchip'};d.surface_method??='general';
 }
 return d;
}
function definition(d,index){let a=clone(d);if(index){let s=d.splitters[index-1];a.cuts={le:s.le,te:s.te};a.trim_profiles.enabled=false;if(s.independent)for(let k of ['beta','theta','thickness'])a[k]=clone(s[k]);a.thickness=a.thickness.map(row=>row.map(x=>x*s.thickness_scale));a.stacking=a.stacking.map(x=>x+s.angle_offset_deg+s.pitch_fraction*360/d.blade_count)}return a}
function sample(input,index=0,layers=null){
 let d=definition(normalize(input),index),nu=d.chord_samples,U=lin(nu).map(x=>d.point_distribution==='cosine'?.5*(1-Math.cos(Math.PI*x)):x),vv=layers||(d.output_layers?d.output_layers.slice():lin(d.span_samples)),ub=lin(Math.max(4*nu+1,401));
 const tc=d.manufacturing.te_cut;if(tc.enabled){U=[...new Set([...U,1-tc.cutback_fraction])].sort((a,b)=>a-b);nu=U.length}
 let he=merEval(d.hub,d.meridional_types.hub),se=merEval(d.shroud,d.meridional_types.shroud),grid=(u,v)=>{let h=he(u),s=se(u),gap=V.norm(V.sub(s,h)),c=d.manufacturing.clearance,f;
  if(d.span_method==='area'){let f0=c.hub_mm/gap,f1=1-c.shroud_mm/gap,r0=h[1]+(s[1]-h[1])*f0,r1=h[1]+(s[1]-h[1])*f1;f=f0+areaSpan(r0,r1,v)*(f1-f0)}
  else f=c.hub_mm/gap+v*(1-(c.hub_mm+c.shroud_mm)/gap);return h.map((x,i)=>lerp(x,s[i],f))};
 let g={u:U,v:vv,actual_u:[],meridional:[],camber:[],plus:[],minus:[],beta:[],theta:[],thickness:[],m:[],mprime:[],normal:[]};
 for(let v of vv){
  let tr=d.trim_profiles,le=tr.enabled?evaluator(tr.le,tr.spans,tr.curve)(v):lerp(...d.cuts.le,v),te=tr.enabled?evaluator(tr.te,tr.spans,tr.curve)(v):lerp(...d.cuts.te,v);
  let us=U.map(u=>lerp(le,te,u)),mer=us.map(u=>grid(u,v)),base=ub.map(u=>grid(u,v));
  let bf=evaluator(span(d.beta,d.layers,v,d.span_method),d.stations,d.angle_curve),tf=evaluator(span(d.theta,d.layers,v,d.span_method),d.stations,d.angle_curve),thkf=evaluator(span(d.thickness,d.layers,v),d.stations,d.thickness_curve),stack=span(d.stacking,d.layers,v);
  let m=[0],mp=[0];for(let i=1;i<nu;i++){let dm=V.norm(V.sub(mer[i],mer[i-1]));m.push(m.at(-1)+dm);mp.push(mp.at(-1)+.5*(1/mer[i][1]+1/mer[i-1][1])*dm)}
  let th,b;
  if(d.mode==='beta'){
   let tb=[stack*R],rate=ub.map((u,i)=>Math.tan(bf(u)*R)/base[i][1]);for(let i=1;i<ub.length;i++)tb.push(tb.at(-1)+.5*(rate[i-1]+rate[i])*V.norm(V.sub(base[i],base[i-1])));
   th=us.map(u=>interp(tb,ub,u));b=us.map(u=>bf(u));
  }else{
   if(d.mode==='theta')th=us.map(u=>(tf(u)+stack)*R);
   else{
    let f1=evaluator(span(d.side1,d.layers,v),d.stations,d.angle_curve),f2=evaluator(span(d.side2,d.layers,v),d.stations,d.angle_curve),q1=us.map(u=>(f1(u)+stack)*R),q2=us.map(u=>(f2(u)+stack)*R);
    if(q1.some((q,i)=>q2[i]-q<1e-5||q2[i]-q>.5))throw Error('Side2 must exceed Side1; separation <=0.5 rad.');
    th=q1.map((q,i)=>(q+q2[i])/2);g.minus.push(mer.map(([z,r],i)=>[r*Math.cos(q1[i]),r*Math.sin(q1[i]),z]));g.plus.push(mer.map(([z,r],i)=>[r*Math.cos(q2[i]),r*Math.sin(q2[i]),z]));
   }
   b=th.map((q,i)=>{let lo=Math.max(0,i-1),hi=Math.min(nu-1,i+1);return Math.atan(mer[i][1]*(th[hi]-th[lo])/Math.max(m[hi]-m[lo],1e-12))/R});
  }
  let t=us.map(u=>thkf(u));
  if(d.thickness_law==='naca4'&&d.mode!=='sides'){let ratio=span(d.naca_ratio,d.layers,v),chord=V.norm(V.sub(base.at(-1),base[0]));let clip=d.naca_clip===undefined?1:d.naca_clip;t=us.map(x=>{x*=clip;return Math.max(.02,10*ratio*chord*(.2969*Math.sqrt(x)-.126*x-.3516*x*x+.2843*x**3-.1015*x**4))})}
  g.actual_u.push(us);g.meridional.push(mer);g.theta.push(th);g.beta.push(b);g.thickness.push(t);g.m.push(m);g.mprime.push(mp);g.camber.push(mer.map(([z,r],i)=>[r*Math.cos(th[i]),r*Math.sin(th[i]),z]));
 }
 let dus=[];
 for(let j=0;j<vv.length;j++){
  let pp=[],mm=[],norm=[];dus[j]=[];
  for(let i=0;i<nu;i++){
   let du=gradient(g.camber[j],U,i),dv=gradient(g.camber.map(r=>r[i]),vv,j),n=V.unit(V.cross(du,dv)),th=g.theta[j][i],et=[-Math.sin(th),Math.cos(th),0];dus[j].push(du);if(V.dot(n,et)<0)n=V.mul(n,-1);norm.push(n);
   let cam=g.camber[j][i],t=g.thickness[j][i],r=g.meridional[j][i][1],z=g.meridional[j][i][0];
   if(d.mode==='sides')continue;
   if(d.thickness_mode==='normal3d'){pp.push(V.add(cam,V.mul(n,t/2)));mm.push(V.sub(cam,V.mul(n,t/2)))}
   else{let dt=t/(2*r);pp.push([r*Math.cos(th+dt),r*Math.sin(th+dt),z]);mm.push([r*Math.cos(th-dt),r*Math.sin(th-dt),z])}
  }
  if(d.mode!=='sides'){g.plus[j]=pp;g.minus[j]=mm}else{g.camber[j]=g.plus[j].map((p,i)=>V.mul(V.add(p,g.minus[j][i]),.5));g.thickness[j]=g.plus[j].map((p,i)=>V.norm(V.sub(p,g.minus[j][i])))}
  g.normal.push(norm);
 }
 if(d.surface_method==='ruled'){
  for(let key of ['plus','minus']){let first=g[key][0],last=g[key].at(-1);g[key]=vv.map(v=>first.map((p,i)=>p.map((x,k)=>lerp(x,last[i][k],(v-vv[0])/(vv.at(-1)-vv[0])))))}
  for(let j=0;j<vv.length;j++){
   g.camber[j]=g.plus[j].map((p,i)=>V.mul(V.add(p,g.minus[j][i]),.5));g.thickness[j]=g.plus[j].map((p,i)=>V.norm(V.sub(p,g.minus[j][i])));
   g.meridional[j]=g.camber[j].map(p=>[p[2],Math.hypot(p[0],p[1])]);g.theta[j]=g.camber[j].map(p=>Math.atan2(p[1],p[0]));
   for(let i=1;i<nu;i++)g.theta[j][i]+=2*Math.PI*Math.round((g.theta[j][i-1]-g.theta[j][i])/(2*Math.PI));
   let mm=[0],mp=[0];for(let i=1;i<nu;i++){let a=g.meridional[j][i-1],b=g.meridional[j][i],dm=V.norm(V.sub(b,a));mm.push(mm.at(-1)+dm);mp.push(mp.at(-1)+.5*(1/a[1]+1/b[1])*dm)}
   g.m[j]=mm;g.mprime[j]=mp;
   g.beta[j]=g.theta[j].map((t,i)=>{let a=Math.max(0,i-1),b=Math.min(nu-1,i+1);return Math.atan(g.meridional[j][i][1]*(g.theta[j][b]-g.theta[j][a])/Math.max(mm[b]-mm[a],1e-12))/R});
   dus[j]=g.camber[j].map((_,i)=>gradient(g.camber[j],U,i));
  }
 }
 g.nominal_thickness=clone(g.thickness);
 if(tc.enabled){
  let k=U.reduce((a,x,i)=>Math.abs(x-(1-tc.cutback_fraction))<Math.abs(U[a]-(1-tc.cutback_fraction))?i:a,0);g.te_cut_index=k;
  for(let j=0;j<vv.length;j++){
   let cut=tc.cut_side==='side1'?g.minus[j]:g.plus[j],keep=tc.cut_side==='side1'?g.plus[j]:g.minus[j],land=interp(tc.land_mm,[0,1],vv[j]),width=V.norm(V.sub(cut.at(-1),keep.at(-1)));
   if(land>width+1e-8)throw Error('TE land exceeds the uncut end thickness; a cut cannot add material');
   let tip=V.add(keep.at(-1),V.mul(V.sub(cut.at(-1),keep.at(-1)),land/width)),start=cut[k].slice();
   for(let i=k;i<nu;i++)cut[i]=start.map((x,a)=>lerp(x,tip[a],(U[i]-U[k])/(1-U[k])));
   g.thickness[j]=g.plus[j].map((p,i)=>V.norm(V.sub(p,g.minus[j][i])));
  }
 }
 for(let [key,col,out] of [['le',0,-1],['te',nu-1,1]])if(d.edges[key].type==='ellipse'&&!(key==='te'&&tc.enabled))g[key+'_cap']=vv.map((v,j)=>{
  let center=V.mul(V.add(g.plus[j][col],g.minus[j][col]),.5),off=V.mul(V.sub(g.plus[j][col],g.minus[j][col]),.5),axis=V.unit(off),tang=V.unit(V.sub(dus[j][col],V.mul(axis,V.dot(dus[j][col],axis)))),ratio=lerp(...d.edges[key].ratio,Math.max(0,Math.min(1,v)));
  return lin(13,0,Math.PI).map(a=>V.add(V.add(center,V.mul(off,Math.cos(a))),V.mul(tang,out*V.norm(off)*ratio*Math.sin(a))));
 });
 return g;
}
function validate(d){
 const expected=['schema_version','name','units','blade_count','mode','extensions','hub','shroud','beta','theta','thickness','stacking','chord_samples','span_samples','machine','configuration','layers','stations','angle_curve','thickness_curve','meridional_types','span_method','thickness_mode','thickness_law','naca_ratio','cuts','edges','splitters','point_distribution','design_point','side1','side2','manufacturing','trim_profiles','surface_method'];
 // runner_cone, passage_regions, hub_solid, shroud_solid and gas are optional; normalize never adds them, so designs without them stay byte-identical.
 if(d&&typeof d==='object'&&'runner_solid' in d)throw Error(RUNNER_SOLID_REFUSAL);
 if(!d||Object.keys(d).filter(k=>!OPTIONAL_KEYS.includes(k)).length!==expected.length||expected.some(k=>!(k in d)))throw Error('Unknown or missing design fields.');
 if(typeof d.name!=='string'||!d.name.length||d.name.length>100)throw Error('Name length: 1..100.');
 const enums={machine:['pump','turbine'],configuration:['axial','mixed','radial'],mode:['beta','theta','sides'],angle_curve:['linear','spline','pchip','bezier'],thickness_curve:['linear','spline','pchip','bezier'],span_method:['general','endpoints','area'],thickness_mode:['normal3d','tangential'],thickness_law:['points','naca4'],point_distribution:['uniform','cosine']};
 // Same message as blade_core.normalize (Python list text), so both kernels refuse a bad setting in the same words.
 for(let [k,v] of Object.entries(enums))if(!v.includes(d[k]))throw Error(k+" must be one of ['"+v.join("', '")+"']");
 const range=(a,lo,hi,label)=>{if(!Array.isArray(a)||a.flat(Infinity).some(x=>typeof x!=='number'||!Number.isFinite(x)||x<lo||x>hi))throw Error('Range '+label+': '+lo+'..'+hi)};
 if(d.layers.length<2||d.layers.length>15||d.stations.length<2||d.stations.length>31)throw Error('Layers 2..15; stations 2..31.');
 for(let k of ['theta','side1','side2'])range(d[k],-720,720,k);
 range(d.stacking,-180,180,'stacking');range(d.naca_ratio,.01,.3,'NACA t/c');if('naca_clip' in d)range([d.naca_clip],.5,1,'NACA clip');range(d.extensions,1,3000,'extensions');
 if(d.stacking.length!==d.layers.length||d.naca_ratio.length!==d.layers.length||d.extensions.length!==2)throw Error('Incorrect vector size.');
 for(let k of ['hub','shroud'])if(d[k].length<2||d[k].length>16||d[k].some(p=>p.length!==2)||!['bezier','spline','linear'].includes(d.meridional_types[k]))throw Error('Invalid meridional definition.');
 for(let k of ['le','te']){if(d.cuts[k].length!==2||d.edges[k].ratio.length!==2||!['square','ellipse'].includes(d.edges[k].type))throw Error('Invalid edge definition.');range(d.edges[k].ratio,.2,8,'ellipse ratio')}
 if(!Array.isArray(d.splitters)||d.splitters.length>6)throw Error('Maximum six splitters.');
 for(let sp of d.splitters){
  if(typeof sp.name!=='string'||sp.name.length>100||typeof sp.independent!=='boolean')throw Error('Invalid splitter identity.');
  range([sp.pitch_fraction],.03,.97,'splitter pitch');range([sp.thickness_scale],.1,2,'splitter thickness scale');range([sp.angle_offset_deg],-90,90,'splitter offset');range(sp.le,0,1,'splitter LE');range(sp.te,0,1,'splitter TE');
  if(sp.le.length!==2||sp.te.length!==2||sp.te.some((t,i)=>t-sp.le[i]<.1))throw Error('Invalid splitter cut interval.');
  for(let k of ['beta','theta','thickness']){if(sp[k].length!==d.layers.length||sp[k].some(r=>r.length!==d.stations.length))throw Error('Splitter matrix shape mismatch.');range(sp[k],k==='thickness'?.02:k==='beta'?-82:-720,k==='thickness'?100:k==='beta'?82:720,'splitter '+k)}
 }
 if(d.schema_version!=='0.3.0'||d.units!=='mm')throw Error('Use a TurboBlade 0.3 design (0.1/0.2 can be imported).');
 const finite=a=>Array.isArray(a)?a.every(finite):typeof a==='number'&&Number.isFinite(a);
 for(let k of ['hub','shroud','layers','stations','beta','theta','side1','side2','thickness','stacking','extensions'])if(!finite(d[k]))throw Error('Non-numeric '+k);
 for(let k of ['layers','stations'])if(d[k][0]!==0||d[k].at(-1)!==1||d[k].some((x,i)=>i&&x-d[k][i-1]<.001))throw Error(k+' must increase from 0 to 1.');
 let L=d.layers.length,C=d.stations.length;
 for(let k of ['beta','theta','side1','side2','thickness'])if(d[k].length!==L||d[k].some(a=>a.length!==C))throw Error('Shape mismatch '+k);
 if(d.beta.flat().some(x=>Math.abs(x)>82))throw Error('Beta input must be within +/-82 degrees.');
 if(d.thickness.flat().some(x=>x<.02||x>100))throw Error('Thickness range: .02..100 mm.');
 if(!Number.isInteger(d.blade_count)||d.blade_count<2||d.blade_count>48)throw Error('Blade sets: 2..48.');
 if(!Number.isInteger(d.chord_samples)||d.chord_samples<17||d.chord_samples>161||!Number.isInteger(d.span_samples)||d.span_samples<5||d.span_samples>31)throw Error('Output samples out of range.');
 if(d.mode==='sides'&&d.splitters.length)throw Error('Splitters require Ang/Thk mode in v0.2.');
 for(let k of ['hub','shroud'])if(d[k].some(p=>p[1]<2||Math.max(...p.map(Math.abs))>10000))throw Error('Radii >=2 mm and coordinates <=10000 mm.');
 for(let k of ['le','te'])if(d.cuts[k].some(x=>x<0||x>1))throw Error('Cut fractions must be in [0,1].');
 if(d.cuts.te.some((x,i)=>x-d.cuts.le[i]<.1))throw Error('Retain at least 10% of chord.');
 const m=d.manufacturing,tc=m.te_cut,tr=d.trim_profiles;
 if(Object.keys(m).sort().join()!=['pressure_side','te_cut','fillets','endwalls','clearance'].sort().join()||!['side1','side2'].includes(m.pressure_side)||!['side1','side2'].includes(tc.cut_side)||typeof tc.enabled!=='boolean')throw Error('Invalid manufacturing settings');
 if(Object.keys(tc).sort().join()!=['enabled','cut_side','cutback_fraction','land_mm'].sort().join())throw Error('Unknown TE cut fields');
 range([tc.cutback_fraction],.02,.45,'cutback');range(tc.land_mm,.02,10,'TE land');if(tc.land_mm.length!==2)throw Error('Two TE land values required');
 for(let key of ['hub','shroud']){
  range([m.fillets[key+'_mm']],0,30,'fillet');range([m.clearance[key+'_mm']],0,30,'end gap');range([m.endwalls[key+'_thickness_mm']],1,200,'stock thickness');
  let r=m.fillets[key+'_mm'];if(r>0&&r<.02)throw Error('Nonzero radius must be >=0.02 mm');
  if(r&&m.clearance[key+'_mm']>0)throw Error('Detached gap and attached fillet are mutually exclusive on '+key);
  if(r>m.endwalls[key+'_thickness_mm'])throw Error('Fillet radius exceeds support thickness');
 }
 if(!['general','ruled'].includes(d.surface_method))throw Error('Unknown surface construction');
 if(d.surface_method==='ruled'&&d.layers.length!==2)throw Error('Ruled construction requires exactly two endpoint layers');
 if(typeof tr.enabled!=='boolean'||!['linear','pchip','spline'].includes(tr.curve)||tr.spans.length<2||tr.spans.length>15||tr.spans[0]!==0||tr.spans.at(-1)!==1||tr.spans.some((x,i)=>i&&x-tr.spans[i-1]<.001))throw Error('Invalid trim stations');
 range(tr.spans,0,1,'trim spans');range(tr.le,0,1,'LE trim');range(tr.te,0,1,'TE trim');if(tr.le.length!==tr.spans.length||tr.te.length!==tr.spans.length)throw Error('Trim vectors do not match');
 let tl=evaluator(tr.le,tr.spans,tr.curve),tt=evaluator(tr.te,tr.spans,tr.curve);for(let v of lin(201))if(tl(v)<-1e-12||tt(v)>1+1e-12||tt(v)-tl(v)<.1)throw Error('Trim curves must retain >=10% and remain in [0,1]');
 let he=merEval(d.hub,d.meridional_types.hub),se=merEval(d.shroud,d.meridional_types.shroud),gap=Infinity,sgn=0;
 for(let u of lin(201)){let h=he(u),s=se(u),dh=he(u,true),ds=se(u,true),b=V.sub(s,h);gap=Math.min(gap,V.norm(b));for(let v of lin(17)){let a=dh.map((x,i)=>lerp(x,ds[i],v)),jac=a[0]*b[1]-a[1]*b[0];if(Math.abs(jac)<1e-5||(sgn&&Math.sign(jac)!==sgn))throw Error('Meridional map folds or degenerates.');sgn=Math.sign(jac)}}
 if(gap<.5)throw Error('Channel gap is below 0.5 mm.');
 if(m.clearance.hub_mm+m.clearance.shroud_mm>=gap-.5)throw Error('End gaps leave less than 0.5 mm blade span');
 if('passage_regions' in d)regionsValidate(d);
 if('runner_cone' in d)coneValidate(d);
 if('gas' in d)gasValidate(d);
 if('meta' in d)metaValidate(d.meta);
 if('output_layers' in d)outputLayersValidate(d.output_layers);
 for(let k of WS.keys)if(k in d)solidValidate(d,k);
 let gs=[sample(d)],pitch=Infinity,maxT=0;for(let i=1;i<=d.splitters.length;i++)gs.push(sample(d,i));
 for(let g of gs)for(let j=0;j<g.v.length;j++)for(let i=0;i<g.u.length;i++){
  if(!Number.isFinite(g.beta[j][i])||Math.abs(g.beta[j][i])>=85)throw Error('Interpolated angle reaches 85 degrees.');
  if(!Number.isFinite(g.thickness[j][i])||g.thickness[j][i]<.01)throw Error('Interpolated thickness is not positive.');
  pitch=Math.min(pitch,2*Math.PI*g.meridional[j][i][1]/d.blade_count*Math.cos(g.beta[j][i]*R)-g.thickness[j][i]);maxT=Math.max(maxT,g.thickness[j][i]);
 }
 // Same limit and text as blade_core.validate, for the main blade and every splitter.
 for(let g of gs)if(Math.max(...g.theta.map(a=>Math.abs(a.at(-1)-a[0])/R))>720)throw Error('Wrap exceeds 720 degrees');
 if(pitch<=0)throw Error('Local pitch/thickness screen failed.');
 return{g:gs[0],gs,gap,pitch,maxT,wrap:gs[0].theta.map(a=>(a.at(-1)-a[0])/R),status:'PASS_SCREEN'};
}
function gridTriangles(grid){
 let p=[],n=[],nr=grid.length,nc=grid[0].length;
 for(let j=0;j<nr-1;j++)for(let i=0;i<nc-1;i++)for(let tri of [[[j,i],[j+1,i],[j+1,i+1]],[[j,i],[j+1,i+1],[j,i+1]]]){
  let pp=tri.map(([a,b])=>grid[a][b]),nn=V.unit(V.cross(V.sub(pp[1],pp[0]),V.sub(pp[2],pp[0])));for(let v of pp){p.push(...v);n.push(...nn)}
 }return{p,n};
}
function surfaceGrids(g){
 let plus=clone(g.plus),minus=clone(g.minus);
 if(g.le_cap)for(let j=0;j<g.v.length;j++){plus[j]=g.le_cap[j].slice(1,7).reverse().concat(plus[j]);minus[j]=g.le_cap[j].slice(6,12).concat(minus[j])}
 if(g.te_cap)for(let j=0;j<g.v.length;j++){plus[j]=plus[j].concat(g.te_cap[j].slice(1,7));minus[j]=minus[j].concat(g.te_cap[j].slice(6,12).reverse())}
 let grids=[plus,minus,[plus[0],minus[0]],[plus.at(-1),minus.at(-1)]];
 if(!g.le_cap)grids.push(plus.map((r,j)=>[r[0],minus[j][0]]));if(!g.te_cap)grids.push(plus.map((r,j)=>[r.at(-1),minus[j].at(-1)]));return grids;
}
function bladeMesh(g){
 let p=[],n=[],i=Math.floor((g.u.length-2)/2),a=g.plus[0][i],b=g.plus[1][i],c=g.plus[1][i+1],out=V.sub(g.plus[0][i],g.minus[0][i]),flip=V.dot(V.cross(V.sub(b,a),V.sub(c,a)),out)<0;
 let signs=[flip,!flip,!flip,flip];if(!g.le_cap)signs.push(!flip);if(!g.te_cap)signs.push(flip);
 surfaceGrids(g).forEach((grid,fi)=>{let mesh=gridTriangles(grid);for(let k=0;k<mesh.p.length;k+=9){let q=[0,3,6].map(j=>mesh.p.slice(k+j,k+j+3));if(signs[fi])[q[1],q[2]]=[q[2],q[1]];let nn=V.cross(V.sub(q[1],q[0]),V.sub(q[2],q[0]));if(V.norm(nn)<1e-12)continue;nn=V.unit(nn);q.forEach(x=>{p.push(...x);n.push(...nn)})}});return{p,n};
}
function analysis(d,g){
 let mesh=bladeMesh(g),area=0;for(let i=0;i<mesh.p.length;i+=9){let a=mesh.p.slice(i,i+3),b=mesh.p.slice(i+3,i+6),c=mesh.p.slice(i+6,i+9);area+=V.norm(V.cross(V.sub(b,a),V.sub(c,a)))/2}
 return{sampled_blade_surface_area_mm2:area,rows:g.v.map((v,j)=>({span:v,beta_le:g.beta[j][0],beta_te:g.beta[j].at(-1),theta_le:g.theta[j][0]/R,theta_te:g.theta[j].at(-1)/R,meridional_length:g.m[j].at(-1),max_thickness:Math.max(...g.thickness[j])}))};
}
// Optional perfect-gas key of the compressible design point, mirror of hydraulics.validate_gas. Pump only; two closures.
function gasValidate(d){
 let g=d.gas,keys=['t01_k','cp_jkgk','gamma'];
 if(!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).length!==3||keys.some(k=>!(k in g)))throw Error('Incorrect gas fields: t01_k, cp_jkgk, gamma');
 for(let [k,lo,hi] of [['t01_k',100,2000],['cp_jkgk',100,20000],['gamma',1.01,1.7]])if(typeof g[k]!=='number'||!Number.isFinite(g[k])||g[k]<lo||g[k]>hi)throw Error('Invalid gas '+k+': '+lo+'..'+hi);
 if(d.machine!=='pump')throw Error('The gas model supports machine "pump" only; remove gas for a turbine.');
 if(!['pump_inlet_swirl','manual_swirl'].includes(d.design_point.closure))throw Error('The gas model supports the closures pump_inlet_swirl and manual_swirl only.');
}
const OPTIONAL_KEYS=['runner_cone','passage_regions','hub_solid','shroud_solid','gas','naca_clip','meta','output_layers'];
const OUTPUT_LAYERS_RULE='output_layers: 3..31 numbers from 0 to 1 in increasing order, spacing >= 0.001';
// Model properties, mirror of blade_core.validate_meta. Lengths count code points, as Python len does.
const META_LIMITS={description:500,designer:100,comment:2000};
function metaValidate(m){
 if(!m||typeof m!=='object'||Array.isArray(m)||!Object.keys(m).length||Object.keys(m).some(k=>!(k in META_LIMITS)))throw Error('meta: an object with 1..3 of the fields description, designer, comment');
 for(let k of Object.keys(m).sort()){let n=typeof m[k]==='string'?[...m[k]].length:0;if(n<1||n>META_LIMITS[k])throw Error('meta '+k+': text of 1..'+META_LIMITS[k]+' characters')}
 return m;
}
function outputLayersValidate(a){if(!Array.isArray(a)||a.length<3||a.length>31||a.some(x=>typeof x!=='number'||!Number.isFinite(x))||a[0]!==0||a.at(-1)!==1||a.some((x,i)=>i&&x-a[i-1]<.001))throw Error(OUTPUT_LAYERS_RULE)}
/* Area span, mirror of blade_core.area_span: hub-to-shroud fraction at which the annulus area from the hub is the
   fraction v of the whole, r linear on the straight hub-to-shroud line. Outside 0..1 the end tangents continue it. */
function areaSpan(rh,rs,v){if(v<0)return v*(rh+rs)/(2*rh);if(v>1)return 1+(v-1)*(rh+rs)/(2*rs);return v*(rh+rs)/(rh+Math.sqrt(rh*rh+v*(rs-rh)*(rh+rs)))}
/* Whole-design transforms, mirror of blade_core.transform (same rules and messages). Returns the new design;
   the caller normalizes and validates it. */
const TRANSFORMS=['scale','shift_z','flip_z','reverse_span','reverse_rotation','zero_mean_theta','stack_centroid'];
const ROTATION_POINT_KEYS=['speed_rpm','swirl_le_ms','swirl_te_ms','incidence_target_deg','deviation_target_deg'];
function zrLists(d){let out=[d.hub,d.shroud];if('runner_cone' in d)out.push(d.runner_cone.controls);
 if('passage_regions' in d)for(let end of ['inlet','outlet'])for(let w of ['hub','shroud'])out.push(d.passage_regions[end][w].controls);
 for(let k of ['hub_solid','shroud_solid'])if(k in d)out.push(...d[k].segments);return out}
const negate=x=>Array.isArray(x)?x.map(negate):0-x;
function centroidTheta(g,j){let t=g.thickness[j],m=g.m[j],th=g.theta[j],num=0,den=0;for(let i=1;i<t.length;i++){let w=.5*(t[i]+t[i-1])*(m[i]-m[i-1]);num+=w*.5*(th[i]+th[i-1]);den+=w}return num/den/R}
function transform(input,op,value){
 let d=clone(normalize(input));
 if(!TRANSFORMS.includes(op))throw Error('Transform must be one of: '+TRANSFORMS.join(', '));
 let takes=op==='scale'||op==='shift_z',has=value!==undefined&&value!==null;
 if(has&&!takes)throw Error('Transform '+op+' takes no value');
 let num=typeof value==='number'&&Number.isFinite(value);
 if(op==='scale'&&!(num&&value>=.01&&value<=100))throw Error('Scale factor: a number from 0.01 to 100');
 if(op==='shift_z'&&!(num&&Math.abs(value)<=10000))throw Error('Shift Z: a number from -10000 to 10000 mm');
 let m=d.manufacturing;
 if(op==='scale'){let mul=x=>Array.isArray(x)?x.map(mul):x*value;
  for(let pts of zrLists(d))pts.splice(0,pts.length,...mul(pts));
  for(let k of ['extensions','thickness'])d[k]=mul(d[k]);for(let sp of d.splitters)sp.thickness=mul(sp.thickness);
  m.te_cut.land_mm=mul(m.te_cut.land_mm);for(let k of ['fillets','endwalls','clearance'])for(let a of Object.keys(m[k]))m[k][a]*=value;
  if('runner_cone' in d)d.runner_cone.tangent_mm*=value;
  if('passage_regions' in d)for(let end of Object.values(d.passage_regions))for(let side of Object.values(end))side.tangent_mm*=value}
 else if(op==='shift_z'||op==='flip_z'){let z=op==='shift_z'?x=>x+value:x=>0-x;for(let pts of zrLists(d))for(let p of pts)p[0]=z(p[0])}
 else if(op==='reverse_span'){let flip=a=>a.slice().reverse().map(x=>1-x),rev=a=>a.slice().reverse();
  d.layers=flip(d.layers);if('output_layers' in d)d.output_layers=flip(d.output_layers);
  for(let k of ['beta','theta','side1','side2','thickness','stacking','naca_ratio'])d[k]=rev(d[k]);
  for(let sp of d.splitters)for(let k of ['beta','theta','thickness','le','te'])sp[k]=rev(sp[k]);
  for(let e of ['le','te']){d.cuts[e]=rev(d.cuts[e]);d.edges[e].ratio=rev(d.edges[e].ratio)}
  let tr=d.trim_profiles;tr.spans=flip(tr.spans);tr.le=rev(tr.le);tr.te=rev(tr.te);m.te_cut.land_mm=rev(m.te_cut.land_mm)}
 else if(op==='reverse_rotation'){for(let k of ['beta','theta','stacking'])d[k]=negate(d[k]);[d.side1,d.side2]=[negate(d.side2),negate(d.side1)];
  for(let sp of d.splitters){sp.beta=negate(sp.beta);sp.theta=negate(sp.theta);sp.angle_offset_deg=0-sp.angle_offset_deg;sp.pitch_fraction=1-sp.pitch_fraction}
  let other={side1:'side2',side2:'side1'};m.pressure_side=other[m.pressure_side];m.te_cut.cut_side=other[m.te_cut.cut_side];
  for(let k of ROTATION_POINT_KEYS)d.design_point[k]=0-d.design_point[k]}
 else if(op==='zero_mean_theta'){let th=sample(d).theta.flat(),mean=th.reduce((a,b)=>a+b,0)/th.length/R;d.stacking=d.stacking.map(x=>x-mean)}
 else{let L=d.layers.length,g=sample(d,0,L>2?d.layers.slice():[0,.5,1]),c=(L>2?d.layers.map((_,j)=>j):[0,2]).map(j=>centroidTheta(g,j));d.stacking=d.stacking.map((s,j)=>s-(c[j]-c[0]))}
 return d;
}
// The old runner_solid key held an estimated hub and shroud; it is refused, not dropped, so the design id never changes silently.
const RUNNER_SOLID_REFUSAL='Design key runner_solid is no longer supported: the tool does not estimate the hub and shroud solids. Remove runner_solid from the design, then turn on Hub solid (and Shroud solid) in the Meridional step.';
/* Optional runner cone, mirror of runner_cone.py: one Bezier in (z,r), mm. P0 = hub at u=1 (not stored),
   P1 = P0 + tangent_mm*T (unit hub tangent): G1 continuity only. controls = P2..Pn. Keep numbers equal to Python. */
const CONE={fields:['controls','enabled','tangent_mm','tip'],tips:['round','flat'],minTz:.5,gap:.5,screen:201,tol:1e-9};
const coneErr=msg=>Error('Runner cone: '+msg);
function coneHubEnd(d){
 let he=merEval(d.hub,d.meridional_types.hub),p0=he(1),t=he(1,true),n=V.norm(t);
 if(n<1e-9)throw coneErr('hub outlet tangent is undefined (repeated end points)');
 return{p0,t:V.mul(t,1/n)};
}
// Shroud outlet continuation from the wall end: the straight extension as make_envelope builds it
// (81 samples, last chord direction), or the outlet shroud side of present passage regions.
function coneShroudOutletPath(d){
 if('passage_regions' in d)return regionSample(d,'outlet','shroud');
 let se=merEval(d.shroud,d.meridional_types.shroud),s=lin(81).map(u=>se(u)),a=V.sub(s[80],s[79]);
 return[s[80],V.add(s[80],V.mul(a,d.extensions[1]/V.norm(a)))];
}
function coneShroudOutlet(d){return coneShroudOutletPath(d).at(-1)}
function conePoints(d,cone=d.runner_cone){let{p0,t}=coneHubEnd(d);return[p0,V.add(p0,V.mul(t,cone.tangent_mm)),...cone.controls.map(p=>p.slice())]}
function coneSample(d,n=121,cone=d.runner_cone,derivative=false){let p=conePoints(d,cone);return lin(n).map(u=>derivative?db(p,u):bez(p,u))}
function segDist(p,a,b){let ab=V.sub(b,a),l2=Math.max(V.dot(ab,ab),1e-30),t=Math.min(1,Math.max(0,(V.dot(p,ab)-V.dot(a,ab))/l2));return V.norm(V.sub(p,V.add(a,V.mul(ab,t))))}
function coneValidate(d){
 const c=d.runner_cone;
 if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).sort().join()!==CONE.fields.join())throw coneErr('fields must be exactly enabled, tangent_mm, controls, tip');
 if(typeof c.enabled!=='boolean')throw coneErr('enabled must be true or false');
 if(typeof c.tangent_mm!=='number'||!Number.isFinite(c.tangent_mm)||c.tangent_mm<.5||c.tangent_mm>1000)throw coneErr('tangent_mm must be a number in 0.5..1000 mm');
 const k=c.controls;
 if(!Array.isArray(k)||k.length<1||k.length>8||k.some(p=>!Array.isArray(p)||p.length!==2||p.some(x=>typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>10000)))throw coneErr('controls must be 1..8 finite [z,r] points with |coordinate| <= 10000 mm');
 if(!CONE.tips.includes(c.tip))throw coneErr('tip must be round or flat');
 let{p0,t}=coneHubEnd(d);
 if(Math.abs(t[0])<CONE.minTz)throw coneErr('the hub outlet must be axial or near-axial (|T_z| >= 0.5); this is a tool rule, not a physical law');
 let s=t[0]>0?1:-1,end=k.at(-1);
 if(c.tip==='round'){if(k.length<2||end[1]!==0||k.at(-2)[0]!==end[0])throw coneErr('a round tip needs 2+ controls, the last on the axis (r = 0) and the one before it at the same z')}
 else if(end[1]<.5||end[1]>p0[1]-.5)throw coneErr('a flat tip needs an end radius from 0.5 mm to the hub outlet radius minus 0.5 mm');
 let q=coneSample(d,CONE.screen,c);
 if(q.some((p,i)=>i&&s*(p[0]-q[i-1][0])<-CONE.tol))throw coneErr('the curve must advance monotonically along the axis in the hub outlet direction');
 if(q.some((p,i)=>i&&p[1]-q[i-1][1]>CONE.tol))throw coneErr('the radius must not increase along the cone (tool rule, not a physical law)');
 if(q.some(p=>p[1]<-CONE.tol))throw coneErr('the curve crosses the axis (r < 0)');
 let se=merEval(d.shroud,d.meridional_types.shroud),path=coneShroudOutletPath(d),sout=path.at(-1),poly=lin(CONE.screen).map(u=>se(u)).concat(path.slice(1)),gap=Infinity;
 for(let p of q)for(let i=1;i<poly.length;i++)gap=Math.min(gap,segDist(p,poly[i-1],poly[i]));
 if(gap<CONE.gap)throw coneErr('less than 0.5 mm from the shroud or its outlet extension');
 if(s*(sout[0]-q.at(-1)[0])<CONE.gap)throw coneErr('the cone end must lie at least 0.5 mm before the outlet plane z(sout)');
 return c;
}
// Start shape, same numbers as runner_cone.default: L = min(r0, 0.9*axial outlet extension), round tip.
function coneDefault(d){
 let{p0,t}=coneHubEnd(d);
 if(Math.abs(t[0])<CONE.minTz)throw coneErr('the hub outlet must be axial or near-axial (|T_z| >= 0.5); this is a tool rule, not a physical law');
 let s=t[0]>0?1:-1,L=Math.min(p0[1],.9*s*(coneShroudOutlet(d)[0]-p0[0])),z=p0[0]+s*L;
 return{enabled:true,tangent_mm:.35*L,controls:[[z,.45*p0[1]],[z,0]],tip:'round'};
}
/* Optional passage regions, mirror of passage_regions.py. Each side is one Bezier in (z,r), mm:
   P0 = wall end (not stored), P1 = P0 + s*tangent_mm*T (s = -1 inlet, +1 outlet): G1 only. controls = P2..Pn,
   the last one is the side end. Keep numbers and messages equal to Python. */
const REG={ends:['inlet','outlet'],walls:['hub','shroud'],sign:{inlet:-1,outlet:1},samples:81,gap:.5,minR:2,jac:1e-5,tol:1e-9};
const regErr=msg=>Error('Passage regions: '+msg);
const cross2=(a,b)=>a[0]*b[1]-a[1]*b[0];
function regionWallEnd(d,wall,end){
 let e=merEval(d[wall],d.meridional_types[wall]),u=end==='inlet'?0:1,p0=e(u),t=e(u,true),n=V.norm(t);
 if(n<1e-9)throw regErr(end+' '+wall+' side: the wall end tangent is undefined (repeated end points)');
 return{p0,t:V.mul(t,1/n)};
}
function regionPoints(d,end,wall,g=d.passage_regions){let side=g[end][wall],{p0,t}=regionWallEnd(d,wall,end);return[p0,V.add(p0,V.mul(t,REG.sign[end]*side.tangent_mm)),...side.controls.map(p=>p.slice())]}
function regionSample(d,end,wall,n=REG.samples,g=d.passage_regions,derivative=false){let p=regionPoints(d,end,wall,g);return lin(n).map(u=>derivative?db(p,u):bez(p,u))}
// Closed profile in the order of passage_regions.profile; repeated points removed.
function regionsProfile(d,g=d.passage_regions){
 let w={};for(let k of REG.walls){let e=merEval(d[k],d.meridional_types[k]);w[k]=lin(81).map(u=>e(u))}
 let q=(e,k)=>regionSample(d,e,k,REG.samples,g);
 let p=[...q('inlet','hub').reverse(),...w.hub,...q('outlet','hub'),...q('outlet','shroud').reverse(),...w.shroud.reverse(),...q('inlet','shroud')];
 p=p.filter((a,i)=>i===0||a[0]!==p[i-1][0]||a[1]!==p[i-1][1]);
 if(p.at(-1)[0]===p[0][0]&&p.at(-1)[1]===p[0][1])p.pop();
 return p;
}
function regionsSelfIntersect(p){
 const n=p.length;
 for(let i=0;i<n;i++){let a=p[i],b=p[(i+1)%n],ab=V.sub(b,a);
  for(let j=i+2;j<n;j++){if(i===0&&j===n-1)continue;let c=p[j],e=p[(j+1)%n],ce=V.sub(e,c);
   let o1=cross2(ab,V.sub(c,a)),o2=cross2(ab,V.sub(e,a)),o3=cross2(ce,V.sub(a,c)),o4=cross2(ce,V.sub(b,c));
   if(o1*o2<0&&o3*o4<0)return true}}
 return false;
}
function regionsValidate(d){
 const g=d.passage_regions,isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o),num=x=>typeof x==='number'&&Number.isFinite(x);
 if(!isObj(g)||Object.keys(g).sort().join()!=='inlet,outlet')throw regErr('fields must be exactly inlet and outlet');
 for(let end of REG.ends){
  if(!isObj(g[end])||Object.keys(g[end]).sort().join()!=='hub,shroud')throw regErr(end+': fields must be exactly hub and shroud');
  for(let wall of REG.walls){
   let side=g[end][wall],where=end+' '+wall+' side: ';
   if(!isObj(side)||Object.keys(side).sort().join()!=='controls,tangent_mm')throw regErr(where+'fields must be exactly tangent_mm and controls');
   let c=side.controls;
   if(!Array.isArray(c)||c.length<1||c.length>8||c.some(p=>!Array.isArray(p)||p.length!==2)||c.some(p=>p.some(x=>!num(x)||Math.abs(x)>10000)))throw regErr(where+'controls must be 1..8 finite [z,r] points with |coordinate| <= 10000 mm');
   if(Math.min(...c.map(p=>p[1]))<REG.minR)throw regErr(where+'control radii must be at least 2 mm (same limit as hub and shroud points)');
   if(!num(side.tangent_mm)||side.tangent_mm<.5||side.tangent_mm>3000)throw regErr(where+'tangent_mm must be a number in 0.5..3000 mm');
  }
 }
 for(let end of REG.ends){
  let s=REG.sign[end],q={};
  for(let wall of REG.walls){
   let{p0,t}=regionWallEnd(d,wall,end),where=end+' '+wall+' side: ',st=V.mul(t,s);q[wall]=regionSample(d,end,wall);
   let x=q[wall].map(p=>V.dot(V.sub(p,p0),st));
   if(x.some((v,i)=>i&&v-x[i-1]<-REG.tol))throw regErr(where+'the side must advance away from the wall end along the end tangent; this is a tool rule, not a physical law');
   if(Math.min(...q[wall].map(p=>p[1]))<REG.minR-REG.tol)throw regErr(where+'the side must keep r >= 2 mm (axis guard, tool rule)');
  }
  if(q.hub.some((h,i)=>V.norm(V.sub(q.shroud[i],h))<REG.gap))throw regErr(end+': hub and shroud sides come closer than 0.5 mm');
  // Fold screen as for the walls: the blend (1-v)H+vS keeps the sign of the wall map at the joint.
  let u=end==='inlet'?0:1,he=merEval(d.hub,d.meridional_types.hub),se=merEval(d.shroud,d.meridional_types.shroud);
  let ref=cross2(V.mul(V.add(he(u,true),se(u,true)),.5),V.sub(se(u),he(u))),sg=Math.sign(ref);
  let dq={};for(let k of REG.walls)dq[k]=regionSample(d,end,k,REG.samples,g,true).map(p=>V.mul(p,s));
  let ok=Math.abs(ref)>REG.jac;
  for(let v of lin(17))for(let i=0;ok&&i<REG.samples;i++){let a=dq.hub[i].map((x,k)=>(1-v)*x+v*dq.shroud[i][k]);if(!(sg*cross2(a,V.sub(q.shroud[i],q.hub[i]))>REG.jac))ok=false}
  if(!ok)throw regErr(end+': the region map folds or degenerates');
 }
 if(regionsSelfIntersect(regionsProfile(d)))throw regErr('the closed meridional profile intersects itself');
 return g;
}
// Start shape, same numbers as passage_regions.default: straight sides on the end tangents, end at the extension length.
function regionsDefault(d){
 let out={};
 REG.ends.forEach((end,i)=>{let ext=d.extensions[i];out[end]={};for(let wall of REG.walls){let{p0,t}=regionWallEnd(d,wall,end);out[end][wall]={tangent_mm:.5*ext,controls:[V.add(p0,V.mul(t,REG.sign[end]*ext))]}}});
 return out;
}
/* Optional hub solid and shroud solid, mirror of wall_solids.py. The user designs them; the tool never estimates them.
   Key {enabled, inlet_t, outlet_t, segments}. Wall path W(t): t in [-1,0) inlet side at s=-t, [0,1] the wall at u=t,
   (1,2] outlet side at s=t-1 (side = regions Bezier, else the straight extension). Closed profile = W(inlet_t..outlet_t)
   + a Bezier chain from W(outlet_t) back to W(inlet_t). An enabled cone sets the hub outlet anchor to 1.
   Keep numbers and messages equal to Python (tests/solid_parity.js). */
const WS={keys:['hub_solid','shroud_solid'],fields:'enabled,inlet_t,outlet_t,segments',wall:{hub_solid:'hub',shroud_solid:'shroud'},body:{hub_solid:'Hub solid',shroud_solid:'Shroud solid'},side:{hub:'hub',shroud:'outer'},
 pathSamples:81,chainSamples:41,coneSamples:121,minR:.5,maxCoord:10000,thickness:5,boreFraction:.3,tol:1e-9,maxSegments:24,maxPoints:8};
const SHROUD_START_REFUSAL='Shroud solid: no start shape fits this shroud curve (the constant-thickness ring folds); use a smoother shroud curve or load a design with your own shroud_solid points';
const HUB_SOLID_REFUSAL='Solid export needs a hub solid. Turn on Hub solid in the Meridional step and set its control points. The tool does not estimate the hub shape.';
const wsErr=(key,msg)=>Error(WS.body[key]+': '+msg),div=(v,s)=>v.map(x=>x/s),wsNum=x=>typeof x==='number'&&Number.isFinite(x);
const wsConeOn=d=>!!(d.runner_cone&&d.runner_cone.enabled);
function wsStraightEnd(d,end,wall){let e=merEval(d[wall],d.meridional_types[wall]),s=lin(81).map(u=>e(u));
 if(end==='inlet'){let t=V.sub(s[1],s[0]);return[s[0],V.sub(s[0],V.mul(div(t,V.norm(t)),d.extensions[0]))]}
 let t=V.sub(s[80],s[79]);return[s[80],V.add(s[80],V.mul(div(t,V.norm(t)),d.extensions[1]))]}
function wsSide(d,end,wall,s,der){
 if('passage_regions' in d){let p=regionPoints(d,end,wall);return s.map(x=>der?db(p,x):bez(p,x))}
 let [a,b]=wsStraightEnd(d,end,wall),ab=V.sub(b,a);return s.map(x=>der?ab.slice():V.add(a,V.mul(ab,x)))}
function wsEval(d,wall,piece,ts,der=false){
 if(piece==='inlet'){let o=wsSide(d,'inlet',wall,ts.map(t=>-t),der);return der?o.map(p=>V.mul(p,-1)):o}
 if(piece==='outlet')return wsSide(d,'outlet',wall,ts.map(t=>t-1),der);
 let e=merEval(d[wall],d.meridional_types[wall]);return ts.map(t=>e(t,der))}
const wsPiece=t=>t<0?'inlet':t<=1?'wall':'outlet';
function solidPathPoint(d,wall,t){return wsEval(d,wall,wsPiece(t),[t])[0]}
// Path samples from t0 to t1, n per piece part, joints not repeated; with tangents also unit tangents (increasing t).
function solidPathSamples(d,wall,t0,t1,n=WS.pathSamples,tangents=false){let P=[],T=[];
 for(let [piece,a,b] of [['inlet',-1,0],['wall',0,1],['outlet',1,2]]){let lo=Math.max(t0,a),hi=Math.min(t1,b);if(hi-lo<=WS.tol)continue;
  let ts=lin(n,lo,hi);ts[n-1]=hi;let p=wsEval(d,wall,piece,ts),tg=tangents?wsEval(d,wall,piece,ts,true):null;
  if(P.length){p=p.slice(1);if(tg)tg=tg.slice(1)}P.push(...p);if(tg)T.push(...tg)}
 return tangents?{P,T:T.map(v=>div(v,Math.max(V.norm(v),1e-30)))}:P}
// Used anchors [inlet_t, outlet_t]: an enabled cone owns the hub outlet, so the hub chain then starts at W(1).
function solidAnchors(d,key){let g=d[key];return[+g.inlet_t,WS.wall[key]==='hub'&&wsConeOn(d)?1:+g.outlet_t]}
function wsAwaySign(d,wall){let mt=d.meridional_types,h=merEval(d.hub,mt.hub)(.5),s=merEval(d.shroud,mt.shroud)(.5),t=merEval(d[wall],mt[wall])(.5,true);
 return V.dot([-t[1],t[0]],wall==='hub'?V.sub(h,s):V.sub(s,h))>0?1:-1}
const wsNormal=(T,sg)=>[sg*-T[1],sg*T[0]];
function solidSegmentControls(d,key){let g=d[key],wall=WS.wall[key],[ti,to]=solidAnchors(d,key),start=solidPathPoint(d,wall,to),end=solidPathPoint(d,wall,ti),out=[];
 g.segments.forEach((seg,k)=>{let cp=[start,...seg.map(p=>[+p[0],+p[1]]),...(k===g.segments.length-1?[end]:[])];out.push(cp);start=cp.at(-1)});return out}
const wsDedupe=p=>p.filter((a,i)=>i===0||a[0]!==p[i-1][0]||a[1]!==p[i-1][1]);
const wsUnclose=p=>{let l=p.at(-1);if(p.length>1&&l[0]===p[0][0]&&l[1]===p[0][1])p.pop();return p};
function solidChainSamples(d,key,n=WS.chainSamples){let u=lin(n);return wsDedupe(solidSegmentControls(d,key).flatMap(cp=>u.map(x=>bez(cp,x))))}
function solidProfile(d,key){let [ti,to]=solidAnchors(d,key);return wsUnclose(wsDedupe([...solidPathSamples(d,WS.wall[key],ti,to),...solidChainSamples(d,key).slice(1)]))}
// Flow passage polygon: hub path (or hub wall + cone + axis + outlet plane), shroud path back.
function solidPassagePolygon(d){let sout=solidPathPoint(d,'shroud',2),hub;
 if(wsConeOn(d)){let q=coneSample(d,WS.coneSamples);hub=[...solidPathSamples(d,'hub',-1,1),...q.slice(1)];if(d.runner_cone.tip==='flat')hub.push([q.at(-1)[0],0]);hub.push([sout[0],0])}
 else hub=solidPathSamples(d,'hub',-1,2);
 return wsUnclose(wsDedupe([...hub,...solidPathSamples(d,'shroud',-1,2).reverse()]))}
function wsEdgesCross(a0,a1,b0,b1){for(let i=0;i<a0.length;i++){let p=a0[i],q=a1[i],dz=q[0]-p[0],dr=q[1]-p[1];
 for(let j=0;j<b0.length;j++){let c=b0[j],e=b1[j],ez=e[0]-c[0],er=e[1]-c[1];
  let o1=dz*(c[1]-p[1])-dr*(c[0]-p[0]),o2=dz*(e[1]-p[1])-dr*(e[0]-p[0]),o3=ez*(p[1]-c[1])-er*(p[0]-c[0]),o4=ez*(q[1]-c[1])-er*(q[0]-c[0]);
  if(o1*o2<0&&o3*o4<0)return true}}return false}
const wsClosed=p=>[p,p.map((_,i)=>p[(i+1)%p.length])],wsOpen=p=>[p.slice(0,-1),p.slice(1)];
function wsInside(pts,poly){return pts.some(([x,y])=>{let c=0;for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length];if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))c++}return c%2===1})}
function wsStructure(g,key){
 if(!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).sort().join()!==WS.fields)throw wsErr(key,'fields must be exactly enabled, inlet_t, outlet_t, segments');
 if(typeof g.enabled!=='boolean')throw wsErr(key,'enabled must be true or false');
 if(!wsNum(g.inlet_t)||g.inlet_t<-1||g.inlet_t>0)throw wsErr(key,'inlet_t must be a number in -1..0 (-1 = inlet region end, 0 = wall inlet end)');
 if(!wsNum(g.outlet_t)||g.outlet_t<1||g.outlet_t>2)throw wsErr(key,'outlet_t must be a number in 1..2 (1 = wall outlet end, 2 = outlet region end)');
 let s=g.segments,ok=Array.isArray(s)&&s.length>=2&&s.length<=WS.maxSegments&&s.every(Array.isArray);
 if(ok)ok=s.slice(0,-1).every(q=>q.length>=1&&q.length<=8)&&s.at(-1).length<=7&&s.every(q=>q.every(p=>Array.isArray(p)&&p.length===2));
 if(!ok)throw wsErr(key,'segments must be 2..24 lists of [z,r] points; each segment but the last has 1..8 points and ends at its corner; the last has 0..7 points and ends at the inlet anchor');
 if(s.some(q=>q.some(p=>p.some(x=>!wsNum(x)||Math.abs(x)>WS.maxCoord))))throw wsErr(key,'coordinates must be finite numbers with |value| <= 10000 mm');
 return g}
function wsCheckShape(v,key){let wall=WS.wall[key],prof=solidProfile(v,key);
 if(Math.min(...prof.map(p=>p[1]))<WS.minR-WS.tol)throw wsErr(key,'the profile must keep r >= 0.5 mm (open shaft bore; tool rule)');
 if(regionsSelfIntersect(prof))throw wsErr(key,'the profile intersects itself');
 let C=solidChainSamples(v,key),pas=solidPassagePolygon(v);
 if(wsEdgesCross(...wsOpen(C),...wsClosed(pas))||wsInside(C.slice(1,-1),pas))throw wsErr(key,'the profile enters the flow passage; keep its points on the '+WS.side[wall]+' side of the '+wall+' wall');
 return prof}
// Check one key (walls, regions and cone already checked); both views of an enabled cone. A disabled key gets only
// the structure checks, so a wall edit is not blocked by a stored profile that is off; switching it on checks the shape.
function solidValidate(d,key){let g=wsStructure(d[key],key),other=WS.keys[1-WS.keys.indexOf(key)],oth=null;
 if(!g.enabled)return g;
 if(other in d)try{oth=wsStructure(d[other],other)}catch(e){oth=null}
 if(oth&&!oth.enabled)oth=null;   // a disabled profile cannot overlap
 let views=wsConeOn(d)?[d,{...d,runner_cone:{...d.runner_cone,enabled:false}}]:[d];
 for(let v0 of views){let v={...v0,[key]:g},prof=wsCheckShape(v,key);if(!oth)continue;v[other]=oth;let po;
  try{po=wsCheckShape(v,other)}catch(e){continue}
  if(wsEdgesCross(...wsClosed(prof),...wsClosed(po))||wsInside(prof,po)||wsInside(po,prof))throw Error('Hub solid and shroud solid overlap')}
 return g}
function wsHubDefault(d){let cone=wsConeOn(d),tOut=cone?1:2,{P,T}=solidPathSamples(d,'hub',-1,tOut,WS.pathSamples,true),sg=wsAwaySign(d,'hub'),N=T.map(t=>wsNormal(t,sg)),th=WS.thickness,rb=WS.boreFraction*Math.min(...P.map(p=>p[1]));
 // Outer end = larger r (back plate); with the cone the hub outlet is the inner end.
 let outerOut=cone?false:P.at(-1)[1]>=P[0][1],i=outerOut?P.length-1:0,j=outerOut?0:P.length-1,C=V.add(P[i],V.mul(N[i],th)),s=C[0]>=P[j][0]?1:-1;
 // Back face = plane z = C_z; a wall that bulges past it moves the face to keep th behind the farthest wall point.
 if(Math.max(...P.map(p=>s*(p[0]-C[0])))>WS.tol)C=[s*Math.max(...P.map((p,k)=>s*(p[0]+th*N[k][0]))),C[1]];
 let corners=outerOut?[C,[C[0],rb],[P[0][0],rb]]:[[P.at(-1)[0],rb],[C[0],rb],C],segs=[],prev=P.at(-1);
 for(let c of corners)if(V.norm(V.sub(c,prev))>WS.tol){segs.push([[c[0],c[1]]]);prev=c}
 segs.push([]);return{enabled:true,inlet_t:-1,outlet_t:tOut,segments:segs}}
// Nodes on the shroud path: piece ends and midpoints, and the corners of a linear wall (miter normal).
function wsShroudNodes(d){let sg=wsAwaySign(d,'shroud'),w=d.shroud,corners=[];
 if(d.meridional_types.shroud==='linear')for(let k=1;k<w.length-1;k++)corners.push(k/(w.length-1));
 let ts=[...new Set([-1,-.5,0,.5,1,1.5,2,...corners])].sort((a,b)=>a-b);ts=ts.filter((t,k)=>k===0||t-ts[k-1]>WS.tol);
 return ts.map(t=>{let W=solidPathPoint(d,'shroud',t),T,N;
  if(corners.some(c=>Math.abs(t-c)<=WS.tol)){let k=Math.round(t*(w.length-1)),a=V.sub(w[k],w[k-1]),b=V.sub(w[k+1],w[k]),t1=div(a,V.norm(a)),t2=div(b,V.norm(b)),s=V.add(wsNormal(t1,sg),wsNormal(t2,sg)),m=V.add(t1,t2);
   N=div(V.mul(s,2),Math.max(V.dot(s,s),1e-30));T=div(m,Math.max(V.norm(m),1e-30))}
  else{T=wsEval(d,'shroud',wsPiece(t),[t],true)[0];T=div(T,Math.max(V.norm(T),1e-30));N=wsNormal(T,sg)}
  return{t,W,T,N}})}
function wsShroudDefault(d){let nodes=wsShroudNodes(d).reverse(),O=nodes.map(n=>V.add(n.W,V.mul(n.N,WS.thickness))),segs=[[O[0].slice()]];
 for(let k=1;k<nodes.length;k++){let Oa=O[k-1],Ob=O[k],Ta=nodes[k-1].T,Tb=nodes[k].T;
  if(V.dot(V.sub(Ob,Oa),V.sub(nodes[k].W,nodes[k-1].W))<=0)throw Error(SHROUD_START_REFUSAL);
  let L=V.norm(V.sub(Ob,Oa));segs.push([V.sub(Oa,div(V.mul(Ta,L),3)),V.add(Ob,div(V.mul(Tb,L),3)),Ob.slice()])}
 segs.push([]);return{enabled:true,inlet_t:-1,outlet_t:2,segments:segs}}
// Start shape, same rule as wall_solids.default: a geometric start, not a recommendation.
function solidDefault(data,wall){if(wall!=='hub'&&wall!=='shroud')throw Error("wall must be 'hub' or 'shroud'");
 let d={...data},key=wall+'_solid';for(let k of WS.keys)delete d[k];
 if(wall==='hub'){let g=wsHubDefault(d);solidValidate({...d,[key]:g},key);return g}
 let g=wsShroudDefault(d);try{solidValidate({...d,[key]:g},key)}catch(e){throw Error(SHROUD_START_REFUSAL)}return g}
// Nearest path parameter in [lo,hi] to a point (anchor drag): 241 samples, then a local refinement.
function solidPathNearest(d,wall,p,lo,hi){let best=lo,bd=Infinity,f=t=>{let q=solidPathPoint(d,wall,t);return Math.hypot(q[0]-p[0],q[1]-p[1])};
 for(let t of lin(241,lo,hi)){let e=f(t);if(e<bd){bd=e;best=t}}
 let h=(hi-lo)/240;for(let k=0;k<30;k++){h/=2;for(let t of [best-h,best+h])if(t>=lo&&t<=hi){let e=f(t);if(e<bd){bd=e;best=t}}}return best}
root.BladeGeometry={V,R,areaSpan,transform,TRANSFORMS,metaValidate,META_LIMITS,clone,lerp,lin,interp,span,bez,db,evaluator,merEval,gradient,normalize,definition,sample,validate,gridTriangles,bladeMesh,surfaceGrids,analysis,coneHubEnd,conePoints,coneSample,coneValidate,gasValidate,coneDefault,regionWallEnd,regionPoints,regionSample,regionsValidate,regionsDefault,
 WS,HUB_SOLID_REFUSAL,SHROUD_START_REFUSAL,RUNNER_SOLID_REFUSAL,solidValidate,solidDefault,solidProfile,solidChainSamples,solidSegmentControls,solidAnchors,solidPathPoint,solidPathSamples,solidPassagePolygon,solidPathNearest};
if(typeof module!=='undefined')module.exports=root.BladeGeometry;
})(typeof window!=='undefined'?window:globalThis);
