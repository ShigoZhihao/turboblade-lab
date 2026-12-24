/* Course: the shared part of the interactive chapters of "Learn the basics".
   - Shapes (no DOM): stream sheets, the unrolling map and blade grids, all taken from BladeGeometry.sample.
   - Drawing primitives and ready-made pictures: side cut, flat chart, plot, velocity triangle.
   - TBCourse.add(chapter, sources): each file web/course/chNN_*.js adds one chapter. The file order is the chapter order.
   web/course_view.js draws the scenes and connects the controls. Everything here runs under Node for tests/course_content.js.
   Lengths mm. Axis +Z. beta is signed from the meridional direction toward +theta. Colours are theme role names.

   A chapter: {id, title, goal, cover:[step, state], state, steps}.
   A step: {id, title, body:[paragraph], controls, refs:[topic id], start, scene(state), now(state), quiz}.
   Text marks: [[role|words]] gives the words the colour of that role in the pictures.
   scene(state) returns {main:{prims, cam or box, lock}, side:[{title, note, box, prims}]}. The number of side pictures of a step is fixed.
   cam: a turnable 3-D picture. box [x0,y0,x1,y1]: a flat picture. lock 0..1: how much the turn by the reader is switched off.
   now(state) is one sentence about what the reader sees at this moment. */
