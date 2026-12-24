/* Geometric metrics for the plot axes and the graph panel.
   Pure functions of a sampled blade (BladeGeometry.sample): u, v, meridional [z, r], theta (rad), beta (deg),
   thickness, m, mprime, camber [x, y, z]. Units mm and deg. Geometry only, not a flow result. */
(function(root){'use strict';
const R=Math.PI/180;
const AXES=['u','percent_m','m','mprime','percent_mp','z','r','percent_camber'];
const AXIS_LABEL={u:'% U (definition)',m:'Meridional length M [mm]',mprime:'M-prime = integral(dm/r)',percent_m:'% M',percent_mp:'% M-prime',
 z:'Z [mm]',r:'R [mm]',percent_camber:'% camber length'};
// kind: chord = one curve per layer against the chosen axis; span = curves against span; theta = one curve per layer against theta.
const GRAPH=[
 {id:'beta',title:'Beta along blade',ylabel:'Beta [deg]',kind:'chord'},
 {id:'theta',title:'Theta along blade',ylabel:'Theta [deg]',kind:'chord'},
 {id:'thickness',title:'Thickness along blade',ylabel:'Thickness [mm]',kind:'chord'},
 {id:'radius',title:'Radius along blade',ylabel:'Radius [mm]',kind:'chord'},
 {id:'curvature',title:'Meridional curvature',ylabel:'Meridional curvature [1/mm]',kind:'chord'},
 {id:'b2b_curvature',title:'Blade-to-blade curvature',ylabel:'Blade-to-blade curvature [1/mm]',kind:'chord'},
 {id:'lean',title:'Lean angle along blade',ylabel:'Lean [deg]',kind:'chord'},
 {id:'beta_theta',title:'Beta vs theta',ylabel:'Beta [deg]',kind:'theta'},
 {id:'edges',title:'LE / TE beta vs span',ylabel:'Beta [deg]',kind:'span'},
 {id:'edge_theta',title:'LE / TE theta vs span',ylabel:'Theta [deg]',kind:'span'},
 {id:'max_diameter',title:'Maximum diameter vs span',ylabel:'Diameter [mm]',kind:'span'},
 {id:'section_area',title:'Blade section area vs span',ylabel:'Section area [mm2]',kind:'span'},
 {id:'throat',title:'Geometric throat vs span (not flow-normal)',ylabel:'Geometric throat [mm]',kind:'span'},
 {id:'area_m',title:'Quasi-orthogonal area along M',ylabel:'Flow area [m2]',kind:'station'}];
function interp(y,xs,x){let i=0;if(x<=xs[0])return y[0];if(x>=xs.at(-1))return y.at(-1);while(xs[i+1]<x)i++;return y[i]+(y[i+1]-y[i])*(x-xs[i])/(xs[i+1]-xs[i])}
function percent(a){let t=a.at(-1);return a.map(x=>100*x/Math.max(t,1e-12))}
function cumulative(pts){let s=[0];for(let i=1;i<pts.length;i++){let q=0;for(let k=0;k<pts[i].length;k++)q+=(pts[i][k]-pts[i-1][k])**2;s.push(s[i-1]+Math.sqrt(q))}return s}
// Axis value at every chord sample of layer j. Cached per sample object, because the angle and thickness views ask for many points.
const cache=new WeakMap();
function axisValues(g,j,axis){
 let c=cache.get(g);if(!c){c=new Map();cache.set(g,c)}let key=j+':'+axis;if(c.has(key))return c.get(key);let v;
 if(axis==='u')v=g.u.map(u=>100*u);else if(axis==='m')v=g.m[j];else if(axis==='percent_m')v=percent(g.m[j]);else if(axis==='mprime')v=g.mprime[j];
 else if(axis==='percent_mp')v=percent(g.mprime[j]);else if(axis==='z')v=g.meridional[j].map(p=>p[0]);else if(axis==='r')v=g.meridional[j].map(p=>p[1]);
 else if(axis==='percent_camber')v=percent(cumulative(g.camber[j]));else throw Error('axis must be one of: '+AXES.join(', '));
 c.set(key,v);return v}
// Axis value at chord fraction u (definition laws are sampled at other u than the blade samples).
function axisAt(g,j,axis,u){return axis==='u'?100*u:interp(axisValues(g,j,axis),g.u,u)}
// Unsigned curvature of a 2D polyline: circumcircle of each point and its two neighbours (end points use the first and last triple).
function curvature(pts){let n=pts.length;return pts.map((_,i)=>{let k=Math.max(1,Math.min(n-2,i)),p0=pts[k-1],p1=pts[k],p2=pts[k+1],ax=p1[0]-p0[0],ay=p1[1]-p0[1],bx=p2[0]-p1[0],by=p2[1]-p1[1];
 return 2*Math.abs(ax*by-ay*bx)/Math.max(Math.hypot(ax,ay)*Math.hypot(bx,by)*Math.hypot(p2[0]-p0[0],p2[1]-p0[1]),1e-12)})}
// Blade-to-blade curvature: the curvature of the camber line inside the stream surface of revolution (geodesic curvature),
// k = d(beta)/ds + sin(beta) (dr/dm) / r, with ds^2 = dm^2 + (r dtheta)^2. Signed: positive when the line turns towards +theta.
// Zero for a helix on a cylinder; 1/Rc for a circular arc of radius Rc on a developed cylinder.
function b2bCurvature(g,j){let mer=g.meridional[j],th=g.theta[j],m=g.m[j],b=g.beta[j].map(x=>x*R),n=m.length,s=[0];
 for(let i=1;i<n;i++)s.push(s[i-1]+Math.hypot(m[i]-m[i-1],.5*(mer[i][1]+mer[i-1][1])*(th[i]-th[i-1])));
 return b.map((bi,i)=>{let lo=Math.max(0,i-1),hi=Math.min(n-1,i+1);return(b[hi]-b[lo])/Math.max(s[hi]-s[lo],1e-12)+Math.sin(bi)*(mer[hi][1]-mer[lo][1])/Math.max(m[hi]-m[lo],1e-12)/mer[i][1]})}
// Lean angle [deg] on the whole grid: angle between the spanwise line (same chord fraction on each layer) and the meridional plane,
// atan(r dtheta / |d(z, r)|) along span. Zero when theta does not change along span; positive towards +theta.
function lean(g){let nv=g.v.length;return g.v.map((_,j)=>g.u.map((_,i)=>{let a=Math.max(0,j-1),b=Math.min(nv-1,j+1),pa=g.meridional[a][i],pb=g.meridional[b][i];
 return Math.atan2(g.meridional[j][i][1]*(g.theta[b][i]-g.theta[a][i]),Math.hypot(pb[0]-pa[0],pb[1]-pa[1]))/R}))}
// Graph data. spans: the layer spans to draw as separate curves (chord and theta kinds). Labels are left to the page.
// ctx holds what a sample alone cannot give: blade_count (throat) and area = BladeHydraulics.areaAlongM(design) (area_m).
function graph(g,quantity,axis='u',spans=g.v,ctx={}){let q=GRAPH.find(x=>x.id===quantity);if(!q)throw Error('quantity must be one of: '+GRAPH.map(x=>x.id).join(', '));
 let sp=g.v.map(v=>100*v);
 if(q.kind==='station'){if(!ctx.area)throw Error(quantity+' needs the station areas (areaAlongM) in ctx.area');
  let inMm=axis==='m',x=inMm?ctx.area.m_mm:ctx.area.percent_m;
  return{series:[{key:'area',data:x.map((xi,i)=>[xi,ctx.area.area_m2[i]])}],xlabel:inMm?AXIS_LABEL.m:'% M (mid-span path)',ylabel:q.ylabel,kind:q.kind}}
 if(q.kind==='span'){let series;
  if(quantity==='section_area')series=[{key:'section',data:g.v.map((_,j)=>[sp[j],sectionArea(g,j)])}];
  else if(quantity==='throat'){if(!(ctx.blade_count>0))throw Error('throat needs ctx.blade_count');series=[{key:'throat',data:g.v.map((_,j)=>[sp[j],throat(g,j,ctx.blade_count).width])}]}
  else if(quantity==='max_diameter')series=[{key:'max',data:g.meridional.map((row,j)=>[sp[j],2*Math.max(...row.map(p=>p[1]))])}];
  else{let f=quantity==='edges'?(j,i)=>g.beta[j][i]:(j,i)=>g.theta[j][i]/R;series=[{key:'le',data:g.v.map((_,j)=>[sp[j],f(j,0)])},{key:'te',data:g.v.map((_,j)=>[sp[j],f(j,g.u.length-1)])}]}
  return{series,xlabel:'Span [%]',ylabel:q.ylabel,kind:q.kind}}
 let grid=quantity==='lean'?lean(g):null,series=[];
 for(let v of spans){let j=g.v.indexOf(v);if(j<0)throw Error('span '+v+' is not sampled');let y;
  if(quantity==='beta'||quantity==='beta_theta')y=g.beta[j];else if(quantity==='theta')y=g.theta[j].map(t=>t/R);else if(quantity==='thickness')y=g.thickness[j];
  else if(quantity==='radius')y=g.meridional[j].map(p=>p[1]);else if(quantity==='curvature')y=curvature(g.meridional[j]);else if(quantity==='b2b_curvature')y=b2bCurvature(g,j);else y=grid[j];
  let x=quantity==='beta_theta'?g.theta[j].map(t=>t/R):axisValues(g,j,axis);series.push({span:v,data:x.map((xi,i)=>[xi,y[i]])})}
 return{series,xlabel:quantity==='beta_theta'?'Theta [deg]':axis==='u'?'Trimmed chord [% U]':AXIS_LABEL[axis],ylabel:q.ylabel,kind:q.kind}}
// Developed blade section of layer j in the plane (M, r*theta), mm: the two side outlines, with the LE and TE caps when the sample has them.
// A point is [M, r*theta, r]. Theta is unwrapped to the camber theta and M is the camber M plus the offset along the camber tangent.
// plus = side 2, minus = side 1.
function developed(g,j){
 let mer=g.meridional[j],th=g.theta[j],m=g.m[j],n=m.length;
 const at=(p,i)=>{let a=Math.atan2(p[1],p[0]);a+=2*Math.PI*Math.round((th[i]-a)/(2*Math.PI));
  let lo=Math.max(0,i-1),hi=Math.min(n-1,i+1),tz=mer[hi][0]-mer[lo][0],tr=mer[hi][1]-mer[lo][1],tn=Math.hypot(tz,tr)||1,
   dm=(tz*(p[2]-mer[i][0])+tr*(Math.hypot(p[0],p[1])-mer[i][1]))/tn,r=mer[i][1];return[m[i]+dm,r*a,r]};
 let plus=g.plus[j].map(at),minus=g.minus[j].map(at);
 if(g.le_cap){let c=g.le_cap[j].map(p=>at(p,0));plus=c.slice(1,7).reverse().concat(plus);minus=c.slice(6,12).concat(minus)}
 if(g.te_cap){let c=g.te_cap[j].map(p=>at(p,n-1));plus=plus.concat(c.slice(1,7));minus=minus.concat(c.slice(6,12).reverse())}
 return{plus,minus};
}
// Area [mm2] enclosed by the developed section outline of layer j (shoelace formula).
function sectionArea(g,j){let{plus,minus}=developed(g,j),poly=plus.concat(minus.slice().reverse()),s=0;
 for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length];s+=a[0]*b[1]-b[0]*a[1]}return Math.abs(s)/2}
