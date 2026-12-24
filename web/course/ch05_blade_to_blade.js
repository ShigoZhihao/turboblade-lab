/* Chapter 5: where the blade-to-blade view comes from. */
(function(root){'use strict';
const C=root.TBCourse,{TAU,lerp,lin,smooth,fx,cached,MACHINES,designOf,sheet,lookup,unroll,flatPitch,viewerSide,section,at,poly,line,arrow,dot,text,quads,blades,wall,axis,bounds,meridional,layerLine,eye,chart}=C.lib;

const mach={key:'machine',type:'choice',label:'Machine',options:[['axial','Axial pump'],['radial','Radial pump']]};
const spanC={key:'span',type:'range',label:'Position of the sheet: hub to shroud',min:0,max:1,step:.05,show:x=>Math.round(x*100)+' %'};
const openC={key:'open',type:'range',label:'Unroll the sheet',min:0,max:1,step:.01,play:true,show:x=>Math.round(x*100)+' %'};
const camOf=(st,extra={})=>Object.assign({yaw:MACHINES[st.machine].yaw,pitch:MACHINES[st.machine].pitch},bounds(designOf(st.machine)),extra);
const sheetOf=st=>cached('sheet/'+st.machine+'/'+st.span,()=>sheet(designOf(st.machine),st.span));
const TH0=st=>MACHINES[st.machine].yaw;
/* The sheet and the blade sections on it, at the unrolling state s. The slit runs between two blades. */
function sheetPrims(st,s,o={}){
 const sh=sheetOf(st),F=unroll(sh,s,TH0(st)),Z=sh.Z,pitch=TAU/Z,phi=j=>-Math.PI+(j+.5)*pitch,out=[],S=section(sh),n=o.n||48;
 const rows=sh.st.filter((_,i)=>i%4===0||i===sh.st.length-1);
 if(!o.noSheet)out.push(...quads(rows.map(r=>lin(n+1,-Math.PI,Math.PI).map(a=>F(a+r.c,r.mp))),'sheet',o.alpha||.3,{shade:true}));
 for(const e of [-Math.PI,Math.PI])out.push(line(sh.st.map(r=>F(e+r.c,r.mp)),'sheet',2.2));
 for(const r of [sh.st[0],sh.st.at(-1)])out.push(line(lin(n+1,-Math.PI,Math.PI).map(a=>F(a+r.c,r.mp)),'sheet',1.4));
 if(!o.noBlades)for(let j=0;j<Z;j++){const A=S.a.map(q=>F(phi(j)+q[0],q[1])),B=S.b.map(q=>F(phi(j)+q[0],q[1]));
  for(let i=0;i<A.length-1;i++)out.push(poly([A[i],A[i+1],B[i+1],B[i]],'blade',1,{bias:1.5}));out.push(line(A.concat(B.slice().reverse(),[A[0]]),'blade',1.6,{bias:2}))}
 return{prims:out,sh,F,phi,pitch};
}
// Turned blades so that the 3-D blades sit on the sections of the sheet.
const bladeTurn=(st,sh)=>TH0(st)-Math.PI+Math.PI/sh.Z-sh.c0;
function openCam(st,sh,s){
 const e=smooth(s),b=camOf(st),flat=flatPitch(sh),F=unroll(sh,s,TH0(st)),r=sh.st,cs=r.map(q=>q.c),c0=Math.min(...cs),c1=Math.max(...cs),w=lerp(b.radius,1.04*sh.R*(Math.PI+(c1-c0)/2),e),mid=r[sh.mid],o=F(mid.c,mid.mp);
 const c=F((c0+c1)/2,(r[0].mp+r.at(-1).mp)/2);
 return Object.assign(b,{pitch:lerp(b.pitch,flat,e),center:b.center.map((x,k)=>lerp(x,lerp(o[k],c[k],.5),e)),radius:w,radiusY:lerp(b.radius,.62*sh.R*(r.at(-1).mp-r[0].mp),e)});
}
// The same chart with the axes of the workbench: the channel across, theta up.
const asWorkbench=f=>({title:'The same view in the design window',note:'along the channel across, around the axis up',box:[f.box[1],f.box[0],f.box[3],f.box[2]],prims:f.prims.map(q=>Object.assign({},q,{p:q.p.map(x=>[x[1],x[0]])}))});
const chapter={id:'blade_to_blade',title:'Where does the blade-to-blade view come from?',
 cover:[3,{machine:'radial',open:.45}],
 goal:'After this chapter you can say what the picture shows, where you stand when you look at it, and what is true in it.',
 state:{machine:'axial',span:.5,open:0,along:.35,across:.5,hide:false,circles:true},
 steps:[
 {id:'machine',title:'Start with the real machine',refs:['b2b'],controls:[mach],
  body:['This is a pump rotor. The [[blade|blades]] stand on the hub, the grey body in the middle. They turn with it about the axis. Drag the picture to look from other sides.',
   'The liquid moves in two ways at the same time. It goes [[m|along the channel]], from the inlet to the outlet. It also goes [[theta|around the axis]].',
   'No flat picture can show all of this. Engineers use two flat pictures. The first is a side cut, the meridional view. It shows one half of the channel; the dash-dot line is the axis, here lying down.',
   'The hub is the inner wall of the channel. The shroud is the outer wall, around the blade tips. The second picture is the blade-to-blade view. We will make it now, by hand.'],
  scene(st){const d=designOf(st.machine),q=layerLine(d,.5),y=TH0(st),n=q.length-1,ends=k=>at(q[k],y);
   const rm=q[Math.floor(n/2)][1]*1.25,zc=Math.max(...d.hub.map(p=>p[0]),...d.shroud.map(p=>p[0]))+8;
   return{main:{cam:camOf(st),prims:[...wall(d,'hub',.9),...blades(d),...axis(d),line(lin(20,y+.4,y+1.5).map(t=>[rm*Math.cos(t),rm*Math.sin(t),zc]),'theta',2.6,{top:true,head:true}),text(at([zc,rm],y+1.5),'θ: the rotor turns this way','theta',{dx:6,dy:-6}),
    line(q.map(p=>at(p,y+.12)),'m',2.6,{top:true,head:true}),text(ends(n),'along: m','m',{dx:10,dy:12})]},side:[meridional(d,[line(q,'m',2.4,{head:true}),text(q[Math.floor(n*.55)],'m','m',{dx:8,dy:-6})])]}},
  now:st=>`${MACHINES[st.machine].name} with ${designOf(st.machine).blade_count} blades.`},
 {id:'sheet',title:'Choose one sheet of flow',refs:['streamsurface'],controls:[spanC,mach],
  body:['Think of the flow as many thin sheets, one inside the other, like the layers of an onion. The first sheet lies on the hub. The last sheet lies on the shroud.',
   'Move the slider. In the side cut, the [[sheet|sheet]] is only a line. Turn this line about the axis and you get the full sheet in 3-D.',
   'This tool calls the position of the sheet the span: 0 % at the hub and 100 % at the shroud. The real flow can leave this sheet and twist, most of all in radial machines. The simple sheet is still the usual place to draw a blade.'],
  scene(st){const d=designOf(st.machine),x=sheetPrims(st,0,{noBlades:true});
   return{main:{cam:camOf(st),prims:[...wall(d,'hub',.55),...blades(d,.85,{angle:bladeTurn(st,x.sh)}),...x.prims,...axis(d)]},side:[meridional(d,[line(layerLine(d,st.span),'sheet',3),text(layerLine(d,st.span)[30],'sheet','sheet',{dx:8,dy:-8})])]}},
  now:st=>{const sh=sheetOf(st),r=sh.st.map(q=>q.p[1]);return Math.max(...r)-Math.min(...r)<.5?`This sheet is a cylinder with a radius of ${fx(sh.R)} mm.`:`This sheet is a funnel. Its radius grows from ${fx(sh.row.mer[0][1])} mm at the inlet edge to ${fx(sh.row.mer.at(-1)[1])} mm at the outlet edge.`}},
 {id:'cut',title:'The sheet cuts every blade',refs:['b2b'],controls:[{key:'hide',type:'check',label:'Hide the blades, keep only the cuts'},spanC,mach],
  body:['Where the [[sheet|sheet]] goes through a blade, it leaves a [[blade|cut mark]]. The mark has the shape of a thin wing.',
   'Each blade leaves one mark. All marks are the same, because all blades are the same. They have the same distance to each other.',
   'Now hide the blades. Only the sheet with its marks stays. This is all that the blade-to-blade view shows.'],
  scene(st){const d=designOf(st.machine),x=sheetPrims(st,0);
   return{main:{cam:camOf(st),prims:[...wall(d,'hub',.4),...(st.hide?[]:blades(d,.28,{angle:bladeTurn(st,x.sh)})),...x.prims,...axis(d)]},side:[meridional(d,[line(layerLine(d,st.span),'sheet',3)])]}},
  now:st=>`${sheetOf(st).Z} blades leave ${sheetOf(st).Z} cut marks on the sheet.`},
 {id:'unroll',title:'Cut the sheet open and lay it flat',refs:['mprime'],controls:[openC,spanC,mach],
  body:['Cut the [[sheet|sheet]] between two blades, as you cut the label of a can. Then open it. Press Play, or move the slider. The cut follows the shape of the blades, so the two ends of the flat sheet are slanted.',
   'The flat result is the blade-to-blade view. Across the picture you go [[theta|around the axis]]. Up the picture you go [[m|along the channel]]. The real liquid does both at the same time, so it moves at a slant.',
   'Where do you stand? The arrow in the side cut shows it: at a right angle to the sheet. For the axial pump you stand outside and look toward the axis.',
   'A cylinder opens without any change. The curved funnel of the radial pump does not: it must be stretched in some places and shrunk in others. Try the radial pump. Step 6 shows what this changes, and what it does not change.'],
  scene(st){const x=sheetPrims(st,st.open),s=st.open,e=x.sh.st,F=x.F,out=x.prims;
   if(s>.98){const a=e[0],p=F(-Math.PI+a.c,a.mp),q=F(-Math.PI+a.c+.9,a.mp),b=e.at(-1),w=F(-Math.PI+a.c,b.mp);out.push(arrow(p,q,'theta'),text(q,'around: θ','theta',{dy:16}),arrow(p,w,'m'),text(w,'along the channel: m','m',{dy:-8}))}
   const d=designOf(st.machine);return{main:{lock:s,cam:openCam(st,x.sh,s),prims:s<.02?[...wall(d,'hub',.4),...out,...axis(d)]:out},side:[meridional(d,[line(layerLine(d,st.span),'sheet',3),...eye(d,st.span)])]}},
  now:st=>{const side=viewerSide(designOf(st.machine));return st.open<.02?'The sheet is closed. It is still in its place in the machine.':st.open>.98?`Flat. You stand on the ${side} side and look at the other wall.`:'The sheet opens. Follow one cut mark with your eyes.'}},
 {id:'read',title:'One point in every picture',refs:['b2b','mprime'],controls:[{key:'along',type:'range',label:'Move the point along the channel',min:0,max:1,step:.01,play:true,show:x=>Math.round(x*100)+' %'},{key:'across',type:'range',label:'Move the point from one blade to the next',min:0,max:1,step:.01,show:x=>Math.round(x*100)+' %'},spanC,mach],
  body:['The round point is the same place in the machine in every picture. Move it, and look at all pictures.',
   'Move it [[m|along the channel]]: it goes up in the flat view. Move it [[theta|from one blade to the next]]: it goes across. In the side cut it then does not move at all, because the side cut cannot show the direction around the axis.',
   'This is the meaning of the name: the view shows the space from one blade to the next blade.',
   'Books and programs draw this view in different positions. The design window of this tool, the workbench, puts [[m|the channel]] across and [[theta|θ]] up. It is the same sheet, turned, and seen from its other side. So first ask which axis is θ.'],
  scene(st){const d=designOf(st.machine),x=sheetPrims(st,0,{alpha:.22}),sh=x.sh,mp=st.along*sh.mpTE,c=lookup(sh,mp,q=>q.c),j=Math.floor(sh.Z/2),th=x.phi(j)+c+(st.across-.5)*x.pitch+x.pitch/2,p=x.F(th,mp),mer=[lookup(sh,mp,q=>q.p[0]),lookup(sh,mp,q=>q.p[1])];
   const f=chart(sh),pt=[(c+st.across*f.pitch)*f.R,mp*f.R],a=c*f.R,b=(c+f.pitch)*f.R;f.prims.push(line([[a,pt[1]],[b,pt[1]]],'theta',1.6,{dash:[4,3]}),dot(pt,'ink',6));
   return{main:{cam:camOf(st),prims:[...wall(d,'hub',.35),...x.prims,...axis(d),dot(p,'ink',7)]},side:[f,meridional(d,[line(layerLine(d,st.span),'sheet',3),dot(mer,'ink',6)]),asWorkbench(f)]}},
  now:st=>{const sh=sheetOf(st),r=lookup(sh,st.along*sh.mpTE,q=>q.p[1]);return`The point is at radius ${fx(r)} mm. Here the distance from blade to blade is 2πr/Z = ${fx(TAU*r/sh.Z)} mm.`}},
 {id:'map',title:'A map, not a photo',refs:['mprime','mercator'],controls:[openC,{key:'circles',type:'check',label:'Show circles of equal real size'},spanC,Object.assign({},mach)],
  start:{machine:'radial',open:0},
  body:['The circles all have the same real size. Unroll the funnel: near the inlet they become large, and near the outlet they become small. So you must not measure a length in this picture.',
   'But each circle stays round. So the angles are true everywhere. The reason: every ring around the axis gets the same width in the flat view, so a small ring is stretched more.',
   'The view then stretches the other direction by the same amount. So the vertical axis is not the simple length m. It is m′, where each small step dm is divided by the radius: [[m|dm′ = dm / r]].',
   'You know this idea already. A world map in the Mercator projection uses the same rule: the countries near the poles look too large, but each direction is right. Blade design needs right directions, because the blade angle is the main thing that we design.'],
  scene(st){const x=sheetPrims(st,st.open),sh=x.sh,rows=[.08,.36,.64,.92],rad=.05*sh.R*Math.min(1,14/sh.Z+.6);
   if(st.circles)for(const a of rows){const mp=a*sh.mpTE,r=lookup(sh,mp,q=>q.p[1]),c=lookup(sh,mp,q=>q.c);for(let j=0;j<sh.Z;j++)x.prims.push(poly(lin(17,0,TAU).map(t=>x.F(x.phi(j)+x.pitch/2+c+rad/r*Math.cos(t)-(j===sh.Z-1?x.pitch*sh.Z:0),mp+rad/r*Math.sin(t))),'m',.85,{bias:3}))}
   return{main:{lock:st.open,cam:openCam(st,sh,st.open),prims:x.prims},side:[meridional(designOf(st.machine),[line(layerLine(designOf(st.machine),st.span),'sheet',3)])]}},
  now:st=>{const sh=sheetOf(st),k=q=>sh.R/q;return`In the flat view, a length at the inlet edge is drawn ${fx(k(sh.row.mer[0][1]),2)} times its real size, and at the outlet edge ${fx(k(sh.row.mer.at(-1)[1]),2)} times.`}},
 {id:'check',title:'Check yourself',refs:[],controls:[],
  body:['Answer before you look back. The answer shows immediately, with the reason.'],
  quiz:[{q:'Look at the flat sheet in this chapter. What is across the picture?',a:[['The radius',false,'The radius is up in the meridional view. It is not an axis of this picture.'],['The way around the axis (θ)',true,'Yes. If you go to the side, you come to the next blade.'],['The axis of the machine',false,'The axis is not in this picture. The sheet goes around it.']]},
   {q:'A blade looks 30 mm long in the flat view of a radial pump. Is it 30 mm long?',a:[['Yes',false,'Only a sheet with one radius keeps its lengths. This sheet is a funnel.'],['Not necessarily. The picture keeps angles, not lengths',true,'Yes. Read angles here. Read lengths in mm from the design values.']]},
   {q:'Which picture tells you how high the channel is from hub to shroud?',a:[['The blade-to-blade view',false,'It shows one sheet only. It has no direction from hub to shroud.'],['The meridional view',true,'Yes. That is why we always need both pictures.']]}],
  scene(st){const x=sheetPrims(st,1);return{main:{lock:1,cam:openCam(st,x.sh,1),prims:x.prims},side:[meridional(designOf(st.machine),[line(layerLine(designOf(st.machine),st.span),'sheet',3)])]}},now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