(function(root){'use strict';
const G=root.BladeGeometry,H=root.BladeHydraulics,PRESETS=root.PRESETS,V=G.V;
const TAU=2*Math.PI,RAD=Math.PI/180,DEG=180/Math.PI;
const lerp=G.lerp,lin=G.lin,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),smooth=x=>x*x*(3-2*x);
const fx=(x,n=1)=>(Math.abs(x)<.5*10**-n?0:x).toFixed(n).replace('-','−');

/* ---------- 1. shapes ---------- */
// One meaning, one colour, in every picture of every chapter.
const ROLE={blade:'accent',sheet:'signal',theta:'warn',m:'ok',ink:'ink',wall:'guide',U:'warn',C:'ink',W:'signal'};
const MACHINES={axial:{preset:'axial_pump',name:'Axial pump',yaw:-1.25,pitch:.42},radial:{preset:'radial_pump',name:'Radial pump',yaw:-1.25,pitch:-.62}};
const memo=new Map();
function cached(key,make){if(!memo.has(key)){if(memo.size>60)memo.clear();memo.set(key,make())}return memo.get(key)}
const designOf=id=>cached('design/'+id,()=>G.normalize(PRESETS[MACHINES[id].preset]));
// One layer of a design. The designs here are never changed after they are made, so each layer is sampled once.
const rows=new WeakMap();
function rowAt(d,v){
 if(!rows.has(d))rows.set(d,new Map());const m=rows.get(d);
 if(!m.has(v)){const g=G.sample(d,0,[v-.01,v,v+.01]);m.set(v,{u:g.actual_u[1],mer:g.meridional[1],theta:g.theta[1],beta:g.beta[1],t:g.thickness[1],m:g.m[1],mp:g.mprime[1]})}
 return m.get(v);
}

/* A stream sheet: the surface of revolution at span v, continued before the LE and after the TE.
   Station i holds the meridional point, m' (zero at the LE) and the camber angle c (zero at mid chord). */
function sheet(d,v){
 const q=rowAt(d,v),n=q.mer.length,ext=.16*q.m[n-1],K=5,st=[];
 const c0=q.theta[Math.floor(n/2)],dir=(a,b)=>V.unit(V.sub(b,a)),t0=dir(q.mer[1],q.mer[0]),t1=dir(q.mer[n-2],q.mer[n-1]);
 for(let k=K;k>0;k--)st.push({p:V.add(q.mer[0],V.mul(t0,ext*k/K)),c:q.theta[0]-c0});
 q.mer.forEach((p,i)=>st.push({p,c:q.theta[i]-c0,i}));
 for(let k=1;k<=K;k++)st.push({p:V.add(q.mer[n-1],V.mul(t1,ext*k/K)),c:q.theta[n-1]-c0});
 let mp=0;st.forEach((s,k)=>{if(k){const a=st[k-1];s.dm=V.norm(V.sub(s.p,a.p));s.dmp=.5*(1/a.p[1]+1/s.p[1])*s.dm;mp+=s.dmp}else s.dm=s.dmp=0;s.mp=mp});
 const zero=st[K].mp;st.forEach(s=>s.mp-=zero);
 st.forEach((s,k)=>{const a=st[Math.max(0,k-1)].p,b=st[Math.min(st.length-1,k+1)].p;s.psi=Math.atan2(b[0]-a[0],b[1]-a[1])});
 for(let k=1;k<st.length;k++)st[k].psi+=TAU*Math.round((st[k-1].psi-st[k].psi)/TAU);
 const mid=K+Math.floor(n/2);
 return{st,row:q,K,mid,R:st[mid].p[1],Z:d.blade_count,c0,mpTE:st[K+n-1].mp};
}
function lookup(sh,mp,key){
 const s=sh.st;let i=0;while(i<s.length-2&&s[i+1].mp<mp)i++;const w=(mp-s[i].mp)/(s[i+1].mp-s[i].mp);return key(s[i],i)+(key(s[i+1],i+1)-key(s[i],i))*w;
}
/* The unrolling map. s = 0 gives the true place in the machine; s = 1 gives the flat chart x = R theta, y = R m'.
   In between, each circle keeps its middle at angle th0 and loses its curvature evenly, and the meridional line
   turns into a straight line. So nothing jumps and the end states are exact. */
function unroll(sh,s,th0){
 const st=sh.st,N=st.length,pr=new Array(N),pz=new Array(N),pm=st[sh.mid].psi,mid=sh.mid;
 pr[mid]=st[mid].p[1];pz[mid]=st[mid].p[0];
 const step=k=>{const a=st[k-1],b=st[k],psi=s?lerp((a.psi+b.psi)/2,pm,s):0,len=lerp(b.dm,sh.R*b.dmp,s);return s?[len*Math.cos(psi),len*Math.sin(psi)]:[b.p[1]-a.p[1],b.p[0]-a.p[0]]};
 for(let k=mid+1;k<N;k++){const q=step(k);pr[k]=pr[k-1]+q[0];pz[k]=pz[k-1]+q[1]}
 for(let k=mid;k>0;k--){const q=step(k);pr[k-1]=pr[k]-q[0];pz[k-1]=pz[k]-q[1]}
 const C=Math.cos(th0),S=Math.sin(th0),k=1-s;
 return(th,mp)=>{
  const R=lookup(sh,mp,(_,i)=>pr[i]),z=lookup(sh,mp,(_,i)=>pz[i]),w=lerp(lookup(sh,mp,q=>q.p[1]),sh.R,s);
  const off=k<1e-5?w*th:w/k*Math.sin(k*th),sag=k<1e-5?0:w/k*(1-Math.cos(k*th));
  return[(R-sag)*C-off*S,(R-sag)*S+off*C,z]};
}
// Camera pitch that looks straight at the flat chart, and the wall (hub or shroud) on the viewer's side.
const flatPitch=sh=>{const p=sh.st[sh.mid].psi;return Math.atan2(-Math.cos(p),Math.sin(p))};
function viewerSide(d){const sh=sheet(d,.5),p=flatPitch(sh),i=.5,h=G.merEval(d.hub,d.meridional_types.hub)(i),s=G.merEval(d.shroud,d.meridional_types.shroud)(i);
 return Math.cos(p)*(s[1]-h[1])+Math.sin(p)*(s[0]-h[0])>0?'shroud':'hub'}
/* Blade section on a sheet, in (theta, m'), theta from mid chord. Half the thickness goes to each side of the camber
   line, at right angles to it. The chart keeps right angles, so the offset is t/(2r) along the normal there. */
function section(sh){
 const q=sh.row,a=[],b=[],c=[];
 q.mer.forEach((p,i)=>{const h=q.t[i]/(2*p[1]),B=q.beta[i]*RAD,th=q.theta[i]-sh.c0,m=q.mp[i];c.push([th,m]);
  a.push([th-h*Math.cos(B),m+h*Math.sin(B)]);b.push([th+h*Math.cos(B),m-h*Math.sin(B)])});
 return{a,b,c};
}
const bladeGrid=(d,layers=lin(7),nc=29)=>{const g=G.sample(Object.assign(G.clone(d),{chord_samples:nc}),0,layers);return g};
const turn=(p,a)=>{const c=Math.cos(a),s=Math.sin(a);return[c*p[0]-s*p[1],s*p[0]+c*p[1],p[2]]};
const at=(p,th)=>[p[1]*Math.cos(th),p[1]*Math.sin(th),p[0]];

/* Drawing primitives. k: poly, line, dot, arrow, text. p: points. c: role. a: opacity. top: draw after the sorted parts. */
const poly=(p,c,a=1,o={})=>Object.assign({k:'poly',p,c,a},o);
const line=(p,c,w=1.5,o={})=>Object.assign({k:'line',p,c,w},o);
const arrow=(p,q,c,o={})=>Object.assign({k:'arrow',p:[p,q],c,w:2.4,top:true},o);
const dot=(p,c,r=5,o={})=>Object.assign({k:'dot',p:[p],c,r,top:true},o);
const text=(p,t,c='ink',o={})=>Object.assign({k:'text',p:[p],t,c,top:true},o);
const quads=(grid,c,a,o)=>{const out=[];for(let j=0;j<grid.length-1;j++)for(let i=0;i<grid[j].length-1;i++)out.push(poly([grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]],c,a,o));return out};
function bladeFaces(g){const L=g.plus.length-1,n=g.plus[0].length-1,col=(k)=>g.plus.map((r,j)=>[r[k],g.minus[j][k]]);
 return[['side 2',g.plus],['side 1',g.minus],['leading edge',col(0)],['trailing edge',col(n)],['hub end',[g.plus[0],g.minus[0]]],['shroud end',[g.plus[L],g.minus[L]]]]}
