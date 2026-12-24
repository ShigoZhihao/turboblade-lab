// Node test of the plot axes and graph metrics in web/metrics.js. No packages. Run: node tests/metrics.js
const path=require('path'),assert=require('assert');
require(path.join(__dirname,'..','web','presets.js'));
const B=require(path.join(__dirname,'..','web','geometry.js'));
const HY=require(path.join(__dirname,'..','web','hydraulics.js'));
const M=require(path.join(__dirname,'..','web','metrics.js'));
const R=Math.PI/180;let failed=0;
function test(name,fn){try{fn();console.log('PASS '+name)}catch(e){failed++;console.log('FAIL '+name+': '+e.message)}}
const near=(a,b,tol,what)=>assert.ok(Math.abs(a-b)<=tol,(what||'value')+' '+a+' differs from '+b+' by more than '+tol);
const lin=(n,a=0,b=1)=>Array.from({length:n},(_,i)=>a+(b-a)*i/(n-1));

// A sample object from plain arrays: one layer, meridional points [z, r], theta in rad.
function oneLayer(mer,theta){let m=[0];for(let i=1;i<mer.length;i++)m.push(m[i-1]+Math.hypot(mer[i][0]-mer[i-1][0],mer[i][1]-mer[i-1][1]));
 let beta=theta.map((_,i)=>{let lo=Math.max(0,i-1),hi=Math.min(theta.length-1,i+1);return Math.atan(mer[i][1]*(theta[hi]-theta[lo])/(m[hi]-m[lo]))/R});
 return{u:lin(mer.length),v:[0],meridional:[mer],theta:[theta],beta:[beta],m:[m]}}

test('meridional curvature of a circular arc is 1/R',()=>{
 const Rc=37.5,pts=lin(41,0,1.2).map(a=>[10+Rc*Math.cos(a),60+Rc*Math.sin(a)]);
 for(const k of M.curvature(pts))near(k,1/Rc,1e-9/Rc,'curvature')});

test('blade-to-blade curvature of a circular arc on a cylinder is 1/Rc',()=>{
 const R0=80,Rc=45,phi=lin(201,0,.8),g=oneLayer(phi.map(f=>[Rc*Math.sin(f),R0]),phi.map(f=>Rc*(1-Math.cos(f))/R0));
 g.beta=[phi.map(f=>f/R)];// exact camber angle of the arc
 const k=M.b2bCurvature(g,0);for(let i=1;i<k.length-1;i++)near(k[i],1/Rc,1e-5/Rc,'curvature at '+i)});

test('helix blade: beta constant, blade-to-blade curvature and lean zero (geometry.js sample)',()=>{
 const d=JSON.parse(JSON.stringify(PRESETS.axial_fan));
 d.hub=[[0,112.5],[25,112.5],[50,112.5]];d.shroud=[[0,250],[25,250],[50,250]];d.mode='theta';
 d.theta=d.layers.map(()=>d.stations.map(s=>-40*s));d.stacking=d.layers.map(()=>0);d.manufacturing.clearance={hub_mm:0,shroud_mm:0};
 const g=B.sample(d,0,[0,.5,1]),L=lean(g);
 g.v.forEach((v,j)=>{const r=g.meridional[j][0][1],expect=Math.atan(r*(-40*R)/50)/R;
  for(const b of g.beta[j])near(b,expect,1e-9,'beta at r='+r);
  for(const k of M.b2bCurvature(g,j))near(k,0,1e-9,'b2b curvature');
  for(const x of L[j])near(x,0,1e-9,'lean');
  M.axisValues(g,j,'percent_camber').forEach((p,i)=>near(p,100*g.u[i],1e-2,'% camber (polygon length of the helix, chord error)'))})});
function lean(g){return M.lean(g)}

test('lean of a radial blade with theta = k (r - r0) is atan(r k)',()=>{
 const k=.004,rs=lin(11,50,100),u=lin(5);
 const g={u,v:lin(11),meridional:rs.map(r=>u.map(x=>[20+30*x,r])),theta:rs.map(r=>u.map(()=>k*(r-50)))};
 M.lean(g).forEach((row,j)=>row.forEach(x=>near(x,Math.atan(rs[j]*k)/R,1e-9,'lean')))});

