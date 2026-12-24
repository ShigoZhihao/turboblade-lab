/* Learn the basics: a tutorial screen with three figures (meridional view, blade-to-blade view, velocity triangles).
   Two parts:
   1. Pure content and figure builders (no DOM). They run under Node for tests/learn_content.js.
      TBLearn.TERMS, TBLearn.FIGURES, TBLearn.CONVENTIONS, TBLearn.model(design, flow), TBLearn.svg(figure, model).
   2. TBLearn.open(container, opts): renders the screen into a container and returns {close(), show(topic, term)}.
   Figures are schematic. They use the tool's conventions: lengths mm, axis +Z, beta signed from the meridional
   tangent toward +theta, dtheta/dm = tan(beta)/r. Colours come only from the page CSS variables (currentColor). */
(function(root){'use strict';
const D=180/Math.PI,TAU=2*Math.PI;
const f=n=>(Math.round(n*10)/10).toFixed(1);
const sg=n=>(n>0?'+':n<0?'−':'')+Math.abs(n).toFixed(1);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const FIG_ALIAS={'blade-to-blade':'blade_to_blade',b2b:'blade_to_blade',triangle:'triangles',velocity_triangles:'triangles'};

/* ---------- example values: the radial_turbine preset (presets.json), mid layer ---------- */
const EXAMPLE_DESIGN={name:'radial_turbine example',machine:'turbine',blade_count:7,mode:'beta',extensions:[12,15],
 hub:[[55,80],[55,50],[25,22],[0,22]],shroud:[[38,80],[38,50],[10,40],[0,40]],meridional_types:{hub:'bezier',shroud:'bezier'},
 layers:[0,.5,1],stations:[0,.25,.5,.75,1],cuts:{le:[0,0],te:[1,1]},
 beta:[[45,28,5,-27,-55],[40,24,0,-33,-60],[35,20,-4,-38,-66]],
 thickness:[[.784,3.024,3.36,2.128,.56],[.7,2.7,3,1.9,.5],[.574,2.214,2.46,1.558,.41]]};
/* BladeHydraulics.calculate on that preset with its example design point switched on
   (Q 0.025 m3/s, n 1500 rpm, H 15 m, eta_h 0.9, exit swirl 0, free vortex), layer 0.5. */
const EXAMPLE_FLOW={span:.5,source:'example',inputs:'Q = 0.025 m³/s, n = 1500 rpm, H = 15 m, ηh = 0.9, Cu at TE = 0',
 le:{r:80,U:12.566,Cm:2.926,Cu:10.535,beta:-34.77,metal:40},te:{r:31,U:4.869,Cm:7.131,Cu:0,beta:-34.329,metal:-60},E:-132.39};

/* ---------- content ---------- */
const FIGURES=[
 {id:'meridional',name:'Meridional view',caption:'Section through the axis. Horizontal: axial position z (mm), toward +Z. Vertical: radius r (mm). True scale.'},
 {id:'blade_to_blade',name:'Blade-to-blade view',caption:'Blades on the mid layer, unrolled. Up: M′ = ∫dm/r. Across: θ. In this view the blade angle β is true.'},
 {id:'triangles',name:'Velocity triangles',caption:'Mid layer. Up: meridional direction m. Right: +θ (direction of rotation for positive rpm). Same scale in both panels.'}];
// [id, figure, list label, title, what it is, why it matters, design step, machines]
const T=[
 ['axis','meridional','Axis Z','Rotation axis (+Z)',
  'The machine turns about this axis. In this tool the axis is +Z. The meridional view is a section through the machine on a plane that contains the axis. The horizontal coordinate is the axial position z. The vertical coordinate is the radius r. Lengths are in mm.',
  'Blade speed grows with radius: U = ω·r, where ω is the angular speed in rad/s. So the height of a point in this view shows how fast the blade moves there. Positive θ is the right-handed rotation from +X to +Y.','meridional'],
 ['hub','meridional','Hub','Hub',
  'The inner wall of the flow path, nearest to the axis. It is a curve through 2 to 16 [z, r] control points, in mm.',
  'Hub and shroud together set the shape of the channel and its flow area. The flow area sets the meridional velocity Cm.','meridional'],
 ['shroud','meridional','Shroud','Shroud',
  'The outer wall of the flow path, on the casing side. It is a curve through 2 to 16 [z, r] control points, in mm.',
  'The shroud often turns more sharply than the hub. Flow can separate from the wall at a sharp bend. A gentler bend helps the flow follow the wall.','meridional'],
 ['le','meridional','LE','Leading edge (LE)',
  'The blade edge where the flow arrives. In a radial-inflow turbine it is at the large radius. In a radial pump it is near the axis, at the inlet.',
  'The flow must meet the blade at LE at a suitable angle. The LE position sets the inlet radius r1 and the blade speed U1 there.','meridional'],
 ['te','meridional','TE','Trailing edge (TE)',
  'The blade edge where the flow leaves the blade.',
  'The work exchanged with the flow depends on both edges. The tool computes the Euler work as U·Cu at the trailing edge minus U·Cu at the leading edge.','meridional'],
 ['b0','meridional','b0','b0: inlet height of a turbine',
  'The width of the channel at the large-radius side of a turbine, in mm. b0 is the height of the guide vanes in front of the runner. It is about the same as the runner inlet width. In a pump the large-radius side is the outlet, and its width is b2.',
  'For a radial inlet the flow area is about 2π·r1·b0. The tool uses Cm = Q / effective area, where Q is the volume flow in m³/s. A wider b0 gives a smaller Cm.','meridional',['turbine']],
 ['b2','meridional','b2','b2: outlet width of a pump',
  'The width of the channel at the large-radius side of a pump, in mm. For a pump this side is the impeller outlet. In a turbine the large-radius side is the inlet, and its width is b0.',
  'For a radial outlet the flow area is about 2π·r2·b2. The tool uses Cm = Q / effective area. A wider b2 gives a smaller Cm at the outlet, which changes the outlet swirl Cu and the head.','meridional',['pump']],
 ['r1','meridional','r1','r1: inlet radius',
  'The distance from the axis to the leading edge, in mm. It is half of the inlet diameter D1. When the LE is not at one radius, r1 changes from hub to shroud. In this tool index 1 means LE and index 2 means TE.',
  'r1 sets the inlet blade speed U1 = ω·r1. Together with r2 it sets the size of the machine.','meridional'],
 ['r2','meridional','r2','r2: outlet radius',
  'The distance from the axis to the trailing edge, in mm. When the TE is not at one radius, r2 changes from hub to shroud.',
  'r2 sets the outlet blade speed U2 = ω·r2. The work is U·Cu at TE minus U·Cu at LE, so both r1 and r2 matter.','meridional'],
 ['span','meridional','Span, layers','Span and layers',
  'Span is the position from hub to shroud: 0 at the hub and 1 at the shroud. A layer is the curve at one span value, for example 0.5 (mid span). The tool uses 2 to 15 layers. The surface between hub H and shroud S is the linear map P(u, v) = (1 − v)·H(u) + v·S(u), where u runs from LE (0) to TE (1) and v is the span.',
  'You set the blade angle and the thickness on each layer. The hub and the shroud have different radii, so they usually need different angles.','blade_angle'],
 ['m','meridional','m','m: meridional coordinate',
  'The length along a layer in the meridional view, in mm, measured from the leading edge.',
  'The blade wrap follows from β along m: dθ/dm = tan(β)/r. Angle and thickness plots can use m or the definition coordinate u as the horizontal axis.','blade_angle'],
 ['inlet','meridional','Inlet region','Inlet region',
  'The part of the flow path in front of the blade, upstream of the leading edge. By default the hub and the shroud continue along their end tangents by the inlet extension length, in mm. An optional passage-region setting can bend these sides.',
  'The CAD flow envelope and the fluid volume include this region. A short region puts the domain inlet close to the blade.','meridional'],
 ['outlet','meridional','Outlet region','Outlet region',
  'The part of the flow path behind the blade, downstream of the trailing edge. By default the hub and the shroud continue along their end tangents by the outlet extension length, in mm.',
  'The CAD flow envelope and the fluid volume include this region. A short region puts the domain outlet close to the blade wake.','meridional'],
 ['beta','blade_to_blade','β (blade angle)','β: blade angle (metal β)',
  'The direction of the blade camber line, in degrees, measured from the meridional direction. In this tool β is signed from the meridional tangent toward +θ: it is positive when the blade leans toward +θ. In the radial_turbine example the blade leans toward +θ at LE (+40°) and toward −θ at TE (−60°).',
  'At LE, β should match the direction of the relative flow W. At TE, β sets the direction of the leaving flow. Some books measure the angle from the circumferential direction. In the app, "Negative tangent" shows 90° + β. Check the reference before you compare values.','blade_angle'],
 ['theta','blade_to_blade','θ, wrap angle','θ and the wrap angle',
  'θ (theta) is the angular position about the axis, in degrees. The wrap angle Δθ is θ at TE minus θ at LE.',
  'β and θ are not independent. The tool integrates θ from β along each layer: dθ/dm = tan(β)/r. A larger |β| over a longer m gives a larger wrap.','blade_angle'],
 ['t','blade_to_blade','t (thickness)','t: blade thickness',
  'The full blade thickness in mm, set at stations from LE to TE on each layer. In the default normal3d mode, half of t is added on each side of the camber surface.',
  'A thin blade blocks less flow, but it is weaker and harder to make. The tool does not compute the flow blockage of the blades. You supply it as an open-area fraction.','thickness'],
 ['pitch','blade_to_blade','s and Z (pitch)','s: pitch, and Z: blade count',
  'The pitch s is the circumferential distance between neighbouring blades, measured camber to camber: s = 2πr/Z, in mm, where Z is the number of blades. s changes with the radius r.',
  'More blades lower the load on each blade, but they add wall area and friction. Z and s also set the passage width and the throat.','blade_count'],
 ['throat','blade_to_blade','Throat','Throat',
  'The shortest distance from one blade’s trailing edge to the neighbouring blade.',
  'In a turbine the throat limits the flow the passage can pass and sets the exit flow direction. This tool computes a geometric throat width. It does not compute the throat flow. The figure only shows where the throat is.','blade_count'],
 ['U','triangles','U (blade speed)','U: blade speed',
  'The speed of the blade itself, in m/s, in the +θ direction for positive rpm. U = ω·r, with ω = 2πn/60 in rad/s and n in rpm.',
  'U depends only on rpm and radius. It is the first side of the triangle that you know.','design_point'],
 ['C','triangles','C (absolute)','C: absolute velocity',
  'The flow velocity seen by an observer at rest, in m/s.',
  'The tool uses C = U + W. The three vectors close a triangle.','design_point'],
 ['W','triangles','W (relative)','W: relative velocity',
  'The flow velocity seen by an observer who turns with the blade, in m/s.',
  'The blade should line up with W at LE. When W and the blade direction differ, the flow meets the blade at an angle (incidence).','design_point'],
 ['Cm','triangles','Cm (meridional)','Cm: meridional velocity',
  'The part of C along the flow path in the meridional view, in m/s. The tool assumes a uniform Cm at each edge: Cm = Q / effective area. The effective area is the projected flow area times the open-area fraction that you supply.',
  'Cm links the meridional view (r1, r2, b0 or b2) to the triangle.','design_point'],
 ['Cu','triangles','Cu (swirl)','Cu: circumferential velocity (swirl)',
  'The part of C in the +θ direction, in m/s.',
  'The Euler work per unit mass is E = U·Cu at TE minus U·Cu at LE (area-weighted), in J/kg. A pump needs E > 0. A turbine takes work from the flow, so E < 0.','design_point'],
 ['flow_beta','triangles','Flow β','Flow β',
  'The direction of W, in degrees, measured from the meridional direction toward +θ: flow β = atan2(Cu − U, Cm).',
  'Flow β at LE is the direction that the blade should meet. Flow β at TE is the leaving direction that the blade must give.','design_point'],
 ['incidence','triangles','Incidence','Incidence: flow β minus metal β',
  'In this tool the incidence is flow β minus metal β at LE. The same difference at TE is the deviation input. The dotted line is the metal (blade) direction.',
  'A large incidence can make the flow separate from the blade. The tool does not model losses, slip or cavitation, so it gives the angle but not its effect. The example blade is not fitted to the example design point, so its incidence is large.','design_point']];
const TERMS=T.map(a=>({id:a[0],figure:a[1],label:a[2],title:a[3],what:a[4],why:a[5],step:a[6],machines:a[7]||['turbine','pump']}));
const CONVENTIONS=[
 'Lengths are in mm. The axis is +Z. Positive θ is the right-handed rotation from +X to +Y.',
 'β is signed from the meridional tangent toward +θ.',
 'dθ/dm = tan(β)/r along each layer.',
 'C = U + W.',
 'Incidence = flow β − metal β (at TE the same difference is the deviation).',
 'Euler work E = U·Cu at TE − U·Cu at LE (area-weighted), in J/kg.',
 'Cm = Q / effective area, uniform at each edge.',
 'Not modelled: slip, cavitation, losses, leakage, radial equilibrium and the throat flow. The triangles are a 1D estimate from the head and efficiency you supply, not a CFD result.'];
const DEFAULT_TERM={meridional:null,blade_to_blade:'beta',triangles:'U'};

/* ---------- numbers ---------- */
function bezier(P){return t=>{let p=P.map(q=>[q[0],q[1]]);for(let k=1;k<p.length;k++)for(let i=0;i<p.length-k;i++)p[i]=[p[i][0]+(p[i+1][0]-p[i][0])*t,p[i][1]+(p[i+1][1]-p[i][1])*t];return p[0]}}
function curve(P,type){
 if(!type||type==='bezier')return bezier(P);
 const n=P.length-1;return t=>{const x=Math.min(Math.max(t,0),1)*n,i=Math.min(Math.floor(x),n-1),s=x-i,a=P[i],b=P[i+1];
  if(type==='linear')return[a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s];
  const p0=P[Math.max(i-1,0)],p3=P[Math.min(i+2,n)],s2=s*s,s3=s2*s; // Catmull-Rom through the points
  return[0,1].map(k=>.5*(2*a[k]+(-p0[k]+b[k])*s+(2*p0[k]-5*a[k]+4*b[k]-p3[k])*s2+(-p0[k]+3*a[k]-3*b[k]+p3[k])*s3))}}
function pchip(x,y){
 const n=x.length;if(n<2)return()=>y[0]||0;const h=[],d=[],m=new Array(n).fill(0);
 for(let i=0;i<n-1;i++){h.push(x[i+1]-x[i]);d.push((y[i+1]-y[i])/h[i])}
 m[0]=d[0];m[n-1]=d[n-2];for(let i=1;i<n-1;i++)m[i]=d[i-1]*d[i]<=0?0:3*(h[i-1]+h[i])/((2*h[i]+h[i-1])/d[i-1]+(h[i]+2*h[i-1])/d[i]);
 return t=>{let i=0;while(i<n-2&&t>x[i+1])i++;const s=(t-x[i])/h[i],s2=s*s,s3=s2*s;
  return(2*s3-3*s2+1)*y[i]+(s3-2*s2+s)*h[i]*m[i]+(-2*s3+3*s2)*y[i+1]+(s3-s2)*h[i]*m[i+1]}}
function atLayer(rows,layers,v){
 if(!Array.isArray(rows)||!rows.length)return null;if(rows.length===1||!layers||layers.length!==rows.length)return rows[Math.floor(rows.length/2)];
 let j=0;while(j<layers.length-2&&v>layers[j+1])j++;const w=(v-layers[j])/((layers[j+1]-layers[j])||1);return rows[j].map((a,k)=>a+(rows[j+1][k]-a)*w)}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const tangent=(fn,t)=>{const e=1e-4,a=fn(Math.max(t-e,0)),b=fn(Math.min(t+e,1)),L=dist(a,b)||1;return[(b[0]-a[0])/L,(b[1]-a[1])/L]};
function pickFlow(flow){
 if(!flow)return null;
 if(flow.le&&typeof flow.le.U==='number')return flow;
 if(Array.isArray(flow.layers)&&flow.layers.length){ // BladeHydraulics.calculate result
  const L=flow.layers.reduce((a,b)=>Math.abs(b.span-.5)<Math.abs(a.span-.5)?b:a);
  const g=e=>({r:e.radius_m*1000,U:e.U_ms,Cm:e.Cm_ms,Cu:e.Cu_ms,beta:e.beta_meridional_deg,metal:e.metal_beta_meridional_deg});
  return{span:L.span,source:'design',inputs:'',le:g(L.le),te:g(L.te),E:flow.euler_work_to_fluid_Jkg}}
 return null}
function model(design,flow){
 const has=!!(design&&Array.isArray(design.hub)&&Array.isArray(design.shroud));
 const d=has?design:EXAMPLE_DESIGN,mt=d.meridional_types||{},H=curve(d.hub,mt.hub),S=curve(d.shroud,mt.shroud);
 const machine=d.machine==='pump'?'pump':'turbine',cuts=d.cuts||{le:[0,0],te:[1,1]},ext=d.extensions||[0,0];
 const leH=H(cuts.le[0]),leS=S(cuts.le[1]),teH=H(cuts.te[0]),teS=S(cuts.te[1]);
 const region=(u,s,len)=>[H,S].map(fn=>{const p=fn(u),t=tangent(fn,u);return[p,[p[0]+s*len*t[0],p[1]+s*len*t[1]]]});
 const layers=Array.isArray(d.layers)&&d.layers.length>1?d.layers:[0,1],Z=Math.max(1,Math.round(d.blade_count||1));
 // mid layer: sample the meridional line, then theta from beta (or the given theta / sides)
 const N=161,ul=(cuts.le[0]+cuts.le[1])/2,ut=(cuts.te[0]+cuts.te[1])/2,us=[],P=[],m=[0],mp=[0];
 for(let i=0;i<N;i++){const u=ul+(ut-ul)*i/(N-1),h=H(u),s=S(u);us.push((u-ul)/((ut-ul)||1));P.push([(h[0]+s[0])/2,(h[1]+s[1])/2])}
 for(let i=1;i<N;i++){const dm=dist(P[i],P[i-1]),r=Math.max((P[i][1]+P[i-1][1])/2,1e-6);m.push(m[i-1]+dm);mp.push(mp[i-1]+dm/r)}
 const st=Array.isArray(d.stations)&&d.stations.length>1?d.stations:null,x=us; // stations are in the curve parameter u, as in geometry.js
 const law=rows=>{const row=atLayer(rows,layers,.5);if(!row)return null;const sx=st&&st.length===row.length?st:row.map((_,i)=>i/(row.length-1));return pchip(sx,row)};
 let th=new Array(N).fill(0),beta=new Array(N).fill(0),mode=d.mode||'beta';
 if(mode==='beta'&&d.beta){const b=law(d.beta);for(let i=0;i<N;i++){beta[i]=b(x[i]);if(i)th[i]=th[i-1]+Math.tan((beta[i]+beta[i-1])/2/D)*(mp[i]-mp[i-1])}}
 else{let fn=null;if(mode==='theta'&&d.theta)fn=law(d.theta);else if(d.side1&&d.side2)fn=law(d.side1.map((r,j)=>r.map((a,k)=>(a+d.side2[j][k])/2)));
  if(fn){const t0=fn(0);for(let i=0;i<N;i++)th[i]=(fn(x[i])-t0)/D}
  for(let i=0;i<N;i++){const j=Math.min(Math.max(i,1),N-1);beta[i]=Math.atan((th[j]-th[j-1])/((mp[j]-mp[j-1])||1e-9))*D}}
 const tl=d.thickness?law(d.thickness):null,thick=x.map(v=>tl?Math.max(tl(v),.02):1);
 const fl=pickFlow(flow)||(has?null:EXAMPLE_FLOW);
 return{example:!has,name:d.name||'',machine,Z,layers,ext,hub:H,shroud:S,leH,leS,teH,teS,
  inlet:region(0,-1,ext[0]||0),outlet:region(1,1,ext[1]||0),
  r1:{hub:leH[1],shroud:leS[1],mid:(leH[1]+leS[1])/2},r2:{hub:teH[1],shroud:teS[1],mid:(teH[1]+teS[1])/2},
  b:machine==='turbine'?dist(leH,leS):dist(teH,teS),
  mid:{P,m,mp,theta:th,beta,thick,length:m[N-1]},betaLE:beta[0],betaTE:beta[N-1],wrap:(th[N-1]-th[0])*D,flow:fl,flowSchematic:!fl};
}

/* ---------- SVG helpers ---------- */
const CC='currentColor';
function arrow(x1,y1,x2,y2,w=2){const a=Math.atan2(y2-y1,x2-x1),h=4+w*2.2,bx=x2-Math.cos(a)*h,by=y2-Math.sin(a)*h,nx=Math.sin(a)*h*.45,ny=-Math.cos(a)*h*.45;
 return`<line class="w" x1="${f(x1)}" y1="${f(y1)}" x2="${f(bx)}" y2="${f(by)}" stroke="${CC}" stroke-width="${w}"/><polygon points="${f(x2)},${f(y2)} ${f(bx+nx)},${f(by+ny)} ${f(bx-nx)},${f(by-ny)}" fill="${CC}"/>`}
const dim=(x1,y1,x2,y2,w=1.6)=>arrow((x1+x2)/2,(y1+y2)/2,x1,y1,w)+arrow((x1+x2)/2,(y1+y2)/2,x2,y2,w);
const line=(a,b,w=1,extra='')=>`<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${CC}" stroke-width="${w}" ${extra}/>`;
const path=(pts,close)=>pts.map((p,i)=>(i?'L':'M')+f(p[0])+' '+f(p[1])).join('')+(close?'Z':'');
function txt(x,y,s,o={}){const a=o.anchor||'start',lines=String(s).split('\n');
 return`<text x="${f(x)}" y="${f(y)}" text-anchor="${a}"${o.italic?' font-style="italic"':''}${o.bold?' font-weight="700"':''}${o.size?` font-size="${o.size}"`:''}>`+
  lines.map((l,i)=>i?`<tspan x="${f(x)}" dy="1.2em">${esc(l)}</tspan>`:esc(l)).join('')+'</text>'}
const anchorOf=dx=>dx>.35?'start':dx<-.35?'end':'middle';
function g(id,body,label){const t=TERMS.find(q=>q.id===id);return`<g data-t="${id}" tabindex="0" role="button" focusable="true" aria-label="${esc(label||t.title)}">${body}</g>`}
function arc(cx,cy,R,a0,a1){ // angles from screen-up, clockwise positive (toward +theta = right)
 const p=a=>[cx+R*Math.sin(a/D),cy-R*Math.cos(a/D)],s=p(a0),e=p(a1);return`<path class="w" d="M${f(s[0])} ${f(s[1])}A${R} ${R} 0 0 ${a1>a0?1:0} ${f(e[0])} ${f(e[1])}" fill="none" stroke="${CC}" stroke-width="1.8"/>`}
const svgOpen=(label,w=600,h=400)=>`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">`;

/* ---------- figure 1: meridional view ---------- */
function figMeridional(M){
 const W=600,Hh=400,all=[];for(let i=0;i<=40;i++){all.push(M.hub(i/40),M.shroud(i/40))}
 M.inlet.concat(M.outlet).forEach(s=>all.push(s[1]));
 let z0=Math.min(...all.map(p=>p[0])),z1=Math.max(...all.map(p=>p[0])),r1=Math.max(...all.map(p=>p[1]));
 const L=110,R=130,TOP=56,BOT=44,sc=Math.min((W-L-R)/((z1-z0)||1),(Hh-TOP-BOT)/(r1||1)),ox=L+((W-L-R)-(z1-z0)*sc)/2;
 const X=z=>ox+(z-z0)*sc,Y=r=>Hh-BOT-r*sc,P=p=>[X(p[0]),Y(p[1])],Ya=Y(0);
 const crv=(fn,a=0,b=1,n=48)=>{const o=[];for(let i=0;i<=n;i++)o.push(P(fn(a+(b-a)*i/n)));return o};
 const lay=v=>u=>{const h=M.hub(u),s=M.shroud(u);return[h[0]+(s[0]-h[0])*v,h[1]+(s[1]-h[1])*v]};
 const hubS=crv(M.hub),shrS=crv(M.shroud),cen=hubS.concat(shrS).reduce((a,p)=>[a[0]+p[0]/hubS.length/2,a[1]+p[1]/hubS.length/2],[0,0]);
 const unit=(a,b)=>{const L2=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return[(b[0]-a[0])/L2,(b[1]-a[1])/L2]};
 const off=(p,dv,k)=>[p[0]+dv[0]*k,p[1]+dv[1]*k];
 let s=svgOpen('Meridional view: axis, hub, shroud, leading and trailing edges, '+(M.machine==='turbine'?'b0':'b2')+', r1, r2, span, m, inlet and outlet regions');
 s+=`<g class="base"><path d="${path(hubS.concat(shrS.slice().reverse()),true)}" fill="${CC}" opacity=".06"/></g>`;
 // axis
 s+=g('axis',`<line class="w" x1="12" y1="${f(Ya)}" x2="${W-12}" y2="${f(Ya)}" stroke="${CC}" stroke-width="1.6" stroke-dasharray="14 4 3 4"/>`+arrow(W-60,Ya+16,W-14,Ya+16,1.6)+txt(W-66,Ya+20,'Axis +Z',{anchor:'end'}));
 // labels are placed in order; later labels try several positions and take the first free one
 const boxes=[[W-140,Ya+4,W-4,Ya+26]],box=(x,y,str,a)=>{const ls=String(str).split('\n'),w=Math.max(...ls.map(l=>l.length))*7.2,h=ls.length*15.6;const x0=a==='start'?x:a==='end'?x-w:x-w/2;return[x0-3,y-13,x0+w+3,y-13+h+2]};
 const hit=b=>b[0]<4||b[2]>W-4||b[1]<4||b[3]>Hh-4||boxes.some(o=>b[0]<o[2]&&b[2]>o[0]&&b[1]<o[3]&&b[3]>o[1]);
 const put=(x,y,str,o={})=>{boxes.push(box(x,y,str,o.anchor||'start'));return txt(x,y,str,o)};
 const tryPut=(cands,str,o={})=>{for(const c of cands){const a=c[2]||o.anchor||'start';if(!hit(box(c[0],c[1],str,a)))return put(c[0],c[1],str,Object.assign({},o,{anchor:a}))}const c=cands[0];return put(c[0],c[1],str,Object.assign({},o,{anchor:c[2]||o.anchor}))};
 const vy=dv=>dv[1]>.35?10:dv[1]<-.35?0:4;
 const parts={};
 // edges: label beyond the shroud end
 for(const [id,h,t,lab] of [['le',M.leH,M.leS,'LE'],['te',M.teH,M.teS,'TE']]){
  const a=P(h),b=P(t),dv=unit(a,b);parts[id]=line(a,b,2.6,'class="w"')+put(b[0]+dv[0]*12,b[1]+dv[1]*12+vy(dv),lab,{bold:true,anchor:anchorOf(dv[0])});
 }
 // inlet and outlet regions
 for(const [id,reg,lab] of [['inlet',M.inlet,'Inlet region'],['outlet',M.outlet,'Outlet region']]){
  const a=P(reg[0][0]),a2=P(reg[0][1]),b=P(reg[1][0]),b2=P(reg[1][1]),far=[(a2[0]+b2[0])/2,(a2[1]+b2[1])/2],near=[(a[0]+b[0])/2,(a[1]+b[1])/2],dv=unit(near,far);
  parts[id]=`<path d="${path([a,a2,b2,b],true)}" fill="${CC}" opacity=".14"/>`+line(a,a2,1.6,'class="w"')+line(b,b2,1.6,'class="w"')+arrow(...off(near,dv,-6),...off(far,dv,6),1.4)
   +put(far[0]+dv[0]*14,far[1]+dv[1]*14+vy(dv),lab,{anchor:anchorOf(dv[0])});
 }
 // b0 (turbine, at LE) or b2 (pump, at TE): dimension on the outer side of the large-radius edge, label beside it
 {const tb=M.machine==='turbine',a=P(tb?M.leH:M.teH),b=P(tb?M.leS:M.teS),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],e=unit(a,b);
  let n=[-e[1],e[0]];if((mid[0]-cen[0])*n[0]+(mid[1]-cen[1])*n[1]<0)n=[-n[0],-n[1]];
  const a1=off(a,n,14),b1=off(b,n,14),id=tb?'b0':'b2',str=id+' = '+f(M.b)+' mm',ae=anchorOf(e[0]),ah=anchorOf(-e[0]);
  parts[id]=line(a,off(a,n,18),1)+line(b,off(b,n,18),1)+dim(a1[0],a1[1],b1[0],b1[1])
   +tryPut([[b1[0]+e[0]*10,b1[1]+e[1]*10+4,ae],[a1[0]-e[0]*10,a1[1]-e[1]*10+4,ah],[mid[0]+n[0]*30,mid[1]+n[1]*30+vy(n),anchorOf(n[0])]],str,{italic:true});}
 // r1 and r2: vertical dimensions from the axis to the edge mid point, beside the edge on its outer side
 for(const [id,h,t,rr] of [['r1',M.leH,M.leS,M.r1],['r2',M.teH,M.teS,M.r2]]){
  const a=P(h),b=P(t),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],right=mid[0]>=cen[0],x=right?Math.max(a[0],b[0])+14:Math.min(a[0],b[0])-14;
  const one=Math.abs(rr.hub-rr.shroud)<.05,lab=id+' = '+f(rr.mid)+' mm'+(one?'':'\n(hub '+f(rr.hub)+', shroud '+f(rr.shroud)+')');
  const ly=Math.min(Ya-(one?10:26),(Ya+mid[1])/2+(one?4:-4)),lx=x+(right?6:-6),an=right?'start':'end';
  parts[id]=line(mid,[x+(right?6:-6),mid[1]],1)+dim(x,Ya,x,mid[1])+tryPut([[lx,ly,an],[lx,ly-30,an],[lx,ly+30,an]],lab,{italic:true});
 }
 const U=[.5,.4,.6,.3,.7,.25,.75,.2,.8];
 // span lines and arrow
 {let sp='';M.layers.filter(v=>v>0&&v<1).forEach(v=>{sp+=`<path d="${path(crv(lay(v)))}" fill="none" stroke="${CC}" stroke-width="1" stroke-dasharray="5 4"/>`});
  let us=U.find(u=>{const h=P(M.hub(u)),t=P(M.shroud(u)),dv=unit(h,t);return!hit(box(t[0]+dv[0]*10,t[1]+dv[1]*10+4,'1 span',anchorOf(dv[0])))&&!hit(box(h[0]-dv[0]*10,h[1]-dv[1]*10+4,'0',anchorOf(-dv[0])))});if(us==null)us=.35;
  const h=P(M.hub(us)),t=P(M.shroud(us)),dv=unit(h,t);
  parts.span=sp+arrow(h[0],h[1],t[0],t[1],1.8)+put(h[0]-dv[0]*10,h[1]-dv[1]*10+4,'0',{anchor:anchorOf(-dv[0])})+put(t[0]+dv[0]*10,t[1]+dv[1]*10+4,'1 span',{anchor:anchorOf(dv[0])});}
 // hub and shroud
 for(const [id,fn,other,lab] of [['hub',M.hub,M.shroud,'Hub'],['shroud',M.shroud,M.hub,'Shroud']]){
  parts[id]=`<path class="w" d="${path(id==='hub'?hubS:shrS)}" fill="none" stroke="${CC}" stroke-width="2.6"/>`+tryPut(U.map(u=>{const p=P(fn(u)),q=P(other(u)),dv=unit(q,p);return[p[0]+dv[0]*14,p[1]+dv[1]*14+vy(dv),anchorOf(dv[0])]}),lab);
 }
 // m along the mid layer
 {const c=crv(lay(.5),.08,.86),e=P(lay(.5)(.86)),e2=P(lay(.5)(.92));
  parts.m=`<path class="w" d="${path(c)}" fill="none" stroke="${CC}" stroke-width="2.4"/>`+arrow(e[0],e[1],e2[0],e2[1],2.4)
   +tryPut([.6,.7,.5,.4,.75].map(u=>{const q=P(lay(.5)(u)),h=P(M.hub(u)),dv=unit(h,q);return[q[0]+dv[0]*12,q[1]+dv[1]*12+4,anchorOf(dv[0])]}),'m',{italic:true});}
 // draw order: regions, span, m, walls, edges, dimensions (labels were placed above)
 for(const id of ['inlet','outlet','span','m','hub','shroud','le','te',M.machine==='turbine'?'b0':'b2','r1','r2'])s+=g(id,parts[id]);
 return s+'</svg>';
}

