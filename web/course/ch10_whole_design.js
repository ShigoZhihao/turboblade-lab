/* Chapter 10: design one pump from the first number to the last check, with one set of numbers for all steps. */
(function(root){'use strict';
const C=root.TBCourse,{TAU,clamp,fx,cached,MACHINES,designOf,sheet,at,ring,poly,line,arrow,dot,text,blades,wall,axis,bounds,meridional,chart,plot,triangle,flatView,D}=C.lib,R=D.RANGE;
const KEYS=['Q','H','n','psi','phi2','eye','Z','tmax','bulge'],key=st=>KEYS.map(k=>st[k]).join('/');
const P=st=>cached('p10/'+key(st),()=>C.lib.D.pump(Object.fromEntries(KEYS.map(k=>[k,st[k]]))));
// The design of the tool for these numbers. When the 1-D rules give no sensible radial wheel, the example rotor is drawn instead.
const M=st=>cached('m10/'+key(st),()=>{const p=P(st);try{if(p.r2<1.15*p.r1s)throw 0;return{p,d:p.design(),ok:true}}catch(e){return{p,d:designOf('radial'),ok:false}}});
const SH=st=>cached('s10/'+key(st),()=>sheet(M(st).d,.5));
// ref: a dashed ring of 100 mm radius, so that the size of the wheel can be seen against it.
const rotor=(st,ref)=>{const d=M(st).d,b=bounds(d),z=d.hub[3][0],th=MACHINES.radial.yaw;
 return{cam:Object.assign({yaw:th,pitch:MACHINES.radial.pitch},b,ref?{radius:Math.max(b.radius,125)}:{}),prims:[...wall(d,'hub',.75),...blades(d),...axis(d),...(ref?[ring([z,100],'muted',1.6,{dash:[6,4]}),text(at([z,100],th),'ring: 100 mm','muted',{dy:-8})]:[])]}};
// Side cut with a wide frame, so that it has the same shape as the other side pictures.
const mer=d=>{const v=meridional(d),h=v.box[3]-v.box[1];v.box=[v.box[0],v.box[1],Math.max(v.box[2],v.box[0]+2.1*h),v.box[3]];return v};
const gate=f=>st=>M(st).ok?f(st):`n_q = ${fx(P(st).nq,0)}. The 1-D rules give no sensible radial wheel for these numbers. The picture shows an example rotor.`;
const sl=(k,label,min,max,step,show)=>({key:k,type:'range',label,min,max,step,show}),f2=x=>fx(x,2);
const cQ=sl('Q','Flow Q',.005,.04,.001,x=>fx(x*1000,0)+' l/s'),cH=sl('H','Head H',5,40,1,x=>fx(x,0)+' m'),cN=sl('n','Speed n',1000,3000,50,x=>fx(x,0)+' rpm');
const cPsi=sl('psi','Head coefficient ψ',.35,.6,.01,f2),cPhi=sl('phi2','Flow coefficient φ₂',.05,.2,.01,f2),cZ=sl('Z','Number of blades Z',3,10,1,String);
const band=nq=>nq<R.radial[0]?'range below the radial wheels':nq<R.radial[1]?'radial range':nq<R.mixed[1]?'mixed range':'axial range';

/* The five checks: value v, scale a..b, allowed lo..hi, text of the rule, and the station of the design loop that causes a failure. */
const checks=st=>{const p=P(st);return[
 {name:'Specific speed n_q',v:p.nq,a:0,b:150,lo:R.radial[0],hi:R.radial[1],f:x=>fx(x,0),rule:'about 10 to 65 for a radial wheel',go:0},
 {name:'Slowdown W2 / W1',v:p.slowdown,a:.2,b:2,lo:.7,hi:1e9,f:f2,rule:'at least 0.7 (above 1: no slowdown)',go:1},
 {name:'Outlet angle β₂',v:p.beta2,a:-90,b:60,lo:-75,hi:-45,f:x=>fx(x,0)+'°',rule:'−75° to −45° (rule of this course)',go:1},
 {name:'Outlet width b2 / r2',v:p.b2/p.r2,a:0,b:.5,lo:.015,hi:.3,f:x=>fx(x,3),rule:'0.015 to 0.3 (rule of this course)',go:1},
 {name:'Closed inlet part',v:100*(1-p.open[0]),a:0,b:40,lo:0,hi:20,f:x=>fx(x,0)+' %',rule:'at most 20 % at the inlet edge',go:4}]};
const pass=c=>c.v>=c.lo&&c.v<=c.hi;
function bars(st,W,Hh,full){
 const x0=W*(full?.36:.4),x1=W*(full?.8:.76),X=(c,v)=>x0+(x1-x0)*clamp((v-c.a)/(c.b-c.a),0,1),out=[];
 checks(st).forEach((c,i)=>{const y=Hh-(i+.5)*Hh/5,col=pass(c)?'ok':'warn',b=Math.min(c.hi,c.b);
  out.push(line([[x0,y],[x1,y]],'guide',1.5),poly([[X(c,c.lo),y-8],[X(c,b),y-8],[X(c,b),y+8],[X(c,c.lo),y+8]],'ok',.3),text([6,y],c.name,'ink',{dy:full?-2:4}),dot([X(c,c.v),y],col,8),text([x1+14,y],c.f(c.v),col,{dy:4,bold:true}));
  if(full)out.push(text([6,y],c.rule,'muted',{dy:15}))});
 return out;
}
const fails=st=>checks(st).filter(c=>!pass(c)),sorry=st=>M(st).ok?'':'No sensible radial wheel here, so the picture is an example. ';
const nqSide=p=>plot({x:[3,400],xlog:true,xt:[5,10,20,50,100,200],y:[0,1],yt:[],title:'Specific speed',note:'rpm, m³/s, m',bands:[{x:R.radial,c:'signal',name:'radial'},{x:R.mixed,c:'ok',name:'mixed'},{x:R.axial,c:'warn',name:'axial'}],marks:[{p:[p.nq,.5],c:'ink',name:fx(p.nq,0)}],xl:'n_q = n √Q / H^0.75'});
// Sizes in mm on the side cut of the design that is drawn.
function sized(d){
 const R=d.hub[3][1],zh=d.hub[3][0],zs=d.shroud[3][0],s=d.shroud[0][1],e=.14*Math.max(zh,R),x=zh+.6*e,y=R+.7*e,xi=-.5*e,v=mer(d),two=(a,b)=>[arrow(a,b,'ink',{w:1.6}),arrow(b,a,'ink',{w:1.6})];
 v.prims.push(...two([x,0],[x,R]),text([x,R/2],'r2','ink',{dx:7}),...two([zs,y],[zh,y]),text([(zs+zh)/2,y],'b2','ink',{dy:-8,align:'center'}),...two([xi,0],[xi,s]),text([xi,s],'r1','ink',{dy:-8,align:'center'}),
  ...[['r2 = '+fx(R,0),.8],['b2 = '+fx(zh-zs,1),.6],['r1 = '+fx(s,0),.4]].map(([t,k])=>text([zh+2.4*e,R*k],t+' mm','ink')));
 return v;
}
// Both speed triangles at the middle of the span: inlet left, outlet right, with the blade direction. Speeds in m/s.
function triPair(p){
 const a=p.le[1],b=p.te,g=.15*(a.U+b.U),ox=a.U+g,T=ox+1.25*Math.max(b.U,b.Cu),Hc=1.15*Math.max(a.Cm,b.Cm,a.W,b.W),W=Math.max(1.15*T,2.1*Hc/.75),x0=-(W-T)/2,Hh=W/2.1;
 return{title:'Speed triangles at mid span',note:'speeds in m/s, thick line = blade',box:[x0,-.2*Hh,x0+W,.8*Hh],prims:[...triangle(a,{metal:a.metal}),...triangle(b,{origin:[ox,0],metal:b.metal}),text([a.U/2,0],'inlet','ink',{dy:34,align:'center',bold:true}),text([ox+b.U/2,0],'outlet','ink',{dy:34,align:'center',bold:true})]};
}
const solidity=st=>D.solidity(M(st).d).sigma;
const STN=[['Numbers','Q  H  n'],['Size','ψ  φ₂  eye'],['Channel','hub, shroud'],['Speed triangles','U  C  W'],['Blade','Z  t  β'],['1-D checks','five bars'],['Flow calculation','quasi-3-D'],['Test','off design']];
function loop(st){
 const bad=fails(st)[0],act=bad?bad.go:6,pos=STN.map((_,k)=>{const a=Math.PI/2-k*TAU/8;return[330+250*Math.cos(a),215+135*Math.sin(a)]}),out=[];
 pos.forEach((q,k)=>{const n=pos[(k+1)%8],dx=n[0]-q[0],dy=n[1]-q[1],e=Math.min(Math.abs(dx)>1?64/Math.abs(dx):9,Math.abs(dy)>1?24/Math.abs(dy):9)+.04;out.push(arrow([q[0]+dx*e,q[1]+dy*e],[n[0]-dx*e,n[1]-dy*e],'muted',{w:2}))});
 pos.forEach((q,k)=>{const box=[[q[0]-62,q[1]-24],[q[0]+62,q[1]-24],[q[0]+62,q[1]+24],[q[0]-62,q[1]+24]];
  out.push(poly(box,k===act?(bad?'warn':'ok'):'guide',k===act?.4:.12),line([...box,box[0]],'ink',k===act?2:1,{a:k===act?1:.4}),text([q[0],q[1]],STN[k][0],'ink',{align:'center',bold:true,dy:-3}),text([q[0],q[1]],STN[k][1],'muted',{align:'center',dy:13}))});
 const msg=bad?[`${bad.name}: ${bad.f(bad.v)}`,'allowed: '+bad.rule,'Go back to: '+STN[act][0]]:['All five checks pass.','Next: the flow calculation, then the test.',''];
 msg.forEach((t,i)=>out.push(text([330,248-i*22],t,i===2?(bad?'warn':'ok'):'ink',{align:'center',bold:i===2})));
 out.push(text([330,16],'The 1-D way does not tell: losses, cavitation, stress, the real 3-D flow.','muted',{align:'center'}));
 return out;
}
const quiz=[{q:'A job needs a small flow and a very great head. Which wheel fits?',a:[['A propeller (axial)',false,'A propeller moves much flow at a small head. For this job n_q is small, not large.'],['A flat wheel with a narrow channel (radial)',true,'Yes. A small n_q gives a radial wheel with a narrow outlet.'],['Any wheel. n_q does not matter',false,'n_q is the one number that links the job to the shape of the wheel.']]},
 {q:'Your pump has n_q = 9, below the radial range. Q and H come from the job. Which change moves n_q up?',a:[['Raise the head H',false,'H is in the bottom of n_q = n √Q / H^0.75. More head makes n_q smaller.'],['Add more blades',false,'Z is not in the formula of n_q. It changes slip and the closed part of the inlet.'],['Raise the speed n',true,'Yes. n_q grows with n, and the speed is the free choice of the designer.']]},
 {q:'A 1-D design passes all five checks. What do you know?',a:[['The pump will reach the planned efficiency',false,'The 1-D rules do not tell the losses. They give a first estimate only.'],['It is a first estimate. A flow calculation and a test must follow',true,'Yes. 1-D does not tell losses, cavitation, stress or the real 3-D flow.'],['No more checks are needed',false,'The design must also be checked away from the design point.']]}];

const chapter={id:'whole_design',title:'All together: design one pump',
 cover:[2,{}],
 goal:'After this chapter you can go from flow, head and speed to a first design of a radial pump, judge it with five checks, and repair a failed check.',
 state:{Q:.02,H:12,n:1450,psi:.5,phi2:.1,eye:1,Z:6,tmax:4,bulge:0},
 steps:[
 {id:'wish',title:'Start with the job',refs:['design_order'],controls:[cQ,cH,cN],
  body:['You design one pump now. The job gives the flow Q (liquid per second) and the head H (the height to which the pump lifts the liquid). You choose the speed n (turns per minute), often from the motors that you can buy. Move the sliders. The rotor follows at once.',
   'The first design step turns these three numbers into one number for the shape: the specific speed n_q = n √Q / H^0.75, with n in rpm, Q in m³/s and H in m. A small n_q gives a flat wheel. A large n_q gives a propeller.',
   'The bands are about 10 to 65 for a radial wheel, 65 to 140 for a mixed wheel and 140 to 340 for an axial wheel. They are read from a chart, so they are not sharp. This course designs the radial wheel.',
   'The rotor comes from simple 1-D rules: one mean speed at each place, with no effect of the walls. They give a first estimate, not a proof of performance. Above the radial range the wheel is a poor choice, and far above it there is none.'],
  scene:st=>({main:rotor(st,1),side:[nqSide(P(st)),mer(M(st).d)]}),
  now:gate(st=>{const p=P(st);return`${fx(st.Q*1000,0)} l/s to ${fx(st.H,0)} m at ${fx(st.n,0)} rpm gives n_q = ${fx(p.nq,0)}, the ${band(p.nq)}. The ideal power ρ g Q H is ${fx(9.80665*st.Q*st.H,2)} kW, and the rotor has a diameter of ${fx(2*p.r2*1000,0)} mm.${p.nq>R.radial[1]?' The drawn radial wheel is a poor choice for this job.':''}`})},
 {id:'size',title:'Choose the size of the wheel',refs:['head_coefficient','flow_coefficient'],controls:[cPsi,cPhi,sl('eye','Size of the eye',.6,1.6,.05,x=>f2(x)+' × the smallest-W eye')],
  body:['The head coefficient ψ = g H / U₂² says how much head each unit of rim speed makes. U₂ is the speed of the blade at the outlet rim. High values need many blades. With 4 to 8 blades, stay at or below about 0.5.',
   'So the rim speed is U₂ = √(g H / ψ). The outlet radius is r₂ = U₂ / ω, with ω the turn rate in rad/s. A larger ψ gives a smaller wheel.',
   'The flow coefficient φ₂ = Cm₂ / U₂ sets the speed Cm₂ along the channel at the outlet. It is about 0.05 to 0.30. The flow then fixes the outlet width: Q = 2π r₂ b₂ Cm₂, with the closed part of the blades counted.',
   'The eye is the inlet opening. Its size is a multiple of the eye where the speed seen by the blade tip is smallest. Too small an eye rushes the liquid. Too large an eye speeds up the blade tips.'],
  scene:st=>({main:rotor(st,1),side:[sized(M(st).d)]}),
  now:gate(st=>{const p=P(st);return`ψ = ${f2(st.psi)} gives U₂ = ${fx(p.U2,1)} m/s and r₂ = ${fx(p.r2*1000,0)} mm. The outlet width is b₂ = ${fx(p.b2*1000,1)} mm and the eye radius is ${fx(p.r1s*1000,0)} mm.`})},
 {id:'blade',title:'Choose the blades',refs:['slip','solidity'],controls:[cZ,sl('tmax','Thickest part tmax',1,8,.5,x=>fx(x,1)+' mm'),sl('bulge','Bulge of the angle',-15,15,1,x=>fx(x,0)+'°')],
  body:['Z is the number of blades. More blades guide the liquid better, but they close more of the channel. Solidity is the blade length divided by the distance between blades at mid length. Pumps use 4 to 8 blades.',
   'The liquid still lags a little behind the blade at the outlet. This is slip: the liquid gets less turn than the blade has. This course uses slip = √(cos β₂) / Z^0.7 as a part of U₂. With fewer blades the slip grows, so the course turns the outlet angle β₂ to keep the head.',
   'Angles β are measured from the direction along the channel. They are positive toward +θ, the way the rotor turns. A pump blade leans backward, so its β is negative.',
   'tmax is the thickest part of the blade. The bulge turns the angle early or late between β₁ and β₂. It does not change the end angles. In the triangles, C = U + W. The thick line is the blade.'],
  scene:st=>({main:rotor(st),side:[chart(SH(st)),triPair(P(st))]}),
  now:gate(st=>{const p=P(st),q=SH(st).row;return`${st.Z} blades give solidity ${fx(solidity(st),1)}. Slip takes ${fx(100*p.slip,0)} % of U₂, and the blades close ${fx(100-100*p.open[0],0)} % of the inlet. The angle goes from β₁ = ${fx(p.beta1[1],0)}° to β₂ = ${fx(p.beta2,0)}°, a wrap angle of ${fx((q.theta.at(-1)-q.theta[0])*180/Math.PI,0)}°.${p.beta2>0?' The blade leans forward: too few blades for this head coefficient.':''}`})},
 {id:'judge',title:'Judge the design',refs:['loading','design_order'],controls:[cPsi,cPhi,cZ],
  body:['Now the design meets its limits. Each bar is one check. The green band is the allowed range. The dot is your pump. It is green inside the band and orange outside. Move the sliders until all dots are green.',
   'The slowdown W₂ / W₁ says how much the liquid slows down between the blades. Strong slowing makes the flow leave the blade. A study of radial compressors keeps this ratio at 0.7, because a low value can make the flow leave the blade. We take 0.7 as a first limit for pumps.',
   'The closed part of the inlet must stay below 20 %. The n_q range is about 10 to 65, read from a chart. The limits for β₂ and for b₂ / r₂ are rules of this course. Each rule is written under its bar.'],
  scene:st=>({main:flatView([0,0,660,430],bars(st,660,430,true)),side:[mer(M(st).d)]}),
  now:st=>{const f=fails(st);return sorry(st)+(f.length?`${5-f.length} of 5 checks pass. Outside the limit: ${f.map(c=>c.name+' = '+c.f(c.v)).join(', ')}.`:'All 5 checks pass. The first estimate is inside every limit.')}},
 {id:'loop',title:'Go back and repair',refs:['design_order','limits_1d'],controls:[cH,cN,cPsi],start:{H:40,n:1000},
  body:['A first design rarely passes every check. Design is a loop: numbers, size, channel, speed triangles, blade, checks, flow calculation, test. A failed check sends you back to the step that caused it.',
   'This step sets H to 40 m and n to 1000 rpm. The head is great for this speed, so n_q is below the radial range. Which slider repairs it? Try H, n and ψ. The orange station shows where the loop sends you back.',
   'The 1-D way does not tell four things: the losses, the stress in the blades, the real 3-D flow, and cavitation (the liquid boils where the pressure is too low). The quasi-3-D flow calculation, which solves the flow on a few sheets, and the test away from the design point come next.'],
  scene:st=>({main:flatView([0,0,660,430],loop(st)),side:[Object.assign(flatView([0,0,400,190],bars(st,400,190,false)),{title:'The five checks',note:'dot = your pump, green = allowed'}),mer(M(st).d)]}),
  now:st=>{const f=fails(st);return sorry(st)+(f.length?`${f[0].name} is ${f[0].f(f[0].v)}, and the limit is ${f[0].rule}. The loop goes back to "${STN[f[0].go][0]}".`:'All 5 checks pass. The loop moves on to the flow calculation.')}},
 {id:'check',title:'Check yourself',refs:[],controls:[],
  body:['Answer before you look back. The answer shows immediately, with the reason.'],quiz,
  scene:st=>({main:rotor(st),side:[mer(M(st).d)]}),now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