test('maximum diameter of a cylinder layer is 2 r',()=>{
 const d=JSON.parse(JSON.stringify(PRESETS.axial_fan));d.manufacturing.clearance={hub_mm:0,shroud_mm:0};
 const g=B.sample(d,0,[0,.25,.5,.75,1]),gr=M.graph(g,'max_diameter');
 gr.series[0].data.forEach(([s,D],j)=>{near(s,100*g.v[j],1e-12,'span');near(D,2*(112.5+(250-112.5)*g.v[j]),1e-9,'diameter')})});

test('axes: u, % M and % M-prime end at 0 and 100; Z and R are the meridional coordinates',()=>{
 const g=B.sample(PRESETS.radial_pump,0,[0,.5,1]);
 for(const a of ['u','percent_m','percent_mp','percent_camber']){const x=M.axisValues(g,1,a);near(x[0],0,1e-12,a+' start');near(x.at(-1),100,1e-9,a+' end')}
 assert.deepStrictEqual(M.axisValues(g,1,'z'),g.meridional[1].map(p=>p[0]));assert.deepStrictEqual(M.axisValues(g,1,'r'),g.meridional[1].map(p=>p[1]));
 near(M.axisAt(g,1,'m',g.u[7]),g.m[1][7],1e-12,'axisAt m');assert.throws(()=>M.axisValues(g,1,'q'),/axis must be one of/)});

// The page samples the trimmed blade on the five fixed spans and the layers (selectedSample).
function pageSample(d){return B.sample(d,0,[...new Set([0,.25,.5,.75,1,...d.layers])].sort((a,b)=>a-b))}
for(const name of ['radial_pump','axial_fan'])test(name+': every quantity and axis gives finite, non-empty curves; CSV rows = points',()=>{
 const d=PRESETS[name],g=pageSample(d);
 for(const q of M.GRAPH)for(const a of (q.kind==='chord'?M.AXES:['u'])){
  const gr=M.graph(g,q.id,a,d.layers,{blade_count:d.blade_count,area:HY.areaAlongM(d)});assert.ok(gr.series.length>0,q.id+' has no series');
  for(const s of gr.series){assert.ok(s.data.length>=2,q.id+'/'+a+' curve has '+s.data.length+' points');
   for(const p of s.data)assert.ok(Number.isFinite(p[0])&&Number.isFinite(p[1]),q.id+'/'+a+' point '+p)}
  const rows=gr.series.flatMap((s,k)=>s.data.map(([x,y])=>({series:'s'+k,x,y}))),csv=M.toCSV(rows,gr.xlabel,gr.ylabel);
  assert.strictEqual(csv.trim().split('\n').length-1,rows.length,'CSV rows')}
 const L=M.lean(g);assert.ok(L.flat().every(Number.isFinite),'lean grid finite')});

test('CSV quotes text with commas and quotes',()=>{
 const t=M.toCSV([{series:'50% span, "main"',x:1,y:-2.5}],'M [mm]','Beta [deg]');
 assert.strictEqual(t,'series,M [mm],Beta [deg]\n"50% span, ""main""",1,-2.5\n')});

// Angle and thickness views: side angles, thickness types, NACA clip, and the three-position angle edit.
const H=require(path.join(__dirname,'..','web','hydraulics.js'));
// A straight cylindrical blade: constant radius on every layer, theta linear in z, constant thickness.
function straightBlade(thicknessMode){
 const d=JSON.parse(JSON.stringify(PRESETS.axial_fan));
 d.hub=[[0,112.5],[25,112.5],[50,112.5]];d.shroud=[[0,250],[25,250],[50,250]];d.mode='theta';d.thickness_mode=thicknessMode;
 d.theta=d.layers.map(()=>d.stations.map(s=>-40*s));d.stacking=d.layers.map(()=>0);d.thickness=d.layers.map(()=>d.stations.map(()=>3));
 d.manufacturing.clearance={hub_mm:0,shroud_mm:0};return d}
test('straight cylindrical blade, constant thickness: side 1 and side 2 angles equal the camber angle (tangential thickness: 1e-9 deg)',()=>{
 const g=B.sample(straightBlade('tangential'),0,[0,.5,1]);
 g.v.forEach((v,j)=>{const s=M.sideAngles(g,j);for(let i=0;i<g.u.length;i++){near(s.side1[i],g.beta[j][i],1e-9,'side 1');near(s.side2[i],g.beta[j][i],1e-9,'side 2')}})});