function blades(d,a=1,o={}){
 const g=cached('grid/'+JSON.stringify([d.beta,d.thickness,d.hub,d.shroud]),()=>bladeGrid(d)),F=bladeFaces(g),out=[],Z=d.blade_count;
 for(let k=0;k<(o.count||Z);k++)for(const f of F)out.push(...quads(f[1].map(r=>r.map(p=>turn(p,(k*TAU/Z)+(o.angle||0)))),'blade',a,{shade:true}));
 return out;
}
function wall(d,which,a,o={}){
 const f=G.merEval(d[which],d.meridional_types[which]),us=lin(o.nu||9),N=o.n||36;
 const fo=G.merEval(d[which==='hub'?'shroud':'hub'],d.meridional_types[which==='hub'?'shroud':'hub']),out=[];
 // away: from the wall into the channel. The painter puts the wall behind the blades when the viewer is on that side.
 for(let j=0;j<us.length-1;j++)for(let i=0;i<N;i++){const t=i*TAU/N,s=(i+1)*TAU/N,p=f(us[j]),q=f(us[j+1]),um=(us[j]+us[j+1])/2,n=V.sub(fo(um),f(um)),tm=(t+s)/2;
  out.push(poly([at(p,t),at(p,s),at(q,s),at(q,t)],'wall',a,{shade:true,away:V.unit([n[1]*Math.cos(tm),n[1]*Math.sin(tm),n[0]])}))}
 return out;
}
const ring=(p,c,w=1,o)=>line(lin(61,0,TAU).map(t=>at(p,t)),c,w,o);
const axis=d=>{const z=[...d.hub,...d.shroud].map(p=>p[0]),a=Math.min(...z)-22,b=Math.max(...z)+22;return[line([[0,0,a],[0,0,b]],'ink',1.2,{dash:[10,4,2,4]}),text([0,0,b],'axis +Z','ink',{dx:6,dy:-4})]};
function bounds(d){const p=[...d.hub,...d.shroud],z=p.map(q=>q[0]);return{center:[0,0,(Math.min(...z)+Math.max(...z))/2],radius:1.12*Math.hypot(Math.max(...p.map(q=>q[1])),(Math.max(...z)-Math.min(...z))/2)}}
// Side picture: the meridional view of the design.
function meridional(d,extra=[]){
 const c=which=>lin(41).map(u=>G.merEval(d[which],d.meridional_types[which])(u)),h=c('hub'),s=c('shroud'),all=h.concat(s),z=all.map(p=>p[0]),r=Math.max(...all.map(p=>p[1]));
 const z0=Math.min(...z),z1=Math.max(...z),pad=.14*Math.max(z1-z0,r);
 return{title:'Meridional view',note:'side cut: axial position across, radius up',box:[z0-pad,-pad*.6,z1+pad*1.3,r+pad*1.7],prims:[poly(h.concat(s.slice().reverse()),'wall',.14),line([[z0-pad,0],[z1+pad,0]],'ink',1,{dash:[10,4,2,4]}),
  line(h,'wall',2.4),line(s,'wall',2.4),text(h[3],'hub','muted',{dy:14,dx:-2}),text(s[3],'shroud','muted',{dy:-9,dx:-2}),...extra]};
}
const layerLine=(d,v)=>rowAt(d,v).mer;
// Where the reader stands: an arrow in the side cut, square to the sheet, on the side from which the flat view is drawn.
function eye(d,v){
 const q=layerLine(d,v),i=Math.floor(q.length*.5),e=V.unit(V.sub(q[i+1],q[i-1])),h=G.merEval(d.hub,d.meridional_types.hub)(.5),s=G.merEval(d.shroud,d.meridional_types.shroud)(.5),w=viewerSide(d)==='shroud'?V.sub(s,h):V.sub(h,s);
 let n=[-e[1],e[0]];if(V.dot(n,w)<0)n=V.mul(n,-1);const L=.9*V.norm(w),a=V.add(q[i],V.mul(n,L*1.25));
 return[arrow(a,V.add(q[i],V.mul(n,L*.12)),'ink'),text(a,'you look from here','ink',{align:'center',dy:-9})];
}
// Side picture: the flat chart around the middle blade.
function chart(sh,o={}){
 const S=section(sh),R=sh.R,pitch=TAU/sh.Z,P=(q,k=0)=>[(q[0]+k*pitch)*R,q[1]*R],prims=[],cs=S.c.map(q=>q[0]),lo=Math.min(...cs),hi=Math.max(...cs),nb=o.neighbours===undefined?1:o.neighbours;
 const xa=(lo-nb*pitch)*R,xb=(hi+nb*pitch)*R,ya=sh.st[0].mp*R,yb=sh.st.at(-1).mp*R,pad=.06*(xb-xa);
 for(let k=-nb;k<=nb;k++)prims.push(poly([...S.a.map(q=>P(q,k)),...S.b.map(q=>P(q,k)).reverse()],'blade',k?.55:.95));
 return{title:'Blade-to-blade view',note:'the sheet laid flat: around the axis across, along the flow up',box:[xa-pad,ya-pad,xb+pad,yb+pad],prims:prims.concat(o.extra||[]),P,S,pitch,R};
}