/* ---------- figure 2: blade-to-blade view (conformal: x = theta, y = M') ---------- */
function figB2B(M){
 const W=600,Hh=400,mid=M.mid,N=mid.mp.length,p=TAU/M.Z,nb=3;
 const side=k=>{const a=[],b=[];for(let i=0;i<N;i++){const r=Math.max(mid.P[i][1],1e-6),h=mid.thick[i]/(2*r),t=mid.theta[i]+k*p;a.push([t-h,mid.mp[i]]);b.push([t+h,mid.mp[i]])}return[a,b]};
 const cam=k=>mid.theta.map((t,i)=>[t+k*p,mid.mp[i]]);
 const ths=[];for(let k=0;k<nb;k++)cam(k).forEach(q=>ths.push(q[0]));
 const t0=Math.min(...ths),t1=Math.max(...ths),m0=0,m1=mid.mp[N-1]||1;
 const L=70,R=60,TOP=96,BOT=70,sc=Math.min((W-L-R)/((t1-t0)||1),(Hh-TOP-BOT)/(m1-m0));
 const ox=L+((W-L-R)-(t1-t0)*sc)/2,oy=Hh-BOT-((Hh-TOP-BOT)-(m1-m0)*sc)/2;
 const X=t=>ox+(t-t0)*sc,Y=q=>oy-(q-m0)*sc,P=q=>[X(q[0]),Y(q[1])];
 let s=svgOpen('Blade-to-blade view: blade angle beta, theta and wrap angle, thickness, pitch, blade count, throat');
 const le=P(cam(0)[0]),te=P(cam(0)[N-1]);
 s+=`<g class="base">${arrow(26,Hh-40,26,Hh-150,1.6)}${txt(34,Hh-140,'m (meridional)')}${arrow(W-170,Hh-18,W-80,Hh-18,1.6)}${txt(W-74,Hh-14,'+θ')}`+
  [0,1,2].map(k=>`<path d="${path(cam(k).map(P))}" fill="none" stroke="${CC}" stroke-width="1" stroke-dasharray="4 3" opacity=".7"/>`).join('')+
  txt(le[0],le[1]+16,'LE',{bold:true,anchor:'middle'})+txt(te[0]+(M.betaTE>=0?-12:12),te[1]+4,'TE',{bold:true,anchor:M.betaTE>=0?'end':'start'})+'</g>';
 // thickness: the blades themselves
 const iq=Math.round(N*.4),c1=P(cam(1)[iq]);
 s+=g('t',[0,1,2].map(k=>{const [a,b]=side(k);return`<path class="w" d="${path(a.map(P).concat(b.slice().reverse().map(P)),true)}" fill="${CC}" fill-opacity=".45" stroke="${CC}" stroke-width="1.2"/>`}).join('')
  +line(c1,[c1[0]+46,c1[1]+8],1)+txt(c1[0]+50,c1[1]+12,'t = '+f(mid.thick[iq])+' mm',{italic:true}),'t, blade thickness');
 // beta at LE and TE of blade 0: meridional reference and metal direction
 // both drawn on the downstream side (up), where the camber line continues
 const ang=(q,b,R2,lab)=>{const ref=[q[0],q[1]-R2-26],dir=[q[0]+(R2+26)*Math.sin(b/D),q[1]-(R2+26)*Math.cos(b/D)],lx=q[0]+(b>=0?-8:8);
  return line(q,ref,1.4,'stroke-dasharray="5 4"')+line(q,dir,2,'class="w"')+arc(q[0],q[1],R2,0,b)+txt(lx,q[1]-R2-12,lab,{italic:true,anchor:b>=0?'end':'start'})};
 s+=g('beta',ang(le,M.betaLE,40,'β LE = '+sg(M.betaLE)+'°')+ang(te,M.betaTE,30,'β TE = '+sg(M.betaTE)+'°'),'Beta, blade angle');
 // theta / wrap: horizontal dimension below the LE
 {const yb=Math.max(le[1],te[1])+30;s+=g('theta',line(le,[le[0],yb+6],1,'stroke-dasharray="2 3"')+line(te,[te[0],yb+6],1,'stroke-dasharray="2 3"')
  +(Math.abs(te[0]-le[0])>12?dim(le[0],yb,te[0],yb):'')+txt((le[0]+te[0])/2,yb+18,'Δθ (wrap) = '+sg(M.wrap)+'°',{italic:true,anchor:'middle'}),'Theta and wrap angle');}
 // pitch: camber to camber at mid M'
 {const i=Math.round(N*.55),a=P(cam(1)[i]),b=P(cam(2)[i]),r=mid.P[i][1];
  s+=g('pitch',dim(a[0]+2,a[1],b[0]-2,b[1])+txt((a[0]+b[0])/2,a[1]-28,'s = 2πr/Z\n= '+f(TAU*r/M.Z)+' mm',{italic:true,anchor:'middle'})+txt(W-16,30,'Z = '+M.Z+' blades',{anchor:'end'}),'s, pitch, and Z, blade count');}
 // throat: from the TE of blade 1 to the nearest point of blade 0 or 2
 {const tq=cam(1)[N-1],cand=[];[0,2].forEach(k=>side(k).forEach(sd=>sd.forEach(q=>cand.push(q))));
  let best=cand[0],bd=1e9;for(const q of cand){const dd=Math.hypot(q[0]-tq[0],q[1]-tq[1]);if(dd<bd){bd=dd;best=q}}
  const a=P(tq),b=P(best),mm=[(a[0]+b[0])/2,(a[1]+b[1])/2],up=b[1]<a[1];
  s+=g('throat',`<circle cx="${f(a[0])}" cy="${f(a[1])}" r="3" fill="${CC}"/>`+line(a,b,2.4,'class="w"')+txt(mm[0],mm[1]+(up?-10:20),'throat',{anchor:'middle'}),'Throat');}
 return s+'</svg>';
}

