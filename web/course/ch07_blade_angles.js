/* Chapter 7: how the blade angles follow from the flow. */
(function(root){'use strict';
const C=root.TBCourse,{D,G,V,TAU,RAD,DEG,lerp,lin,fx,cached,MACHINES,sheet,rowAt,at,poly,line,arrow,dot,text,blades,wall,axis,bounds,chart,plot,triangle}=C.lib;

// The pump of chapter 10 with the blade count o.Z and the bulge o.bulge. Its design is a real design of the tool.
const P=o=>cached('p7/'+JSON.stringify(o),()=>D.pump(o)),DS=o=>cached('d7/'+JSON.stringify(o),()=>P(o).design());
const pct=x=>Math.round(x*100)+' %';
const rangeC=(key,label,min,max,step,show)=>({key,type:'range',label,min,max,step,show});
// Inlet at span v when the flow is f times the design flow: blade speed, meridional speed, flow angle and blade angle (signs as in the tool).
function inlet(p,f,v){const r=lerp(p.r1h,p.r1s,v),U=p.omega*r;
 return{r:r*1000,U,Cm:f*p.Cm1,beta:-Math.atan(U/(f*p.Cm1))*DEG,metal:-(Math.atan(U/p.Cm1)*DEG-p.in.inc)}}
// Outlet with the blade angle of the design at Z = 6: the part of U2 lost to slip is s U2, with s from the formula of Wiesner.
function outlet(Z){const p=P({}),s=D.slip(p.beta2,Z),Cu=p.U2*(1-s)+p.Cm2*Math.tan(p.beta2*RAD),ideal=p.U2+p.Cm2*Math.tan(p.beta2*RAD);
 return{p,s,Cu,ideal,beta:Math.atan2(Cu-p.U2,p.Cm2)*DEG}}
// A box with the right shape for the points, so that nothing leaves the picture.
function fit(pts,asp,pad=.25){const x=pts.map(q=>q[0]),y=pts.map(q=>q[1]),w=(Math.max(...x)-Math.min(...x))*(1+2*pad),h=(Math.max(...y)-Math.min(...y))*(1+2*pad),W=Math.max(w,h*asp,1e-6),H=W/asp,cx=(Math.min(...x)+Math.max(...x))/2,cy=(Math.min(...y)+Math.max(...y))/2;return[cx-W/2,cy-H/2,cx+W/2,cy+H/2]}
const dir=b=>[Math.sin(b*RAD),Math.cos(b*RAD)];
const tri=(title,t,metal,extra=[],pts=[])=>{const o=triangle(t,{metal}),L=1.15*Math.hypot(t.Cu-t.U,t.Cm),m=metal===undefined?[]:[[t.U+L*dir(metal)[0],L*dir(metal)[1]]];
 return{title,note:'speeds in m/s',box:fit([[0,0],[t.U,0],[t.Cu,t.Cm],...m,...pts],400/190,.3),prims:[...o,...extra]}};
// The angle between two directions at a point of the flat chart, drawn as a wedge.
const wedge=(o,a,b,r,c)=>{const p=lin(9,a,b).map(x=>[o[0]+r*dir(x)[0],o[1]+r*dir(x)[1]]);return poly([o,...p],c,.5)};
const cam=d=>Object.assign({yaw:MACHINES.radial.yaw,pitch:MACHINES.radial.pitch},bounds(d));
// The flat chart around one end of the mid sheet. k: 0 for the leading edge, 1 for the trailing edge.
function edgeView(d,k,build){const sh=cached('sh7/'+d.blade_count+JSON.stringify(d.beta),()=>sheet(d,.5)),f=chart(sh,{neighbours:0}),S=f.S,e=f.P(k?S.c.at(-1):S.c[0]),w=2.2*TAU/6*f.R,h=w/(660/430),L=.36*h,prims=[];
 const box=[e[0]-.5*w,e[1]-(k?.62:.4)*h,e[0]+.5*w,e[1]+(k?.38:.6)*h],inb=q=>q[0]>=box[0]&&q[0]<=box[2]&&q[1]>=box[1]&&q[1]<=box[3];
 for(let j=-3;j<=3;j++){const A=S.a.map(q=>f.P(q,j)),B=S.b.map(q=>f.P(q,j)),ix=A.map((_,i)=>i).filter(i=>inb(A[i])&&inb(B[i]));if(ix.length>1)prims.push(poly([...ix.map(i=>A[i]),...ix.map(i=>B[i]).reverse()],'blade',j?.55:.95))}
 return{title:k?'Trailing edge, seen flat':'Leading edge, seen flat',note:'around the axis across, along the flow up',box,prims:[...prims,...build(e,L,h)]}}

const chapter={id:'blade_angles',title:'How do we choose the blade angles?',
 cover:[0,{f:.7}],
 goal:'After this chapter you can say why the blade angle at the inlet follows the flow, why blades are twisted, and why the liquid leaves at another angle than the blade.',
 state:{f:1,span:.5,Z:6,bulge:0},
 steps:[
 {id:'incidence',title:'The blade should point into the flow',refs:['incidence'],
  controls:[rangeC('f','Flow, as a part of the design flow',.5,1.5,.05,pct)],
  body:['Look at the front edge of a blade, the leading edge. The blade moves, so the liquid does not meet a blade at rest. It meets the blade with the [[W|speed W seen from the blade]].',
   'The blade should point along W. The angle between W and the [[blade|blade direction]] at the leading edge is the incidence. A small incidence gives little loss. The loss grows on both sides of this small range. This course assumes 2° at the design flow.',
   'The angle β is measured from the direction along the channel, positive toward +θ. The rotor turns toward +θ. So the liquid arrives with a negative β, and a pump blade that leans backward has a negative β too.',
   'The metal of the blade does not change. Move the flow and watch W. With less flow the liquid comes in at a larger angle. A large angle can make the flow leave the surface of the blade. This tool does not calculate that, so the picture shows only the angle.'],
  scene(st){const p=P({}),d=DS({}),F=inlet(p,st.f,.5),i=Math.abs(F.beta)-Math.abs(F.metal),t={U:F.U,Cm:F.Cm,Cu:0};
   const main=edgeView(d,0,(e,L)=>{const fd=dir(F.beta),md=dir(F.metal),a=[e[0]-L*fd[0],e[1]-L*fd[1]];
    return[wedge(e,F.beta,F.metal,-.7*L,'warn'),line([[e[0]-1.15*L*md[0],e[1]-1.15*L*md[1]],e],'blade',2.4,{dash:[5,4]}),arrow(a,e,'W',{w:3.6}),text(a,'W','W',{bold:true,dx:i>0?10:-10,dy:4,align:i>0?'left':'right'}),
     text([e[0]-1.15*L*md[0],e[1]-1.15*L*md[1]],'blade direction','blade',{dx:i>0?-12:12,dy:10,align:i>0?'right':'left'}),text([e[0]-.55*L*fd[0],e[1]-.55*L*fd[1]],'incidence '+fx(i,1)+'°','warn',{bold:true,dx:i>0?14:-14,dy:-2,align:i>0?'left':'right'})]});
   return{main:{box:main.box,prims:main.prims},side:[tri('Velocity triangle at the leading edge',t,F.metal)]}},
  now:st=>{const F=inlet(P({}),st.f,.5);return`At ${pct(st.f)} of the design flow, W arrives at β = ${fx(F.beta,1)}° and the blade points to ${fx(F.metal,1)}°: the incidence is ${fx(Math.abs(F.beta)-Math.abs(F.metal),1)}°.`}},
 {id:'twist',title:'Why blades are twisted',refs:['twist'],
  controls:[rangeC('span','Place on the leading edge: hub to shroud',0,1,.05,x=>Math.round(x*100)+' %')],
  body:['Go along the leading edge from the hub to the shroud, the outer wall. The speed along the channel Cm stays about the same. The [[U|blade speed U]] grows with the radius.',
   'So the [[W|speed W]] leans more at the shroud than at the hub. The blade must point along W at each radius. Its angle must change along the edge.',
   'This change of angle along the edge is the twist. A blade without twist fits the flow at one radius only. This course keeps the same Cm along the edge, so tan β = −U / Cm for W, and the blade stays 2° away from it. The arrows in the picture show W at three radii and at your place.'],
  scene(st){const p=P({}),d=DS({}),F=inlet(p,1,st.span),L=.8*p.r1s*1000,arr=(v,o,n)=>{const q=rowAt(d,v),k=q.theta[0],e=V.unit(V.sub(q.mer[1],q.mer[0])),g=inlet(p,1,v),em=[e[1]*Math.cos(k),e[1]*Math.sin(k),e[0]],et=[-Math.sin(k),Math.cos(k),0],
     w=V.unit(V.sub(V.mul(em,g.Cm),V.mul(et,g.U))),pt=at(q.mer[0],k);return[arrow(V.sub(pt,V.mul(w,L)),pt,'W',o),dot(pt,'ink',o.w>3?6:3.5),...(n?[text(pt,n,'muted',{dx:n==='hub'?-8:8,dy:-8,align:n==='hub'?'right':'left'})]:[])]};
   const rs=lin(21).map(v=>inlet(p,1,v)),r0=inlet(p,1,.5),pl=plot({title:'Blade angle at the leading edge',note:'radius in mm across, β up',x:[10,50],xt:[10,20,30,40,50],y:[Math.floor(rs[20].metal/10)*10,Math.ceil(rs[0].metal/10)*10+6],yt:lin(5,Math.floor(rs[20].metal/10)*10,Math.ceil(rs[0].metal/10)*10),xl:'radius (mm)',yl:'β (deg)',
    curves:[{p:rs.map(q=>[q.r,r0.metal]),c:'muted',dash:[5,4],name:'no twist',at:.2,dy:12},{p:rs.map(q=>[q.r,q.metal]),c:'blade',name:'twisted blade',at:.3,dy:-9}],marks:[{p:[F.r,F.metal],c:'ink'}]});
   return{main:{cam:cam(d),prims:[...wall(d,'hub',.5),...blades(d,.55),...axis(d),...arr(0,{w:2.2,a:.4},'hub'),...arr(.5,{w:2.2,a:.4}),...arr(1,{w:2.2,a:.4},'shroud'),...arr(st.span,{w:3.8})]},side:[tri('Velocity triangle at this radius',{U:F.U,Cm:F.Cm,Cu:0},F.metal),pl]}},
  now:st=>{const p=P({}),F=inlet(p,1,st.span),h=inlet(p,1,0),s=inlet(p,1,1);return`At r = ${fx(F.r,0)} mm the blade moves at ${fx(F.U,1)} m/s and W leans ${fx(F.beta,1)}°. The blade turns from ${fx(h.metal,1)}° at the hub to ${fx(s.metal,1)}° at the shroud.`}},
 {id:'slip',title:'The liquid does not follow the blade to the end',refs:['slip'],
  controls:[rangeC('Z','Number of blades',2,14,1,x=>String(x))],
  body:['Between two blades the liquid turns in the channel. Near the outlet it turns back a little against the turn of the rotor. So it lags, and it leaves at another angle than the blade has.',
   'Look at the trailing edge. The [[blade|blade]] points one way. The real [[W|speed W]] points more toward −θ. The liquid takes less swirl Cu₂ than the blade would give. The lost part is the slip.',
   'The formula of this course is from Wiesner: slip = √(cos β₂) / Z^0.7, as a part of U₂. Fewer blades guide the liquid less, so the slip grows. In axial machines the same effect is called deviation.',
   'Here the blade angle stays as designed for 6 blades. Change Z and watch the real angle. The design already knows the slip: it chose −60° in place of −75°, so that Cu₂ is right. In the next chapters the blade angle follows when you change Z.'],
  scene(st){const o=outlet(st.Z),p=o.p,d=cached('dz7/'+st.Z,()=>Object.assign(G.clone(DS({})),{blade_count:st.Z})),bf=o.beta,bm=p.beta2;
   const main=edgeView(d,1,(e,L)=>{const md=dir(bm),fd=dir(bf);return[wedge(e,bm,bf,.8*L,'warn'),arrow(e,[e[0]+L*md[0],e[1]+L*md[1]],'blade',{w:3.4}),arrow(e,[e[0]+L*fd[0],e[1]+L*fd[1]],'W',{w:3.8}),
    text([e[0]+L*md[0],e[1]+L*md[1]],'blade direction','blade',{dx:8,dy:-6}),text([e[0]+L*fd[0],e[1]+L*fd[1]],'real W','W',{bold:true,dx:-8,dy:-6,align:'right'})]});
   const t0={U:p.U2,Cm:p.Cm2,Cu:o.ideal},t1={U:p.U2,Cm:p.Cm2,Cu:o.Cu},pale=triangle(t0,{names:false}).map(q=>Object.assign({},q,{a:.35})),zs=lin(13,2,14);
   const sl=plot({title:'Slip against the number of blades',note:'blade angle fixed',x:[2,14],xt:[2,4,6,8,10,12,14],y:[0,.56],yt:[0,.1,.2,.3,.4,.5],xl:'blades Z',yl:'slip, part of U₂',curves:[{p:zs.map(z=>[z,D.slip(bm,z)]),c:'theta'}],marks:[{p:[st.Z,o.s],c:'ink'}]});
   return{main:{box:main.box,prims:main.prims},side:[tri('Outlet triangles: pale without slip',t1,undefined,pale,[[t0.Cu,t0.Cm]]),sl]}},
  now:st=>{const o=outlet(st.Z);return`With ${st.Z} blades the slip is ${fx(100*o.s,0)} % of U₂ = ${fx(o.s*o.p.U2,1)} m/s. Cu₂ is ${fx(o.Cu,1)} m/s instead of ${fx(o.ideal,1)} m/s, and W leaves at ${fx(o.beta,1)}° instead of ${fx(o.p.beta2,1)}°.`}},
 {id:'between',title:'From the inlet angle to the outlet angle',refs:['beta_law'],
  controls:[rangeC('bulge','Bulge: where the blade turns',-15,15,1,x=>(x>0?'+':x<0?'−':'')+Math.abs(x)+'°')],
  body:['The inlet angle comes from the flow, and the outlet angle comes from the head. In between the designer is free. The tool joins the two angles with a smooth line and adds a bulge in the middle.',
   'A negative bulge makes β more negative in the middle, so the blade turns early. A positive bulge makes it turn late. The total turn of the blade, the wrap angle, changes with it.',
   'The bulge moves the load along the blade. The blade pushes hard where the swirl r Cu of the liquid grows fast. Where β quickly becomes more negative, the swirl grows slowly, so the push is small there. Only a flow calculation shows the real pressures on the two sides. This chapter does not show them.'],
  scene(st){const d=DS({bulge:st.bulge}),d0=DS({bulge:0}),b=rowAt(d,.5).beta,b0=rowAt(d0,.5).beta,u=rowAt(d,.5).u,all=[...b,...b0],lo=Math.floor(Math.min(...all)/10-.01)*10,hi=Math.ceil(Math.max(...all)/10+.01)*10;
   const pl=plot({title:'Blade angle along the blade',note:'from the inlet edge to the outlet edge',x:[0,1],xt:[0,.25,.5,.75,1],y:[lo,hi+6],yt:lin((hi-lo)/10+1,lo,hi),xl:'place along the blade',yl:'β (deg)',curves:[{p:u.map((x,i)=>[x,b0[i]]),c:'muted',dash:[5,4],name:'bulge 0',at:.5,dy:14},{p:u.map((x,i)=>[x,b[i]]),c:'blade',name:'now',at:.7,dy:-10}]});
   const q=rowAt(d,.5);return{main:{cam:cam(d),prims:[...wall(d,'hub',.5),...blades(d,.6),line(q.mer.map((x,i)=>at(x,q.theta[i])),'ink',3,{bias:4}),...axis(d)]},side:[pl,chart(sheet(d,.5))]}},
  now:st=>{const w=s=>{const q=rowAt(DS({bulge:s}),.5);return(q.theta.at(-1)-q.theta[0])*DEG};return`With a bulge of ${fx(st.bulge,0)}° the blade turns ${fx(Math.abs(w(st.bulge)),0)}° around the axis, against ${fx(Math.abs(w(0)),0)}° without bulge.`}},
 {id:'check',title:'Check yourself',refs:[],controls:[],
  body:['Answer before you look back. The answer shows immediately, with the reason.'],
  quiz:[{q:'The flow drops below the design flow and the blade does not change. What happens at the leading edge?',a:[['The angle between W and the blade grows',true,'Yes. Cm falls, U stays, so W leans more and the incidence grows.'],['The blade turns to follow the flow',false,'The metal of the blade is fixed. Only the flow changes.'],['Nothing, the flow always follows the blade',false,'It does not. This is why we look at the incidence.']]},
   {q:'Why must a blade be twisted from hub to shroud?',a:[['It is easier to make',false,'The reason is the flow, not the making.'],['The blade speed U grows with the radius, so W leans more at the shroud',true,'Yes. The blade must point along W at each radius.'],['The liquid is heavier at the shroud',false,'The weight of the liquid does not change the direction of W.']]},
   {q:'You use fewer blades with the same blade angle at the outlet. What happens to Cu₂?',a:[['It grows',false,'Fewer blades guide the liquid less, so more of it lags.'],['It falls, because the slip grows',true,'Yes. The slip is √(cos β₂) / Z^0.7 of U₂, and it grows when Z falls.'],['It stays the same',false,'The formula of the slip depends on Z.']]}],
  scene(st){const F=inlet(P({}),1,.5);return{main:{cam:cam(DS({})),prims:[...wall(DS({}),'hub',.5),...blades(DS({}),.8),...axis(DS({}))]},side:[tri('Velocity triangle at the leading edge',{U:F.U,Cm:F.Cm,Cu:0},F.metal)]}},now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