/* Side or main picture: curves in a frame with numbered axes. o: {x:[min,max], y:[min,max], xl, yl, xt, yt, curves:[{p:[[x,y]], c, w, dash, name, at}],
   marks:[{p:[x,y], c, name}], bands:[{x:[a,b] or y:[a,b], c, name}], aspect}. xlog or ylog: logarithmic axis (give xt, yt). Points outside the frame are cut off. */
function plot(o){
 const W=o.aspect||2.1,X0=0,Y0=0,X1=100*W/2.1*2.1,Y1=100,lg=(v,q)=>q?Math.log10(v):v,mk=(r,q,a,b)=>v=>a+(b-a)*(lg(v,q)-lg(r[0],q))/(lg(r[1],q)-lg(r[0],q)),fxx=mk(o.x,o.xlog,X0,X1),fy=mk(o.y,o.ylog,Y0,Y1),P=p=>[fxx(p[0]),fy(p[1])],pr=[];
 const inside=p=>p[0]>=Math.min(...o.x)-1e-9&&p[0]<=Math.max(...o.x)+1e-9&&p[1]>=Math.min(...o.y)-1e-9&&p[1]<=Math.max(...o.y)+1e-9,ticks=(r,t)=>t||lin(5,r[0],r[1]),lab=v=>String(Number(v.toPrecision(3))).replace('-','−');
 for(const b of o.bands||[]){const x=b.x||o.x,y=b.y||o.y,cl=(v,r)=>clamp(v,Math.min(...r),Math.max(...r)),q=[[cl(x[0],o.x),cl(y[0],o.y)],[cl(x[1],o.x),cl(y[0],o.y)],[cl(x[1],o.x),cl(y[1],o.y)],[cl(x[0],o.x),cl(y[1],o.y)]].map(P);pr.push(poly(q,b.c||'guide',b.a||.18));if(b.name)pr.push(text([(q[0][0]+q[1][0])/2,b.low?q[0][1]+6:q[2][1]-6],b.name,b.tc||'muted',{align:'center'}))}
 for(const v of ticks(o.x,o.xt)){const x=fxx(v);pr.push(line([[x,Y0],[x,Y1]],'guide',.5,{a:.5}),text([x,Y0],lab(v),'muted',{align:'center',dy:13}))}
 for(const v of ticks(o.y,o.yt)){const y=fy(v);pr.push(line([[X0,y],[X1,y]],'guide',.5,{a:.5}),text([X0,y],lab(v),'muted',{align:'right',dx:-6}))}
 pr.push(line([[X0,Y1],[X0,Y0],[X1,Y0]],'ink',1.4));
 for(const c of o.curves||[]){let run=[];const flush=()=>{if(run.length>1)pr.push(line(run.map(P),c.c||'ink',c.w||2.4,c.dash?{dash:c.dash}:{}));run=[]};for(const p of c.p){if(inside(p)&&p.every(Number.isFinite))run.push(p);else flush()}flush();
  const vis=c.p.filter(p=>inside(p)&&p.every(Number.isFinite));if(c.name&&vis.length)pr.push(text(P(vis[Math.min(vis.length-1,Math.floor((c.at===undefined?.85:c.at)*vis.length))]),c.name,c.c||'ink',{dy:c.dy===undefined?-9:c.dy,dx:c.dx||0,align:c.align||'center'}))}
 for(const m of o.marks||[]){const q=[clamp(m.p[0],Math.min(...o.x),Math.max(...o.x)),clamp(m.p[1],Math.min(...o.y),Math.max(...o.y))];if(m.drop!==false)pr.push(line([[q[0],o.ylog?o.y[0]:Math.min(...o.y)],q].map(P),m.c||'ink',1,{dash:[3,3]}),line([[o.xlog?o.x[0]:Math.min(...o.x),q[1]],q].map(P),m.c||'ink',1,{dash:[3,3]}));pr.push(dot(P(q),m.c||'ink',m.r||6));if(m.name)pr.push(text(P(q),m.name,m.c||'ink',{dx:9,dy:-9}))}
 if(o.xl)pr.push(text([(X0+X1)/2,Y0],o.xl,'ink',{align:'center',dy:30}));if(o.yl)pr.push(text([X0,Y1],o.yl,'ink',{dy:-12,dx:-30}));
 return{title:o.title||'',note:o.note||'',box:[X0-.13*X1,Y0-26,X1+.05*X1,Y1+16],prims:pr};
}
/* Velocity triangle in the axes of the flat chart: around the axis (+theta) to the right, along the channel up.
   t: {U, Cm, Cu} in m/s. C = U + W. o.origin [x,y], o.k (picture units for 1 m/s), o.names:false hides the names, o.metal (deg) adds the blade direction. */