test('straight cylindrical blade, constant thickness, 3D normal offset: side angles within 0.05 deg of the camber angle',()=>{
 const g=B.sample(straightBlade('normal3d'),0,[0,.5,1]);let worst=0;
 g.v.forEach((v,j)=>{const s=M.sideAngles(g,j);for(let i=0;i<g.u.length;i++)worst=Math.max(worst,Math.abs(s.side1[i]-g.beta[j][i]),Math.abs(s.side2[i]-g.beta[j][i]))});
 console.log('  worst side-angle difference, normal3d: '+worst.toExponential(2)+' deg');assert.ok(worst<.05,'difference '+worst)});
test('side angles of a beta-mode preset are finite and side 1 / side 2 bracket the camber theta',()=>{
 const g=pageSample(PRESETS.radial_pump),j=1,s=M.sideAngles(g,j);
 for(const k of ['side1','side2']){assert.strictEqual(s[k].length,g.u.length);assert.ok(s[k].every(Number.isFinite))}
 g.minus[j].forEach((p,i)=>{const t1=Math.atan2(p[1],p[0]),t2=Math.atan2(g.plus[j][i][1],g.plus[j][i][0]),w=Math.atan2(Math.sin(t2-t1),Math.cos(t2-t1));assert.ok(w>0,'side 2 is the higher-theta side at '+i)})});
test('thickness types: tangential-mode blade has arc t between the sides; normal to meanline is t cos(beta)',()=>{
 const t=3,g=B.sample(straightBlade('tangential'),0,[0,.5,1]);
 g.v.forEach((v,j)=>{const r=g.meridional[j][3][1],tan=M.thicknessOf(g,j,'tangential'),full=M.thicknessOf(g,j,'full'),nm=M.thicknessOf(g,j,'normal_meanline'),nc=M.thicknessOf(g,j,'normal_camber');
  for(let i=1;i<g.u.length-1;i++){const rr=g.meridional[j][i][1],b=g.beta[j][i]*R;
   near(tan[i],t,1e-9,'tangential arc');near(full[i],t,1e-9,'full');
   // the side points lie t apart along theta, so the normal to the meanline is t cos(beta) and the 3D camber normal gives the same
   near(nm[i],t*Math.cos(b),1e-3,'normal to meanline');near(nc[i],nm[i],2e-3,'normal to camber')}});
 assert.throws(()=>M.thicknessOf(g,0,'x'),/thickness type must be one of/)});
test('normal3d thickness: full, normal to camber and normal to meanline all equal the design thickness',()=>{
 const d=straightBlade('normal3d'),g=B.sample(d,0,[0,.5,1]);
 g.v.forEach((v,j)=>{for(const type of ['full','normal_camber','normal_meanline']){const x=M.thicknessOf(g,j,type);for(let i=1;i<x.length-1;i++)near(x[i],3,2e-3,type)}})});
test('NACA clip: absent equals 1; clip below 1 leaves a finite trailing edge thickness; bad values are refused',()=>{
 const d=JSON.parse(JSON.stringify(PRESETS.axial_fan));d.thickness_law='naca4';
 const a=B.sample(d,0,[0,.5,1]),one=Object.assign(JSON.parse(JSON.stringify(d)),{naca_clip:1}),b=B.sample(one,0,[0,.5,1]);
 assert.deepStrictEqual(a.thickness,b.thickness);
 const c=Object.assign(JSON.parse(JSON.stringify(d)),{naca_clip:.8}),h=B.sample(c,0,[0,.5,1]);B.validate(B.normalize(c));
 a.thickness.forEach((row,j)=>{assert.ok(h.thickness[j].at(-1)>row.at(-1)+1e-6,'TE is thicker with clip');near(h.thickness[j][0],row[0],1e-9,'LE unchanged')});
 for(const bad of [.4,1.2,'1',null])assert.throws(()=>B.validate(Object.assign(JSON.parse(JSON.stringify(d)),{naca_clip:bad})),/NACA clip|Range/)});