/* ---------- figure 3: velocity triangles at LE and TE ---------- */
function figTriangles(M){
 const W=600,Hh=400,F=M.flow||EXAMPLE_FLOW,PW=300,top=150,bot=110,mg=40,num=!!M.flow;
 const pts=e=>[[0,0],[e.U,0],[e.Cu,e.Cm]],ex=[F.le,F.te].map(e=>{const p=pts(e),xs=p.map(q=>q[0]);return{w:Math.max(...xs)-Math.min(...xs),h:Math.max(...p.map(q=>q[1])),min:Math.min(...xs)}});
 const sc=Math.min(...ex.map(e=>Math.min((PW-2*mg)/(e.w||1),(Hh-top-bot)/(e.h||1))));
 let s=svgOpen('Velocity triangles at the leading and trailing edges: U, C, W, Cm, Cu, flow beta and incidence');
 s+=`<g class="base">${line([PW,20],[PW,Hh-20],1,'stroke-dasharray="2 4" opacity=".5"')}${arrow(16,262,16,216,1.4)}${txt(22,222,'m')}${arrow(16,262,58,262,1.4)}${txt(62,266,'+\u03b8')}</g>`;
 const lab=(id,x,y,str,o)=>g(id,txt(x,y,str,o));
 [['LE','Leading edge (LE)',F.le,ex[0],'i','incidence i'],['TE','Trailing edge (TE)',F.te,ex[1],'\u03b4','deviation \u03b4']].forEach(([k,title,e,b,inc,incName],j)=>{
  const x0=j*PW+(PW-b.w*sc)/2-b.min*sc,y0=Hh-bot,Pt=q=>[x0+q[0]*sc,y0-q[1]*sc],O=Pt([0,0]),Ut=Pt([e.U,0]),A=Pt([e.Cu,e.Cm]),foot=Pt([e.Cu,0]);
  const Wu=e.Cu-e.U,Wm=Math.hypot(Wu,e.Cm),Cmag=Math.hypot(e.Cu,e.Cm),fb=Math.atan2(Wu,e.Cm)*D,mb=e.metal,cx=j*PW+PW/2,lx=j*PW+44;
  s+=`<g class="base">${txt(cx,30,title,{bold:true,anchor:'middle'})}${line(Ut,[Ut[0],Ut[1]-80],1.2,'stroke-dasharray="5 4"')}</g>`;
  // angle values: a short legend under the title
  s+=lab('flow_beta',lx,62,'flow \u03b2 = '+sg(fb)+'\u00b0',{italic:true})+lab('incidence',lx,80,'metal \u03b2 = '+sg(mb)+'\u00b0 (dotted)')+lab('incidence',lx,98,incName+' = flow \u2212 metal = '+sg(fb-mb)+'\u00b0',{italic:true});
  s+=g('U',arrow(O[0],O[1],Ut[0],Ut[1],2.6)+txt((O[0]+Ut[0])/2,O[1]+18,'U',{bold:true,italic:true,anchor:'middle'}),'U at '+k);
  // C label on the side away from W; Cm label low, on the side away from the U tip
  const cn=(()=>{const dx=A[0]-O[0],dy=A[1]-O[1],L2=Math.hypot(dx,dy)||1;let n=[dy/L2,-dx/L2];if(n[0]*(Ut[0]-O[0])+n[1]*(Ut[1]-O[1])>0)n=[-n[0],-n[1]];return n})();
  const cp=[O[0]+(A[0]-O[0])*.62+cn[0]*14,O[1]+(A[1]-O[1])*.62+cn[1]*14+4];
  s+=g('C',arrow(O[0],O[1],A[0],A[1],2.6)+txt(cp[0],cp[1],'C',{bold:true,italic:true,anchor:anchorOf(cn[0])}),'C at '+k);
  const wn=(()=>{const dx=A[0]-Ut[0],dy=A[1]-Ut[1],L2=Math.hypot(dx,dy)||1;let n=[dy/L2,-dx/L2];if((n[0]*(O[0]-Ut[0])+n[1]*(O[1]-Ut[1]))>0)n=[-n[0],-n[1]];return n})();
  const wp=[Ut[0]+(A[0]-Ut[0])*.88+wn[0]*12,Ut[1]+(A[1]-Ut[1])*.88+wn[1]*12+4];
  s+=g('W',arrow(Ut[0],Ut[1],A[0],A[1],2.6)+txt(wp[0],wp[1],'W',{bold:true,italic:true,anchor:anchorOf(wn[0])}),'W at '+k);
  const cmLeft=A[0]<Ut[0]-1,cmX=Math.abs(A[0]-O[0])<6?A[0]+(cmLeft?-22:22):A[0]+(cmLeft?-6:6);
  s+=g('Cm',line(foot,A,2,'class="w" stroke-dasharray="6 4"')+txt(cmX,foot[1]-(foot[1]-A[1])*.3+4,'Cm',{italic:true,anchor:cmLeft?'end':'start'}),'Cm at '+k);
  s+=g('Cu',(Math.abs(e.Cu*sc)>8?dim(O[0],O[1]+30,foot[0],O[1]+30):line([O[0]-4,O[1]+30],[O[0]+4,O[1]+30],1.6))+txt((O[0]+foot[0])/2,O[1]+46,Math.abs(e.Cu*sc)>8?'Cu':'Cu = 0',{italic:true,anchor:'middle'}),'Cu at '+k);
  // metal direction (dotted) and the two angle arcs at the U tip, measured from the meridional direction
  const Lm=80,md=[Ut[0]+Lm*Math.sin(mb/D),Ut[1]-Lm*Math.cos(mb/D)],mid=(mb+fb)/2;
  s+=g('flow_beta',arc(Ut[0],Ut[1],30,0,fb)+txt(Ut[0]+44*Math.sin(fb/2/D),Ut[1]-44*Math.cos(fb/2/D)+5,'\u03b2',{italic:true,anchor:'middle'}),'Flow beta at '+k);
  s+=g('incidence',line(Ut,md,1.8,'class="w" stroke-dasharray="2 4"')+arc(Ut[0],Ut[1],58,mb,fb)+txt(Ut[0]+70*Math.sin(mid/D),Ut[1]-70*Math.cos(mid/D)+4,inc,{italic:true,anchor:'middle'}),(j?'Deviation':'Incidence')+' at '+k);
  // values in m/s
  const vy=Hh-34,col=[j*PW+22,j*PW+112,j*PW+202];
  s+=lab('U',col[0],vy,'U = '+(num?e.U.toFixed(2):'\u2026'))+lab('Cm',col[1],vy,'Cm = '+(num?e.Cm.toFixed(2):'\u2026'))+lab('Cu',col[2],vy,'Cu = '+(num?e.Cu.toFixed(2):'\u2026'))
   +lab('C',col[0],vy+18,'C = '+(num?Cmag.toFixed(2):'\u2026'))+lab('W',col[1],vy+18,'W = '+(num?Wm.toFixed(2):'\u2026'))+`<g class="base">${txt(col[2],vy+18,num?'m/s, r = '+f(e.r)+' mm':'schematic')}</g>`;
 });
 return s+'</svg>';
}
const BUILDERS={meridional:figMeridional,blade_to_blade:figB2B,triangles:figTriangles};
const svg=(fig,M)=>BUILDERS[FIG_ALIAS[fig]||fig](M||model());