function closestOnSegment(p,a,b){let dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy,t=L>0?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L)):0;return[a[0]+t*dx,a[1]+t*dy]}
// Geometric throat of layer j: the shortest distance in the developed plane (M, r*theta) between the side of one blade that faces +theta
// and the side of the next blade that faces -theta (the same blade turned by one pitch). It is NOT flow-normal: it ignores the flow direction,
// the stream surface thickness and the blade-to-blade lean, and it is the true passage width only where the two blades overlap in M.
// Returns {width, a, b}: width in mm and the two end points [M, r*theta] (a on the blade, b on its neighbour).
function throat(g,j,count){
 let{plus,minus}=developed(g,j),mean=a=>a.reduce((s,p)=>s+p[1],0)/a.length,facing=mean(plus)>mean(minus),own=facing?plus:minus,far=facing?minus:plus,
  step=2*Math.PI/count,next=far.map(p=>[p[0],p[1]+p[2]*step,p[2]]),best={width:Infinity,a:null,b:null};
 const scan=(pts,line,swap)=>{for(let p of pts)for(let i=0;i+1<line.length;i++){let q=closestOnSegment(p,line[i],line[i+1]),w=Math.hypot(p[0]-q[0],p[1]-q[1]);
  if(w<best.width)best={width:w,a:swap?q:[p[0],p[1]],b:swap?[p[0],p[1]]:q}}};
 scan(own,next,false);scan(next,own,true);return best;
}
// CSV text of plotted points: rows [{series, x, y}], one line per point after the header.
function toCSV(rows,xlabel,ylabel){let q=s=>/[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
 return['series',xlabel,ylabel].map(s=>q(String(s))).join(',')+'\n'+rows.map(r=>q(String(r.series))+','+r.x+','+r.y).join('\n')+(rows.length?'\n':'')}
// Beta [deg] of a 3D polyline taken as a curve on a surface of revolution: atan(r dtheta / dm), central differences as in the blade sample.
function polylineBeta(pts){let n=pts.length,r=pts.map(p=>Math.hypot(p[0],p[1])),th=[Math.atan2(pts[0][1],pts[0][0])],m=[0];
 for(let i=1;i<n;i++){let t=Math.atan2(pts[i][1],pts[i][0]);th.push(th[i-1]+Math.atan2(Math.sin(t-th[i-1]),Math.cos(t-th[i-1])));m.push(m[i-1]+Math.hypot(pts[i][2]-pts[i-1][2],r[i]-r[i-1]))}
 return pts.map((_,i)=>{let lo=Math.max(0,i-1),hi=Math.min(n-1,i+1);return Math.atan(r[i]*(th[hi]-th[lo])/Math.max(m[hi]-m[lo],1e-12))/R})}
// Beta of the two side curves of layer j. Side 1 is the lower-theta side (g.minus), side 2 the higher-theta side (g.plus).
function sideAngles(g,j){return{side1:polylineBeta(g.minus[j]),side2:polylineBeta(g.plus[j])}}
// Thickness along the meanline by what it is measured along. full: distance between the two side points.
// normal_meanline: the part of that vector normal to the meanline tangent. normal_camber: its part along the camber-surface normal.
// tangential: the arc r dtheta between the two side points, measured at the meanline radius.
const THICKNESS_TYPES=['full','normal_meanline','normal_camber','tangential'];
const THICKNESS_LABEL={full:'Full (side to side)',normal_meanline:'Normal to meanline',normal_camber:'Normal to camber surface',tangential:'Tangential arc'};
function thicknessOf(g,j,type='full'){
 if(!THICKNESS_TYPES.includes(type))throw Error('thickness type must be one of: '+THICKNESS_TYPES.join(', '));
 if(type==='full')return g.thickness[j];
 let P=g.plus[j],M=g.minus[j],C=g.camber[j],n=C.length;
 if(type==='normal_camber'){if(!g.normal)throw Error('The sample has no surface normals');return P.map((p,i)=>Math.abs((p[0]-M[i][0])*g.normal[j][i][0]+(p[1]-M[i][1])*g.normal[j][i][1]+(p[2]-M[i][2])*g.normal[j][i][2]))}
 if(type==='tangential')return P.map((p,i)=>{let a=Math.atan2(p[1],p[0])-Math.atan2(M[i][1],M[i][0]);return Math.hypot(C[i][0],C[i][1])*Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))});
 return P.map((p,i)=>{let lo=Math.max(0,i-1),hi=Math.min(n-1,i+1),t=[0,1,2].map(k=>C[hi][k]-C[lo][k]),tn=Math.hypot(...t)||1e-12,w=[0,1,2].map(k=>p[k]-M[i][k]),a=(w[0]*t[0]+w[1]*t[1]+w[2]*t[2])/(tn*tn);
  return Math.hypot(...w.map((x,k)=>x-a*t[k]))})}