test('angle edit: LE beta +2 deg changes the design value by exactly +2 and the triangle metal angle by +2; input and other values stay',()=>{
 const d=JSON.parse(JSON.stringify(PRESETS.francis_turbine)),before=JSON.stringify(d),layer=2,v0=d.beta[layer][0];
 const e=M.editAngles(d,{key:'beta',layer,le:v0+2});
 assert.strictEqual(JSON.stringify(d),before,'input is not changed');B.validate(B.normalize(e));
 near(e.beta[layer][0]-v0,2,1e-12,'design value');
 e.beta.forEach((row,j)=>row.forEach((x,i)=>{if(!(j===layer&&i===0))assert.strictEqual(x,d.beta[j][i],'beta '+j+','+i)}));
 for(const k of ['theta','thickness','side1','side2'])assert.deepStrictEqual(e[k],d[k]);
 const f0=H.calculate(d),f1=H.calculate(e);
 near(f1.layers[layer].le.metal_beta_meridional_deg-f0.layers[layer].le.metal_beta_meridional_deg,2,1e-9,'triangle metal angle');
 near(f1.layers[layer].te.metal_beta_meridional_deg,f0.layers[layer].te.metal_beta_meridional_deg,1e-12,'TE metal angle unchanged')});
test('angle edit: middle and TE positions, the middle station choice, and the refusals',()=>{
 const d=JSON.parse(JSON.stringify(PRESETS.radial_pump)),p=M.anglePositions(d.stations,d.beta[1]);
 assert.strictEqual(p.mid_index,2);assert.strictEqual(p.mid_u,d.stations[2]);assert.strictEqual(p.le,d.beta[1][0]);assert.strictEqual(p.te,d.beta[1].at(-1));
 const e=M.editAngles(d,{key:'beta',layer:1,mid:p.mid-3,te:p.te+1,mid_index:3});
 near(e.beta[1][3]-d.beta[1][3],-3+(p.mid-d.beta[1][3])+0,1e-12,'station 3 set to the mid value minus 3');near(e.beta[1].at(-1)-p.te,1,1e-12,'TE');assert.strictEqual(e.beta[1][2],d.beta[1][2]);
 assert.throws(()=>M.editAngles(d,{key:'beta',layer:9,le:1}),/layer must be/);assert.throws(()=>M.editAngles(d,{key:'x',layer:0}),/key must be/);
 assert.throws(()=>M.editAngles(d,{key:'beta',layer:0,le:NaN}),/finite/);assert.throws(()=>M.editAngles(d,{key:'beta',layer:0,mid:1,mid_index:0}),/interior/);
 const two=JSON.parse(JSON.stringify(d));two.stations=[0,1];assert.throws(()=>M.middleStation(two.stations),/no interior station/);
 const s=JSON.parse(JSON.stringify(PRESETS.radial_pump));s.splitters=[{independent:false}];assert.throws(()=>M.editAngles(s,{key:'beta',layer:0,le:1,blade:1}),/Dependent splitters/)});

// web/plots.js axis scales, without a canvas: a plot object with fixed bounds and plot box.
globalThis.window=globalThis;require(path.join(__dirname,'..','web','plots.js'));
function box(opts,bounds){const p=Object.create(TBPlot.prototype);Object.assign(p,{left:52,top:24,plotW:400,plotH:300,bounds,opts,series:[]});return p}
test('plot scales: default mapping unchanged; flip and log map and invert; export drops points a log axis cannot draw',()=>{
 const lin0=box({},[0,10,-5,5]);assert.deepStrictEqual(lin0.point(2.5,0),[52+.25*400,24+.5*300]);assert.deepStrictEqual(lin0.inverse(152,174),[2.5,0]);
 const f=box({flipX:true,flipY:true},[0,10,-5,5]);assert.deepStrictEqual(f.point(0,-5),[452,24]);
 const l=box({logX:true,logY:true,flipX:true},[-3,1,0,2]);
 for(const [x,y] of [[.01,3],[2,50],[7.5,99]]){const q=l.point(x,y),v=l.inverse(...q);near(v[0],x,1e-12*x,'x');near(v[1],y,1e-12*y,'y')}
 assert.ok(!Number.isFinite(l.point(-1,3)[0]),'negative x is not drawn on a log axis');
 l.series=[{label:'a',data:[[1,1],[-1,2],[2,0],[3,4],[NaN,1]]},{data:[[1,1]]}];
 assert.deepStrictEqual(l.exportRows(),[{series:'a',x:1,y:1},{series:'a',x:3,y:4},{series:'series 2',x:1,y:1}])});

// Passage metrics: area along M, section area, geometric throat.
const withPoint=d=>{const c=JSON.parse(JSON.stringify(d));c.design_point.enabled=true;return c};
test('area along M: axial_pump annulus = pi (rs^2 - rh^2) at every station, to 1e-9 relative',()=>{
 const d=PRESETS.axial_pump,rh=d.hub[0][1],rs=d.shroud[0][1],want=Math.PI*(rs*rs-rh*rh)*1e-6,a=HY.areaAlongM(d);
 assert.strictEqual(a.area_m2.length,41);for(const x of a.area_m2)near(x/want,1,1e-9,'annulus area ratio')});