/* ---------- value line for the explanation panel ---------- */
function valueOf(id,M){
 const F=M.flow,le=F&&F.le,te=F&&F.te,two=(a,b,u)=>'LE '+a.toFixed(2)+', TE '+b.toFixed(2)+' '+u;
 const v={axis:'All lengths in mm; axis +Z.',r1:'r1 = '+f(M.r1.mid)+' mm at mid span (hub '+f(M.r1.hub)+', shroud '+f(M.r1.shroud)+').',
  r2:'r2 = '+f(M.r2.mid)+' mm at mid span (hub '+f(M.r2.hub)+', shroud '+f(M.r2.shroud)+').',b0:'b0 = '+f(M.b)+' mm.',b2:'b2 = '+f(M.b)+' mm.',
  span:'Layers at span '+M.layers.map(x=>+x.toFixed(3)).join(', ')+'.',m:'Mid-layer length m = '+f(M.mid.length)+' mm from LE to TE.',
  inlet:'Inlet extension '+f(M.ext[0]||0)+' mm.',outlet:'Outlet extension '+f(M.ext[1]||0)+' mm.',
  beta:'Mid layer: β LE = '+sg(M.betaLE)+'°, β TE = '+sg(M.betaTE)+'°.',theta:'Mid layer: wrap angle Δθ = '+sg(M.wrap)+'°.',
  t:'Mid layer: t from '+f(Math.min(...M.mid.thick))+' to '+f(Math.max(...M.mid.thick))+' mm.',pitch:'Z = '+M.Z+'. Mid layer: s = '+f(TAU*M.mid.P[0][1]/M.Z)+' mm at LE, '+f(TAU*M.mid.P[M.mid.P.length-1][1]/M.Z)+' mm at TE.',
  throat:'Not computed by this tool.'};
 if(F){v.U=two(le.U,te.U,'m/s.');v.Cm=two(le.Cm,te.Cm,'m/s.');v.Cu=two(le.Cu,te.Cu,'m/s.');
  v.C=two(Math.hypot(le.Cu,le.Cm),Math.hypot(te.Cu,te.Cm),'m/s.');v.W=two(Math.hypot(le.Cu-le.U,le.Cm),Math.hypot(te.Cu-te.U,te.Cm),'m/s.');
  v.flow_beta='LE '+sg(le.beta)+'°, TE '+sg(te.beta)+'°.';v.incidence='Incidence at LE '+sg(le.beta-le.metal)+'°; deviation at TE '+sg(te.beta-te.metal)+'°.';
  if(typeof F.E==='number')v.Cu+=' E = '+F.E.toFixed(1)+' J/kg.'}
 return v[id]||'';
}

