/* Chapter 3: what the side view of the machine is. */
(function(root){'use strict';
const C=root.TBCourse,{G,H,DEG,RAD,lerp,lin,fx,cached,at,poly,line,arrow,dot,text,quads,blades,wall,axis,bounds,meridional,plot,flatView}=C.lib;
const YAW=-1.25,TH=YAW+Math.PI/2,Q=.02;
const base=()=>cached('c3/base',()=>C.lib.D.pump().design());
const camOf=d=>Object.assign({yaw:YAW,pitch:-.62},bounds(d));
const pct=x=>Math.round(x*100)+' %';
const make=(key,f)=>cached('c3/'+key,()=>{const d=G.clone(base());f(d);return d});
const wrapped=k=>make('wrap'+k,d=>{d.beta=d.beta.map(r=>r.map(b=>Math.atan(k*Math.tan(b*RAD))*DEG))});
const pulled=st=>make('pull'+[st.wall,st.pz,st.pr],d=>{const p=d[st.wall][2];d[st.wall][2]=[p[0]+15*st.pz,p[1]+10*st.pr]});
const pinched=()=>make('bad',d=>{d.shroud[1][1]-=18;d.shroud[2][0]-=10;d.shroud[2][1]-=14});
const shaped=st=>st.shape==='bad'?pinched():base();
const areaOf=(key,d)=>cached('c3/area/'+key,()=>{const a=H.areaAlongM(d);return{x:a.fraction.map(f=>100*f),A:a.area_m2.map(v=>v*1e4)}});
const lineOf=(x,y)=>x.map((v,i)=>[v,y[i]]);
const wrapDeg=d=>{const t=G.sample(d,0,lin(3)).theta[1];return(t[0]-t.at(-1))*DEG};
const grid=()=>cached('c3/grid',()=>{const d=base(),g=G.sample(d,0,lin(7));return{d,g,c0:g.theta[3][24]}});
const swung=(g,c0,s)=>g.meridional.map((r,j)=>r.map((p,i)=>at(p,lerp(g.theta[j][i]-c0+TH,TH,s))));
const spread=(g,c0)=>Math.max(...g.theta.flat().map(t=>Math.abs(t-c0)))*DEG;
const merCurve=(d,w)=>lin(31).map(u=>G.merEval(d[w],d.meridional_types[w])(u));
const sec=(d,f)=>{const he=G.merEval(d.hub,d.meridional_types.hub),se=G.merEval(d.shroud,d.meridional_types.shroud),a=d.cuts.le,b=d.cuts.te,u=[lerp(a[0],b[0],f),lerp(a[1],b[1],f)],h=he(u[0]),s=se(u[1]);return{h,s,mid:[(h[0]+s[0])/2,(h[1]+s[1])/2]}};
const swingC={key:'swing',type:'range',label:'Swing the points into one half-plane',min:0,max:1,step:.01,play:true,show:pct};
const wrapC={key:'wrap',type:'range',label:'Bend of the blade (1 = this pump)',min:0,max:1.5,step:.05,show:x=>fx(x,2)};
const alongC={key:'along',type:'range',label:'Place of the section along the channel',min:0,max:1,step:.01,play:true,show:pct};
const pull=(key,label)=>({key,type:'range',label,min:-1,max:1,step:.05,show:x=>fx(x,2)});

const chapter={id:'side_view',title:'What is the side view of the machine?',
 cover:[0,{swing:.6}],
 goal:'After this chapter you can say where the side view comes from, what it hides, how its two walls are drawn, and why the flow speed follows the flow area.',
 state:{swing:0,wrap:1,wall:'shroud',pz:.4,pr:-.4,along:.3,shape:'smooth'},
 steps:[
 {id:'swing',title:'Swing every point into one plane',refs:['meridional'],controls:[swingC],start:{swing:0},
  body:['This is one [[blade|blade]]. Its points lie at different angles around the axis. The front edge is the leading edge (LE). The back edge is the trailing edge (TE). The points of the TE are at other angles than the points of the LE.',
   'Now swing each point about the axis, along its own [[theta|circle]]. Stop when all points are in one half-plane: a flat sheet that starts at the axis. Press Play. The radius and the axial position of each point do not change.',
   'The result is the meridional view, also called the circular projection. Across the picture goes the axial position. Up goes the radius. The blade is now an area between the hub (the inner wall), the shroud (the outer wall), the LE and the TE.'],
  scene(st){const{d,g,c0}=grid(),G3=swung(g,c0,st.swing),L=g.meridional.length-1,n=g.meridional[0].length-1,hub=merCurve(d,'hub'),sh=merCurve(d,'shroud').reverse(),o=[],pts=[[0,0],[0,12],[0,24],[0,36],[0,48],[3,0],[3,12],[3,24],[3,36],[3,48],[6,0],[6,12],[6,24],[6,36],[6,48]];
   for(const[j,i]of pts){const a0=g.theta[j][i]-c0+TH;o.push(line(lin(17).map(t=>at(g.meridional[j][i],lerp(a0,TH,t))),'theta',1.3,{a:.55}),dot(G3[j][i],'ink',3.6))}
   const cut=[...hub.map(p=>at(p,TH)),...sh.map(p=>at(p,TH))];
   return{main:{cam:camOf(d),prims:[...wall(d,'hub',.12),poly(cut,'wall',.2),line(hub.map(p=>at(p,TH)),'wall',2.4),line(sh.map(p=>at(p,TH)),'wall',2.4),...quads(G3,'blade',.8,{shade:true}),line(G3.map(r=>r[0]),'blade',3),line(G3.map(r=>r[n]),'blade',3),...o,text(G3[L][0],'LE','ink',{dx:-24,dy:14,bold:true}),text(G3[L][n],'TE','ink',{dx:8,dy:-8,bold:true}),...axis(d)]},
    side:[meridional(d,[poly([...g.meridional[0],...g.meridional[L].slice().reverse()],'blade',.5*st.swing),...pts.map(([j,i])=>dot(g.meridional[j][i],'ink',3.4)),text(g.meridional[3][0],'LE','ink',{dx:-16,dy:5,bold:true}),text(g.meridional[3][n],'TE','ink',{dx:9,dy:-6,bold:true})])]}},
  now:st=>{const{g,c0}=grid(),a=(1-st.swing)*spread(g,c0);return a<.5?'All points lie in one half-plane. This is the side view.':`The point that is farthest away is still ${fx(a,0)}° from the half-plane.`}},
 {id:'lost',title:'What the side view does not show',refs:['meridional'],controls:[wrapC],
  body:['The side view keeps two numbers of each point: the axial position and the radius. It drops the third number, the angle θ around the axis.',
   'So the side view cannot tell how the blade turns. Move the slider. It bends the blade more or less. The bend is given by the blade angle β: the angle between the blade and the direction along the channel. Chapter 4 draws this angle.',
   'Look at the 3-D blade: it changes a lot. Look at the side view: nothing changes. The wrap angle, the full turn of the blade about the axis, is hidden there. So are the thickness and the number of blades.',
   'The blade-to-blade view shows the angles. A design needs both views.'],
  scene(st){const d=wrapped(st.wrap),{g}=grid(),L=g.meridional.length-1,ks=lin(7,0,1.5);
   return{main:{cam:camOf(d),prims:[...wall(d,'hub',.5),...blades(d,.9),...axis(d)]},
    side:[meridional(base(),[poly([...g.meridional[0],...g.meridional[L].slice().reverse()],'blade',.5),text(g.meridional[3][32],'blade','ink',{align:'center',bold:true})]),
     plot({title:'Turn of the blade about the axis',note:'the turn grows, the side view does not',x:[0,1.5],y:[0,220],xt:[0,.5,1,1.5],yt:[0,50,100,150,200],xl:'bend of the blade',yl:'wrap angle (°)',curves:[{p:ks.map(k=>[k,Math.abs(wrapDeg(wrapped(k)))]),c:'theta'}],marks:[{p:[st.wrap,Math.abs(wrapDeg(d))],c:'ink'}]})]}},
  now:st=>{const w=Math.abs(wrapDeg(wrapped(st.wrap)));return st.wrap<.02?'The blade has no lean. It goes straight along the channel. The side view is the same.':`The blade turns ${fx(w,0)}° about the axis. The side view is the same.`}},
 {id:'walls',title:'Two curves draw the walls',refs:['bezier'],controls:[{key:'wall',type:'choice',label:'Wall',options:[['shroud','Shroud'],['hub','Hub']]},pull('pz','Pull the third point along the axis'),pull('pr','Pull the third point in the radius')],
  body:['Two curves draw the side view: the hub curve and the shroud curve. Each curve is a Bezier curve. Four control points pull it.',
   'The curve starts at the first point and ends at the last one. It does not pass through the two points between them. It only leans toward them. The dashed line that joins the points is the control polygon.',
   'Choose a wall. Pull its third point with the two sliders. A small move of one point bends a long part of the curve, and the curve stays smooth.',
   'The picture at the side shows the flow area along the channel. The walls decide this area. Step 4 shows why it matters.'],
  scene(st){const d=pulled(st),b=base(),m=meridional(d),o=[],a=areaOf('p'+[st.wall,st.pz,st.pr],d),a0=areaOf('base',b),mx=180;
   for(const w of ['hub','shroud']){const mine=w===st.wall;o.push(line(b[w],'muted',1,{dash:[3,4],a:.35}),line(lin(41).map(u=>G.merEval(b[w],b.meridional_types[w])(u)),'wall',1.4,{a:.35}),line(d[w],'muted',1.4,{dash:[5,4]}),...d[w].map((p,i)=>dot(p,i===2&&mine?'warn':'muted',i===2&&mine?7:4)))}
   o.push(text(d[st.wall][2],'pulled point','warn',{dx:10,dy:-8,bold:true}));
   return{main:flatView(m.box,[...m.prims,...o]),side:[plot({title:'Flow area along the channel',note:'pale line: the start shape',x:[0,100],y:[0,mx],xt:[0,25,50,75,100],yt:[0,60,120],xl:'place along the channel (%)',yl:'flow area (cm²)',curves:[{p:lineOf(a0.x,a0.A),c:'muted',w:1.6},{p:lineOf(a.x,a.A),c:'ok'}]})]}},
  now:st=>{const a=areaOf('p'+[st.wall,st.pz,st.pr],pulled(st)).A;return`Flow area: ${fx(a[0],0)} cm² at the inlet, ${fx(a.at(-1),0)} cm² at the outlet, smallest ${fx(Math.min(...a),0)} cm².`}},
 {id:'area',title:'The same flow crosses every section',refs:['continuity'],controls:[alongC,{key:'shape',type:'choice',label:'Wall shape',options:[['smooth','Walls of this pump'],['bad','Pinched shroud']]}],
  body:['Liquid does not pile up in the channel. In each second, the same volume Q crosses every section. Here Q = 0.020 m³/s, the flow of the pump of this course.',
   'A section is the ring from the hub to the shroud. The picture shows it as a [[m|surface]]. Its flow area is A. Cm is the speed along the channel, the meridional speed. For a uniform flow: [[m|Cm = Q / A]].',
   'Move the slider. Where the area grows, Cm falls. Where the area shrinks, Cm rises. This is a first estimate. It does not count the blade thickness.',
   'Now choose the pinched shroud. The area first falls and then grows, so the liquid speeds up and then slows down. With the walls of this pump the area only grows, so the liquid only slows down. Smooth walls are not enough. Check the area too.'],
  scene(st){const d=shaped(st),a=areaOf(st.shape,d),
   k=st.along*(a.A.length-1),i=Math.min(a.A.length-2,Math.floor(k)),A=lerp(a.A[i],a.A[i+1],k-i),Cm=Q/(A*1e-4),s=sec(d,st.along),s2=sec(d,Math.min(1,st.along+.01)),s1=sec(d,Math.max(0,st.along-.01)),dir=[s2.mid[0]-s1.mid[0],s2.mid[1]-s1.mid[1]],dl=Math.hypot(...dir),
   amax=150,cmax=8,cm=a.A.map(v=>Q/(v*1e-4)),pos=[i=>at(s.h,i),i=>at(s.s,i)],ang=lin(49,0,2*Math.PI),
   tip=at([s.mid[0]+dir[0]/dl*Cm*3.2,s.mid[1]+dir[1]/dl*Cm*3.2],YAW+.5);
   return{main:{cam:camOf(d),prims:[...wall(d,'hub',.45),...wall(d,'shroud',.1),...quads([ang.map(pos[0]),ang.map(pos[1])],'m',.5),line(ang.map(pos[0]),'m',2.4),line(ang.map(pos[1]),'m',2.4),arrow(at(s.mid,YAW+.5),tip,'m',{w:3.4}),dot(at(s.mid,YAW+.5),'ink',6),text(tip,'Cm','m',{dx:8,dy:-6,bold:true}),...axis(d)]},
    side:[plot({title:'Flow area A along the channel',note:'cm²',x:[0,100],y:[0,amax],xt:[0,25,50,75,100],yt:[0,50,100],xl:'place along the channel (%)',yl:'A (cm²)',curves:[{p:lineOf(a.x,a.A),c:'ok'}],marks:[{p:[100*st.along,A],c:'ink'}]}),
     plot({title:'Speed along the channel Cm = Q / A',note:'m/s',x:[0,100],y:[0,cmax],xt:[0,25,50,75,100],yt:[0,2,4,6],xl:'place along the channel (%)',yl:'Cm (m/s)',curves:[{p:lineOf(a.x,cm),c:'m'}],marks:[{p:[100*st.along,Cm],c:'ink'}]})]}},
  now:st=>{const a=areaOf(st.shape,shaped(st)),k=st.along*(a.A.length-1),i=Math.min(a.A.length-2,Math.floor(k)),A=lerp(a.A[i],a.A[i+1],k-i);return`At ${fx(st.along*100,0)} % of the channel: A = ${fx(A,1)} cm², so Cm = 0.020 / ${fx(A*1e-4,5)} = ${fx(Q/(A*1e-4),2)} m/s.`}},
 {id:'check',title:'Check yourself',refs:[],controls:[],
  body:['Answer before you look back. The answer shows immediately, with the reason.'],
  quiz:[{q:'You swing a blade into the meridional view. Which number of a point is lost?',a:[['The radius',false,'The radius stays. It is the vertical axis of the side view.'],['The angle θ around the axis',true,'Yes. The swing moves each point along its circle, so θ is gone.'],['The axial position',false,'The axial position stays. It is the horizontal axis of the side view.']]},
   {q:'You bend the blade more. What changes in the side view?',a:[['Nothing',true,'Yes. The side view keeps only axial position and radius, so the bend is hidden there.'],['The blade becomes longer',false,'The side view does not show the bend, so its length does not change.'],['The hub moves',false,'The hub is a wall curve. The blade angles do not move it.']]},
   {q:'The flow area A grows to twice the size and Q stays the same. What happens to Cm?',a:[['It doubles',false,'Cm = Q / A. A larger A gives a smaller Cm.'],['It falls to half',true,'Yes. The same volume crosses a larger section, so the speed falls.'],['It stays the same',false,'It cannot stay the same. Q is fixed, so Cm follows A.']]}],
  scene(st){const d=base(),{g,c0}=grid();return{main:{cam:camOf(d),prims:[...wall(d,'hub',.4),...quads(swung(g,c0,1),'blade',.8,{shade:true}),...axis(d)]},side:[meridional(d)]}},now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