function triangle(t,o={}){
 const k=o.k||1,q=o.origin||[0,0],P=(x,y)=>[q[0]+k*x,q[1]+k*y],O=P(0,0),c=P(t.Cu,t.Cm),u=P(t.U,0),n=o.names!==false,out=[];
 // C and U start at the same point; W goes from the tip of U to the tip of C.
 out.push(arrow(O,u,'U'),arrow(O,c,'C'),arrow(u,c,'W'));
 if(n)out.push(text(V.mul(V.add(O,u),.5),'U','U',{bold:true,dy:15,align:'center'}),text(V.mul(V.add(O,c),.5),'C','C',{bold:true,dx:-8,dy:-6,align:'right'}),text(V.mul(V.add(u,c),.5),'W','W',{bold:true,dx:9,dy:-6}));
 if(o.metal!==undefined){const L=k*Math.hypot(t.Cu-t.U,t.Cm)*1.15,a=o.metal*RAD;out.push(line([u,[u[0]+L*Math.sin(a),u[1]+L*Math.cos(a)]],'blade',4,{a:.45,top:true}))}
 return out;
}
// A flat main picture without a camera.
const flatView=(box,prims)=>({box,prims});

const CHAPTERS=[],REFS=root.TBCourseRefs=root.TBCourseRefs||{WORKS:{},TOPICS:{}};
function add(chapter,sources={}){
 for(const k of ['WORKS','TOPICS'])for(const id in sources[k]||{}){if(id in REFS[k])throw Error('Source id used twice: '+id);REFS[k][id]=sources[k][id]}
 CHAPTERS.push(chapter);return chapter;
}
const initial=ch=>G.clone(ch.state);
const enter=(ch,i,st)=>Object.assign(st,ch.steps[i].start||{});

root.TBCourse={CHAPTERS,ROLE,add,initial,enter,MACHINES,sheet,unroll,section,flatPitch,viewerSide,designOf,lookup,lib:{G,V,H,PRESETS,TAU,RAD,DEG,lerp,lin,clamp,smooth,fx,cached,MACHINES,designOf,rowAt,sheet,lookup,unroll,flatPitch,viewerSide,section,bladeGrid,turn,at,poly,line,arrow,dot,text,quads,bladeFaces,blades,wall,ring,axis,bounds,meridional,layerLine,eye,chart,plot,triangle,flatView}};
if(typeof module!=='undefined')module.exports=root.TBCourse;
})(typeof window!=='undefined'?window:globalThis);