test('area along M: LE and TE values equal the station area of the velocity triangles (plain and trimmed designs)',()=>{
 for(const name of Object.keys(PRESETS)){
  const trimmed=JSON.parse(JSON.stringify(PRESETS[name]));trimmed.manufacturing.clearance={hub_mm:1,shroud_mm:1};for(const k of Object.keys(trimmed.manufacturing.fillets))trimmed.manufacturing.fillets[k]=0;
  for(const d of [withPoint(PRESETS[name]),withPoint(trimmed)]){
   const a=HY.areaAlongM(d),st=HY.calculate(d).stations;if(!st)continue;
   near(a.area_m2[0]/st[0].projected_area_m2,1,1e-12,name+' LE area ratio');near(a.area_m2.at(-1)/st[1].projected_area_m2,1,1e-12,name+' TE area ratio')}}});
test('area along M: positive, finite and increasing m for all presets; fractions run 0 to 1',()=>{
 for(const name of Object.keys(PRESETS)){const a=HY.areaAlongM(PRESETS[name]);
  assert.ok(a.area_m2.every(x=>Number.isFinite(x)&&x>0),name+' area');assert.ok(a.surface_area_m2.every(x=>Number.isFinite(x)&&x>0),name+' surface');
  near(a.fraction[0],0,0,'f0');near(a.fraction.at(-1),1,1e-15,'f1');near(a.percent_m.at(-1),100,1e-9,'% M end');
  for(let i=1;i<a.m_mm.length;i++)assert.ok(a.m_mm[i]>a.m_mm[i-1],name+' m not increasing')}});
test('area_m graph: x is % M or M [mm]; needs the station areas',()=>{
 const g=B.sample(PRESETS.axial_pump,0,[0,.5,1]),a=HY.areaAlongM(PRESETS.axial_pump),p=M.graph(g,'area_m','percent_m',g.v,{area:a}),q=M.graph(g,'area_m','m',g.v,{area:a});
 assert.strictEqual(p.series[0].data.length,41);near(p.series[0].data.at(-1)[0],100,1e-9,'% M');near(q.series[0].data.at(-1)[0],a.m_mm.at(-1),1e-12,'M');
 assert.match(q.xlabel,/mm/);assert.throws(()=>M.graph(g,'area_m','u',g.v),/station areas/)});
// A straight axial plate blade of thickness t on a cylinder of radius R0, Z blades: throat = 2 pi R0 / Z - t, section area = L t.
function plateBlade(R0,L,t,n=21){const z=lin(n,0,L),at=(zz,off)=>[R0*Math.cos(off/R0),R0*Math.sin(off/R0),zz];
 return{u:lin(n),v:[0],meridional:[z.map(x=>[x,R0])],theta:[z.map(()=>0)],beta:[z.map(()=>0)],m:[z],mprime:[z.map(x=>x/R0)],
  plus:[z.map(x=>at(x,t/2))],minus:[z.map(x=>at(x,-t/2))]}}
test('throat of straight plates is the pitch minus the thickness; section area is length times thickness',()=>{
 for(const [R0,L,t,Z] of [[80,40,3,7],[150,25,1.2,11]]){const g=plateBlade(R0,L,t),w=M.throat(g,0,Z);
  near(w.width,2*Math.PI*R0/Z-t,1e-9,'throat');near(M.sectionArea(g,0),L*t,1e-9,'section area');
  near(Math.hypot(w.a[0]-w.b[0],w.a[1]-w.b[1]),w.width,1e-12,'end points')}});
test('throat and section area of every preset are finite and positive; throat is below the pitch',()=>{
 for(const name of Object.keys(PRESETS)){const d=PRESETS[name],g=pageSample(d);
  g.v.forEach((v,j)=>{const w=M.throat(g,j,d.blade_count).width,A=M.sectionArea(g,j),pitch=2*Math.PI*Math.min(...g.meridional[j].map(p=>p[1]))/d.blade_count;
   assert.ok(Number.isFinite(w)&&w>0&&w<pitch*1.0001,name+' throat '+w+' pitch '+pitch+' span '+v);assert.ok(Number.isFinite(A)&&A>0,name+' area '+A)})}});

console.log(failed?('FAILED '+failed):'ALL PASS');process.exit(failed?1:0);
