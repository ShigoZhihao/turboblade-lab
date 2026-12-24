/* Chapter 8: from the numbers of a design to a solid blade. */
(function(root){'use strict';
const C=root.TBCourse,{G,V,RAD,DEG,lin,clamp,fx,cached,MACHINES,designOf,rowAt,sheet,bladeGrid,turn,at,poly,line,arrow,dot,text,quads,bladeFaces,blades,wall,axis,bounds,meridional,layerLine,chart}=C.lib;

/* This chapter works on one radial pump. The controls change a copy of its design; every picture comes from the same geometry
   code as the workbench. */
const D2=st=>cached('d2/'+[st.bLE,st.bTE,st.tk,st.mode].join('/'),()=>{const d=G.clone(designOf('radial'));
 d.beta=d.beta.map((r,j)=>r.map((x,i)=>{const w=d.stations[i];return clamp(x+(1-w)*(st.bLE-d.beta[1][0])+w*(st.bTE-d.beta[1].at(-1)),-80,80)}));
 d.thickness=d.thickness.map(r=>r.map(x=>Math.max(.02,x*st.tk)));d.thickness_mode=st.mode;return d});
const YAW=MACHINES.radial.yaw;
const cam2=(o={})=>Object.assign({yaw:MACHINES.radial.yaw,pitch:MACHINES.radial.pitch},bounds(designOf('radial')),o);
const sheet2=st=>cached('sh2/'+[st.bLE,st.bTE,st.tk,st.mode].join('/'),()=>sheet(D2(st),.5));
const bLE={key:'bLE',type:'range',label:'β at the leading edge',min:-60,max:30,step:1,show:x=>fx(x,0)+'°'},bTE={key:'bTE',type:'range',label:'β at the trailing edge',min:-72,max:30,step:1,show:x=>fx(x,0)+'°'};
const alongC=label=>({key:'along',type:'range',label,min:0,max:1,step:.01,play:true,show:x=>Math.round(x*100)+' %'});
const camberAt=(d,v)=>{const q=rowAt(d,v);return q.mer.map((p,i)=>at(p,q.theta[i]))};
const turn2=st=>YAW-rowAt(D2(st),.5).theta[24]; // the example blade faces the viewer
const T2=(st,ps)=>ps.map(p=>turn(p,turn2(st)));
// Direction vectors at chord index i on the mid layer: along the channel, around the axis, along the blade.
function frame(st,i){const q=rowAt(D2(st),.5),n=q.mer.length-1,k=clamp(i,1,n-1),th=q.theta[i]+turn2(st),e=V.unit(V.sub(q.mer[k+1],q.mer[k-1])),em=[e[1]*Math.cos(th),e[1]*Math.sin(th),e[0]],et=[-Math.sin(th),Math.cos(th),0],b=q.beta[i]*RAD;
 return{q,p:at(q.mer[i],th),em,et,eb:V.add(V.mul(em,Math.cos(b)),V.mul(et,Math.sin(b))),b}}
const arcOf=(p,e1,e2,b,R)=>line(lin(15,0,b).map(a=>V.add(p,V.add(V.mul(e1,R*Math.cos(a)),V.mul(e2,R*Math.sin(a))))),'ink',2,{top:true});
function sideGap(st,smoothOn){ // largest distance between the drawn side line (n points) and the dense one, mid layer, side 2
 const d=Object.assign(G.clone(D2(st)),{chord_samples:193}),ref=cached('ref/'+[st.bLE,st.bTE,st.tk,st.mode].join('/'),()=>G.sample(d,0,[.49,.5,.51]).plus[1]),g=G.sample(Object.assign(G.clone(d),{chord_samples:st.n}),0,[.49,.5,.51]).plus[1];
 const u=lin(st.n),f=[0,1,2].map(k=>G.evaluator(g.map(p=>p[k]),u,smoothOn?'spline':'linear')),drawn=lin(385).map(x=>f.map(F=>F(x)));
 const toPiece=(p,a,b)=>{const e=V.sub(b,a),t=clamp(V.dot(V.sub(p,a),e)/(V.dot(e,e)||1),0,1);return V.norm(V.sub(p,V.add(a,V.mul(e,t))))};
 return{gap:Math.max(...ref.map(p=>Math.min(...drawn.slice(1).map((q,i)=>toPiece(p,drawn[i],q))))),pts:g,drawn};
}
const chapter={id:'numbers_to_blade',title:'From a few numbers to a solid blade',
 cover:[3,{}],
 goal:'After this chapter you know what θ, β and the thickness mean in this tool, and how the tool makes a smooth CAD body from them.',
 state:{bLE:-24,bTE:-64,tk:1,mode:'normal3d',layers:3,along:.5,grow:1,n:9,smooth:false,apart:1,copy:false},
 steps:[
 {id:'walls',title:'Two curves make the channel',refs:['bezier'],controls:[{key:'layers',type:'range',label:'Number of sheets',min:2,max:9,step:1,show:x=>String(x)}],
  body:['The first decision is the channel. You draw two curves in the side cut: the hub and the shroud. A few control points pull each curve, as magnets pull a wire. The curve is a Bezier curve.',
   'Then the tool puts [[sheet|sheets]] between the two walls. A point on a sheet is a straight mix of the hub point and the shroud point with the same u: [[sheet|P = (1 − v)·H(u) + v·S(u)]]. H is the hub curve and S is the shroud curve.',
   'u runs along the wall curves from 0 to 1. In this example the blade uses the full length. So u = 0 is the leading edge, where the liquid meets the blade. And u = 1 is the trailing edge, where it leaves. v runs from the hub (0) to the shroud (1). Two numbers now name each place in the channel.'],
  scene(st){const d=designOf('radial'),vs=lin(st.layers),ls=vs.map(v=>layerLine(d,v)),ctl=w=>[line(d[w],'guide',1,{dash:[3,3]}),...d[w].map(p=>dot(p,'muted',3.5))];
   return{main:{cam:cam2(),prims:[...wall(d,'hub',.75),...ls.flatMap(q=>quads(q.filter((_,i)=>i%6===0).map(p=>lin(25,YAW+.2,YAW+Math.PI*1.35).map(t=>at(p,t))),'sheet',.3,{shade:true})),...axis(d)]},side:[meridional(d,[...ls.map(q=>line(q,'sheet',2)),...ctl('hub'),...ctl('shroud')])]}},
  now:st=>`${st.layers} sheets: v = ${lin(st.layers).map(v=>fx(v,2)).join(', ')}.`},
 {id:'beta',title:'β: which way the blade leans',refs:['beta'],controls:[bLE,bTE,alongC('Look at another place on the blade')],
  body:['Stand on one sheet and look [[m|along the channel]]. The blade does not go straight ahead. It leans to one side. The angle between [[m|straight ahead]] and the [[blade|blade]] is β.',
   'You can read β in the flat view of chapter 5: it is the angle between straight up and the blade. That is why true angles matter.',
   'In this tool β is positive when the blade leans toward [[theta|+θ]], and negative when it leans the other way. β = 0 is a blade that goes straight along the channel. This pump turns toward +θ, and its blades lean backward, away from the turn. So its β is negative.',
   'The two sliders set β at the two edges of the middle sheet. Between the edges β changes step by step. The other sheets move with the middle one.',
   'Some books measure from the direction around the axis instead. Their value is 90° minus the size of ours. Always ask from which direction an angle is measured.'],
  scene(st){const i=Math.round(st.along*48),f=frame(st,i),L=26,d=D2(st),x=chart(sheet2(st),{neighbours:0}),sh=sheet2(st),c=[(f.q.theta[i]-sh.c0)*sh.R,f.q.mp[i]*sh.R],R=.5*sh.R,tip=a=>[c[0]+R*Math.sin(a),c[1]+R*Math.cos(a)];
   x.prims.push(arrow(c,tip(0),'m'),arrow(c,tip(Math.PI/2),'theta'),arrow(c,tip(f.b),'blade'),line(lin(15,0,f.b).map(a=>[c[0]+.6*R*Math.sin(a),c[1]+.6*R*Math.cos(a)]),'ink',2,{top:true}),text([c[0]+.75*R*Math.sin(f.b/2),c[1]+.75*R*Math.cos(f.b/2)],'β','ink',{bold:true,align:'center'}));
   return{main:{cam:cam2({radius:62,center:V.mul(f.p,.85)}),prims:[...wall(d,'hub',.45),...blades(d,.5,{count:1,angle:turn2(st)}),line(T2(st,camberAt(d,.5)),'blade',2.6,{bias:4}),arrow(f.p,V.add(f.p,V.mul(f.em,L)),'m'),text(V.add(f.p,V.mul(f.em,L)),'along the channel','m',{dy:-8}),arrow(f.p,V.add(f.p,V.mul(f.et,L)),'theta'),text(V.add(f.p,V.mul(f.et,L)),'+θ: the rotor turns this way','theta',{dx:6}),
    arrow(f.p,V.add(f.p,V.mul(f.eb,L)),'blade'),arcOf(f.p,f.em,f.et,f.b,L*.55),text(V.add(f.p,V.add(V.mul(f.em,L*.7*Math.cos(f.b/2)),V.mul(f.et,L*.7*Math.sin(f.b/2)))),'β','ink',{bold:true,align:'center'})]},side:[x]}},
  now:st=>{const b=rowAt(D2(st),.5).beta[Math.round(st.along*48)];return`Here β = ${fx(b)}°. For each 1 mm along the channel, the blade goes ${fx(Math.abs(Math.tan(b*RAD)),2)} mm to the ${b<0?'−θ':'+θ'} side.`}},
 {id:'theta',title:'Many small steps of β make θ',refs:['wrap'],controls:[alongC('Walk from the leading edge to the trailing edge'),bLE,bTE],
  body:['β says only which way to go next. θ says where you are around the axis. To get θ, walk along the blade in small steps and add up the turns.',
   'In a step dm [[m|along the channel]], the blade moves dm·tan β [[theta|to the side]]. On a circle with radius r this is the angle [[theta|dθ = tan β / r · dm]]. Here tan β means: millimetres to the side for each millimetre ahead. The tool adds up at least 400 of these steps.',
   'So β and θ are not two free choices. Choose β, and θ follows. The full angle from the leading edge to the trailing edge is the wrap angle. In the picture, the wedge starts at the leading edge and ends at the point. The radius is in the formula, so the same β turns the blade more near the axis.'],
  scene(st){const d=D2(st),sh=sheet2(st),i=Math.round(st.along*48),q=sh.row,x=chart(sh,{neighbours:0}),P=k=>[(q.theta[k]-sh.c0)*sh.R,q.mp[k]*sh.R],n=8,stairs=[];x.prims=x.prims.map(p=>Object.assign({},p,{a:.18}));
   for(let k=0;k<i;k+=n){const a=P(k),b=P(Math.min(i,k+n));stairs.push(line([a,[a[0],b[1]]],'m',2.4),line([[a[0],b[1]],b],'theta',2.4))}
   const o=P(0),e=P(i);x.prims.push(...stairs,line(q.mp.slice(0,i+1).map((_,k)=>P(k)),'blade',3),dot(e,'ink',5),text(o,'LE','ink',{dy:16,align:'center'}));
   const c3=T2(st,camberAt(d,.5)),z=q.mer[0][0]-6,t0=q.theta[0]+turn2(st),t1=q.theta[i]+turn2(st),R=q.mer[i][1];
   return{main:{cam:cam2(),prims:[...wall(d,'hub',.6),line(c3,'blade',1.2,{dash:[4,3],bias:4}),line(c3.slice(0,i+1),'blade',4,{bias:5}),dot(c3[i],'ink',6),...axis(d),
    line([at([z,q.mer[0][1]],t0),c3[0]],'theta',1,{dash:[3,3]}),line([at([z,R],t1),c3[i]],'theta',1,{dash:[3,3]}),
    poly([[0,0,z],...lin(24,t0,t1).map(t=>at([z,R],t))],'theta',.28),line([[0,0,z],at([z,R],t0)],'theta',1.4),line([[0,0,z],at([z,R],t1)],'theta',2),text(at([z,R*.62],(t0+t1)/2),'θ','theta',{bold:true,align:'center'})]},side:[x]}},
  now:st=>{const q=rowAt(D2(st),.5),i=Math.round(st.along*48);return`After ${fx(q.m[i])} mm along the channel the blade has turned ${fx((q.theta[i]-q.theta[0])*DEG)}°. The full wrap angle is ${fx((q.theta.at(-1)-q.theta[0])*DEG)}°.`}},
 {id:'camber',title:'Put the points into space',refs:['blade_surface'],controls:[{key:'layers',type:'range',label:'Number of sheets',min:2,max:9,step:1,show:x=>String(x)},bLE,bTE],
  body:['Now each place has three numbers: z and r from the side cut, and θ from the sum. They give the point in space: [[blade|x = r·cos θ, y = r·sin θ, z]].',
   'Do this on each sheet. Each sheet gives one line. All lines together make a surface without thickness. This is the camber surface, the skeleton of the blade.',
   'Each sheet can have its own β. One reason: at a larger radius the blade moves faster, so the liquid meets it at another angle. This is why many blades look twisted.'],
  scene(st){const d=D2(st),ls=lin(st.layers).map(v=>T2(st,camberAt(d,v)));return{main:{cam:cam2({radius:72}),prims:[...wall(d,'hub',.55),...quads(ls.map(q=>q.filter((_,i)=>i%4===0)),'blade',.4,{shade:true}),...ls.map(q=>line(q,'blade',2.4,{bias:3})),...ls.flatMap(q=>q.filter((_,i)=>i%8===0).map(p=>dot(p,'ink',2.4,{top:false,bias:4}))),...axis(d)]},side:[meridional(d,lin(st.layers).map(v=>line(layerLine(d,v),'sheet',2)))]}},
  now:st=>{const f=v=>{const q=rowAt(D2(st),v);return fx((q.theta.at(-1)-q.theta[0])*DEG)};return`Wrap angle at the hub ${f(0)}°, at the shroud ${f(1)}°.`}},
 {id:'thickness',title:'Give the skeleton a body',refs:['thickness'],controls:[{key:'grow',type:'range',label:'Grow the thickness',min:0,max:1,step:.01,play:true,show:x=>Math.round(x*100)+' %'},{key:'mode',type:'choice',label:'Measure the thickness',options:[['normal3d','across the blade'],['tangential','around the axis']]},alongC('Place of the close-up')],
  body:['At each point the tool goes half of the thickness t to one side and half to the other side. This makes the two sides of the blade. The designer chooses t, and t can change along the blade.',
   'But in which direction? The usual choice here is straight across the blade, at a right angle to the camber surface. Then t is what a calliper measures.',
   'The other choice goes [[theta|around the axis]]. Then t is an arc. On a blade that leans a lot, the real blade becomes much thinner than the number t. Switch between the two and look at the close-up.'],
  scene(st){const s2=Object.assign({},st,{tk:Math.max(.02,st.grow)}),d=D2(s2),g=bladeGrid(d,lin(7),25),a=turn2(s2),i=Math.round(clamp(st.along,.04,.96)*48),q=rowAt(d,.5),r=q.mer[i][1],B=q.beta[i]*RAD,t=q.t[i],W=5.5;
   const U=[Math.sin(B),Math.cos(B)],N=st.mode==='normal3d'?[Math.cos(B),-Math.sin(B)]:[1,0],P=(x,s)=>[U[0]*x+N[0]*s*t/2,U[1]*x+N[1]*s*t/2],real=st.mode==='normal3d'?t:t*Math.cos(B);
   const close={title:'Close-up on the sheet',note:'millimetres, true shape',box:[-W,-W,W,W],prims:[poly([P(-9,-1),P(9,-1),P(9,1),P(-9,1)],'blade',.3),line([P(-9,0),P(9,0)],'blade',1.6,{dash:[6,4]}),line([P(-9,-1),P(9,-1)],'blade',2.4),line([P(-9,1),P(9,1)],'blade',2.4),
    arrow([0,0],P(0,1),st.mode==='normal3d'?'ink':'theta'),arrow([0,0],P(0,-1),st.mode==='normal3d'?'ink':'theta'),dot([0,0],'ink',3.5),text([-W*.92,-W*.9],'t = '+fx(t,2)+' mm, real thickness '+fx(real,2)+' mm','ink')]};
   return{main:{cam:cam2({radius:66}),prims:[...wall(d,'hub',.45),...bladeFaces(g).flatMap(f=>quads(f[1].map(R=>R.map(p=>turn(p,a))),'blade',.95,{shade:true})),dot(turn(at(q.mer[i],q.theta[i]),a),'ink',5)]},side:[close]}},
  now:st=>st.mode==='normal3d'?'Across the blade: the number t and the real thickness are the same.':`Around the axis: the real thickness is about t · cos β, here ${fx(100*Math.cos(rowAt(D2(st),.5).beta[Math.round(clamp(st.along,.04,.96)*48)]*RAD),0)} % of t.`},
 {id:'smooth',title:'Smooth surface, not a mesh',refs:['spline','bspline'],controls:[{key:'n',type:'range',label:'Number of points along the blade',min:4,max:49,step:1,show:x=>String(x)},{key:'smooth',type:'choice',label:'Connect the points with',options:[[false,'flat pieces'],[true,'a smooth curve']]}],
  body:['Up to now the blade is only a cloud of points. If you connect the points with flat pieces, you get edges that the design does not have.',
   'The CAD kernel, the part of the program that calculates shapes, does something better. It looks for one smooth surface that goes [[blade|exactly through all points]]. The surface is a B-spline: many curved pieces that meet without a step and without a kink. The curve also bends in the same way on both sides of each joint.',
   'The curve meets every point. Between the points it can still be wrong, by some millimetres with very few points. More points make this smaller. Try few points and many points.',
   'The picture here uses a cubic spline, a simple curve of the same family, to show the idea. The CAD file gets the B-spline surface from the CAD kernel, with 49 points along the blade in this example.'],
  scene(st){const d=D2(st),g0=G.sample(Object.assign(G.clone(d),{chord_samples:st.n}),0,lin(5)),a=turn2(st),u=lin(st.n),fine=st.smooth?lin(61):u,side=g0.plus.map(r=>{const f=[0,1,2].map(k=>G.evaluator(r.map(p=>p[k]),u,st.smooth?'spline':'linear'));return fine.map(x=>turn(f.map(F=>F(x)),a))}),pts=g0.plus.flatMap(r=>r.map(p=>turn(p,a)));
   const s=sideGap(st,st.smooth),pr=p=>[p[0],p[1]],q=s.pts.map(p=>turn(p,a)),dr=s.drawn.map(p=>turn(p,a)),xs=dr.map(p=>p[0]),ys=dr.map(p=>p[1]),m=4;
   return{main:{cam:cam2({radius:62}),prims:[...quads(side,'blade',.95,{shade:true,flat:!st.smooth}),...pts.map(p=>dot(p,'ink',2.6,{top:false,bias:3}))]},side:[{title:'One side of the blade on the middle sheet, seen along the axis',note:'millimetres',box:[Math.min(...xs)-m,Math.min(...ys)-m,Math.max(...xs)+m,Math.max(...ys)+m],prims:[line(dr.map(pr),'blade',2.6),...q.map(p=>dot(pr(p),'ink',3.4))]}]}},
  now:st=>{const e=sideGap(st,st.smooth).gap;return`${st.n} points, ${st.smooth?'smooth curve':'flat pieces'}: the largest distance to the exact line is ${e<.001?'less than 0.001':fx(e,3)} mm.`}},
 {id:'solid',title:'Close the box and copy it',refs:['sewing','step'],controls:[{key:'apart',type:'range',label:'Bring the faces together',min:0,max:1,step:.01,play:true,show:x=>Math.round(x*100)+' %'},{key:'copy',type:'check',label:'Copy the blade around the axis'}],
  start:{apart:0},
  body:['The two sides are still open. Four small faces close them: one at the leading edge, one at the trailing edge, one at the hub and one at the shroud. Straight lines between the two sides make these faces.',
   'The kernel then sews the six faces together. Edges must meet within 0.000001 mm. The result is a closed solid: a CAD program knows what is inside and what is outside.',
   'Last, the tool copies the blade around the axis and writes a STEP file, a format that CAD programs can read. It reads the file back and checks that the volume is still the same.'],
  scene(st){const d=D2(st),g=bladeGrid(d,lin(7),33),a=turn2(st),F=bladeFaces(g).map(f=>[f[0],f[1].map(r=>r.map(p=>turn(p,a)))]),mean=ps=>V.mul(ps.reduce((s,p)=>V.add(s,p),[0,0,0]),1/ps.length),c=mean(F.slice(0,2).flatMap(f=>f[1].flat())),e=1-st.apart,out=[];
   const push=[0,1,2,3,4,5].map(k=>{const m=mean(F[k][1].flat()),o=k<2?F[1-k][1].flat():null,dv=k<2?V.unit(V.sub(m,mean(o))):V.unit(V.sub(m,c));return V.mul(dv,(k<2?13:k===4?26:9)*e)});
   F.forEach((f,k)=>{const gr=f[1].map(r=>r.map(p=>V.add(p,push[k])));out.push(...quads(gr,k<2?'blade':'sheet',.95,{shade:true}));const row=gr[gr.length>>1];if(e>.3)out.push(text(row[row.length>>1],f[0],'ink',{align:'center',halo:true}))});
   const row=st.copy&&e<.02,all=row?blades(d,1,{angle:a}):out;
   return{main:{cam:cam2(row?{}:{radius:62+12*e}),prims:row?[...wall(d,'hub',.75),...all,...axis(d)]:all},side:[]}},
  now:st=>st.apart<.98?'Six faces: two sides and four end faces.':st.copy?`${D2(st).blade_count} equal solids, ${fx(360/D2(st).blade_count)}° apart. This chapter uses an example pump of the tool with ${D2(st).blade_count} blades.`:'One closed solid with six faces.'}]};
C.sideGap=sideGap; // for tests/course_content.js
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