// Angle positions of one law row (one layer): leading edge, one middle station, trailing edge. The middle station is an interior
// station of the shared chord stations; by default the one nearest to u = 0.5.
function middleStation(stations){let best=-1;for(let i=1;i<stations.length-1;i++)if(best<0||Math.abs(stations[i]-.5)<Math.abs(stations[best]-.5))best=i;
 if(best<0)throw Error('The definition has no interior station; insert one in the angle points first.');return best}
function anglePositions(stations,row,midIndex){let k=midIndex===undefined?middleStation(stations):midIndex;
 if(!Number.isInteger(k)||k<1||k>stations.length-2)throw Error('Middle station must be an interior station index 1..'+(stations.length-2));
 return{le:row[0],mid:row[k],te:row.at(-1),mid_index:k,mid_u:stations[k]}}
// Edit the three angle positions of one layer in place. d: a design (or a clone to be committed). opt: {key, layer, blade, le, mid, te, mid_index}.
// key is beta, theta, side1 or side2. Values are absolute and in the canonical convention (deg). Other stations stay as they are.
function applyAngleEdit(d,opt){
 let key=opt.key,layer=opt.layer;
 if(!['beta','theta','side1','side2'].includes(key))throw Error('key must be one of: beta, theta, side1, side2');
 if(!Number.isInteger(layer)||layer<0||layer>=d.layers.length)throw Error('layer must be an index 0..'+(d.layers.length-1));
 let blade=opt.blade||0,holder=d;
 if(blade){let sp=d.splitters[blade-1];if(!sp)throw Error('blade must be 0..'+d.splitters.length);if(!sp.independent)throw Error('Dependent splitters inherit the main laws. Enable independent mode first.');holder=sp}
 if(!Array.isArray(holder[key]))throw Error('This blade has no '+key+' law.');
 if(blade&&!(key==='beta'||key==='theta'))throw Error('Splitters have beta and theta laws only.');
 let row=holder[key][layer].slice(),k=opt.mid_index===undefined?(opt.mid===undefined?undefined:middleStation(d.stations)):opt.mid_index;
 if(opt.mid!==undefined)anglePositions(d.stations,row,k);
 for(let [name,i] of [['le',0],['mid',k],['te',row.length-1]]){let v=opt[name];if(v===undefined)continue;
  if(typeof v!=='number'||!Number.isFinite(v))throw Error(name+' must be a finite number');row[i]=v}
 holder[key][layer]=row;return d}
function editAngles(design,opt){return applyAngleEdit(JSON.parse(JSON.stringify(design)),opt)}
root.TBMetrics={AXES,AXIS_LABEL,GRAPH,developed,sectionArea,throat,THICKNESS_TYPES,THICKNESS_LABEL,axisValues,axisAt,curvature,b2bCurvature,lean,graph,toCSV,polylineBeta,sideAngles,thicknessOf,middleStation,anglePositions,applyAngleEdit,editAngles};
if(typeof module!=='undefined')module.exports=root.TBMetrics;
})(typeof window!=='undefined'?window:globalThis);