/* ---------- DOM ---------- */
const CSS=`.tbl{color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:6px;display:flex;flex-direction:column;min-width:0;font:13px/1.45 Arial,Helvetica,sans-serif}
.tbl-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line)}
.tbl-head h2{font-size:14px;margin:0 12px 0 0}
.tbl button{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:4px 10px;cursor:pointer}
.tbl button:focus-visible,.tbl input:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.tbl button[aria-selected="true"],.tbl button[aria-pressed="true"]{background:var(--accent);border-color:var(--accent);color:var(--primary-ink,var(--panel))}
.tbl-close{margin-left:auto}
.tbl-src{padding:4px 12px;color:var(--muted);font-size:12px;border-bottom:1px solid var(--line)}
.tbl-body{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(240px,1fr);min-height:0}
@media (max-width:820px){.tbl-body{grid-template-columns:minmax(0,1fr)}}
.tbl-fig{padding:10px;border-right:1px solid var(--line);min-width:0}
.tbl-fig svg{display:block;width:100%;height:auto;font-family:Arial,Helvetica,sans-serif}
.tbl-fig svg text{fill:currentColor;font-size:13px}
.tbl-fig .base{color:var(--ink)}
.tbl-fig [data-t]{color:var(--muted);cursor:pointer;outline:none}
.tbl-fig [data-t]:hover{color:var(--ink)}
.tbl-fig [data-t].on{color:var(--accent)}
.tbl-fig [data-t].on .w{stroke-width:3.4}
.tbl-fig [data-t]:focus-visible{color:var(--accent);text-decoration:underline}
.tbl-cap{color:var(--muted);font-size:12px;margin:6px 2px 0}
.tbl-side{display:flex;flex-direction:column;gap:10px;padding:10px 12px;min-width:0}
.tbl-exp h3{margin:0;font-size:17px;color:var(--accent)}
.tbl-exp h4{margin:8px 0 2px;font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.tbl-exp p{margin:0}
.tbl-val{color:var(--ink);font-weight:700}
.tbl-idx{border-top:1px solid var(--line);padding-top:8px;display:flex;flex-direction:column;gap:6px;min-height:0}
.tbl-idx input{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:4px 8px}
.tbl-idx h5{margin:6px 0 2px;font-size:12px;color:var(--muted)}
.tbl-list{display:flex;flex-wrap:wrap;gap:4px}
.tbl-list button{font-size:12px;padding:3px 8px}
.tbl-none{color:var(--muted);font-size:12px}
.tbl-conv{border-top:1px solid var(--line);padding:6px 12px 10px;font-size:12px}
.tbl-conv summary{cursor:pointer;color:var(--ink);font-weight:700;padding:4px 0}
.tbl-conv ul{margin:4px 0 0 18px;padding:0}`;
function injectStyle(doc){if(doc.getElementById('tblearn-style'))return;const st=doc.createElement('style');st.id='tblearn-style';st.textContent=CSS;doc.head.appendChild(st)}
function open(container,opts={}){
 if(!container||!container.ownerDocument)throw Error('TBLearn.open needs a container element.');
 const doc=container.ownerDocument;injectStyle(doc);
 const M=model(opts.design,opts.flow),terms=TERMS.filter(t=>t.machines.includes(M.machine));
 const el=(tag,cls,attrs={},text)=>{const e=doc.createElement(tag);if(cls)e.className=cls;for(const k in attrs)e.setAttribute(k,attrs[k]);if(text!=null)e.textContent=text;return e};
 const rootEl=el('section','tbl',{role:'region','aria-label':'Learn the basics',tabindex:'-1'});
 const head=el('div','tbl-head'),tabs=el('div','',{role:'tablist','aria-label':'Figures'});
 head.append(el('h2','',{},'Terms and figures'),tabs);
 if(typeof opts.onCourse==='function'){const b=el('button','',{type:'button'},'Course');b.addEventListener('click',()=>opts.onCourse());head.append(b)}
 const closeBtn=el('button','tbl-close',{type:'button','aria-label':'Close the tutorial (Escape)'},'Close');head.append(closeBtn);
 const src=el('div','tbl-src',{},M.example?'Example values: radial_turbine preset, mid layer. Velocity triangles from its example design point ('+EXAMPLE_FLOW.inputs+').'
  :'Values from the current design'+(M.name?' ('+M.name+')':'')+', mid layer.'+(M.flowSchematic?' Velocity triangles are schematic: enable the design point to see your values.':''));
 const body=el('div','tbl-body'),figBox=el('div','tbl-fig'),figHost=el('div','',{'data-role':'figure'}),cap=el('p','tbl-cap');figBox.append(figHost,cap);
 const side=el('div','tbl-side'),exp=el('div','tbl-exp',{'aria-live':'polite'}),h3=el('h3'),pw=el('p'),py=el('p'),pv=el('p','tbl-val');
 exp.append(h3,el('h4','',{},'What it is'),pw,el('h4','',{},'Why it matters'),py,pv);
 const showBtn=el('button','tbl-show',{type:'button'},'Show in the app');if(typeof opts.onShow!=='function'){showBtn.disabled=true;showBtn.title='Not available here'}
 const idx=el('div','tbl-idx'),search=el('input','',{type:'search',placeholder:'Search terms','aria-label':'Search terms'}),list=el('div','',{'data-role':'index'});
 idx.append(search,list);side.append(exp,showBtn,idx);body.append(figBox,side);
 const conv=el('details','tbl-conv'),ul=el('ul');conv.append(el('summary','',{},'Conventions in this tool'),ul);CONVENTIONS.forEach(c=>ul.append(el('li','',{},c)));
 rootEl.append(head,src,body,conv);container.appendChild(rootEl);
 const state={fig:null,term:null,closed:false};
 FIGURES.forEach(F=>{const b=el('button','',{type:'button',role:'tab','data-fig':F.id,'aria-selected':'false'},F.name);b.addEventListener('click',()=>show(F.id));tabs.append(b)});
 function renderList(){
  const q=search.value.trim().toLowerCase();list.textContent='';let n=0;
  for(const F of FIGURES){const hits=terms.filter(t=>t.figure===F.id&&(!q||(t.label+' '+t.title+' '+t.what+' '+t.why+' '+t.id).toLowerCase().includes(q)));if(!hits.length)continue;
   list.append(el('h5','',{},F.name));const box=el('div','tbl-list');list.append(box);
   for(const t of hits){n++;const b=el('button','',{type:'button','data-term':t.id,'aria-pressed':String(t.id===state.term)},t.label);b.addEventListener('click',()=>show(t.figure,t.id));box.append(b)}}
  if(!n)list.append(el('p','tbl-none',{},'No term matches.'));
 }
 function select(id){
  const t=terms.find(q=>q.id===id);if(!t)return;state.term=id;
  figHost.querySelectorAll('[data-t]').forEach(e=>{const on=e.getAttribute('data-t')===id;e.classList.toggle('on',on);e.setAttribute('aria-pressed',String(on))});
  list.querySelectorAll('[data-term]').forEach(b=>b.setAttribute('aria-pressed',String(b.getAttribute('data-term')===id)));
  h3.textContent=t.title;pw.textContent=t.what;py.textContent=t.why;pv.textContent=valueOf(id,M)?(M.example?'Example: ':'This design: ')+valueOf(id,M):'';
  if(opts.onSelect)opts.onSelect(t);
 }
 function show(topic,term){
  if(state.closed)return api;
  if(term==='b0'&&M.machine==='pump')term='b2';if(term==='b2'&&M.machine==='turbine')term='b0';
  const tt=term&&terms.find(q=>q.id===term);let fig=FIG_ALIAS[topic]||topic;if(!BUILDERS[fig])fig=tt?tt.figure:(state.fig||'meridional');if(tt&&tt.figure!==fig)fig=tt.figure;
  if(fig!==state.fig){state.fig=fig;figHost.innerHTML=svg(fig,M);cap.textContent=FIGURES.find(F=>F.id===fig).caption;
   tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-selected',String(b.getAttribute('data-fig')===fig)));
   figHost.querySelectorAll('[data-t]').forEach(e=>{const id=e.getAttribute('data-t');e.addEventListener('click',()=>select(id));
    e.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();select(id)}})})}
  renderList();select(tt?tt.id:(DEFAULT_TERM[fig]||(M.machine==='pump'?'b2':'b0')));return api;
 }
 function close(){if(state.closed)return;state.closed=true;rootEl.removeEventListener('keydown',onKey);rootEl.remove();if(opts.onClose)opts.onClose()}
 function onKey(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}}
 rootEl.addEventListener('keydown',onKey);closeBtn.addEventListener('click',close);search.addEventListener('input',renderList);
 showBtn.addEventListener('click',()=>{const t=terms.find(q=>q.id===state.term);if(t&&opts.onShow)opts.onShow({id:t.id,figure:t.figure,step:t.step,title:t.title})});
 const api={close,show,element:rootEl,state:()=>({figure:state.fig,term:state.term,closed:state.closed})};
 show(opts.topic||opts.figure,opts.term);if(opts.focus!==false)(tabs.querySelector('[aria-selected="true"]')||rootEl).focus();
 return api;
}

root.TBLearn={open,model,svg,valueOf,TERMS,FIGURES,CONVENTIONS,EXAMPLE_DESIGN,EXAMPLE_FLOW};
if(typeof module!=='undefined')module.exports=root.TBLearn;
})(typeof window!=='undefined'?window:globalThis);
