/* Chapter 6: how a blade does work. */
(function(root){'use strict';
const C=root.TBCourse,{G,H,D,PRESETS,TAU,RAD,lin,clamp,fx,cached,rowAt,sheet,at,poly,line,arrow,text,blades,wall,axis,bounds,meridional,chart,plot,triangle,flatView}=C.lib;

// The pump of the whole course, and the closed-form numbers that this chapter uses.
const P=D.pump(),d0=cached('w/d0',()=>P.design()),{U2,Cm2,omega:om}=P,Cm1=P.Cm1,r1=P.r1s,U1=om*r1,RHOQ=1000*P.in.Q,g=D.g,B0=P.beta2;
const cu2=(b,q=1)=>U2+q*Cm2*Math.tan(b*RAD),head=(b,q=1)=>U2*cu2(b,q)/g;
const rotor=b=>cached('w/rotor/'+b,()=>{const d=G.clone(d0);d.beta=d0.beta.map(r=>r.map((x,i)=>clamp(x+d0.stations[i]*(b-B0),-80,80)));return d});
const cam=(d,o={})=>Object.assign({yaw:-1.25,pitch:-.62},bounds(d),o);
const rng=(key,label,min,max,step,unit,o={})=>Object.assign({key,type:'range',label,min,max,step,show:x=>fx(x,step<1?1:0)+unit},o);
// Arrows for the part Cu of the speed C around the axis, at the leading edge (end 0) or the trailing edge (end 1) of every blade.
function swirl(d,end,cu,name){
 const q=rowAt(d,.5),k=end?q.mer.length-1:0,p=q.mer[k],out=[];
 if(Math.abs(cu)<.3)return[text(at(p,q.theta[k]),name+' = 0','muted',{dx:8,dy:14})];
 for(let j=0;j<d.blade_count;j++){const t=q.theta[k]+j*TAU/d.blade_count,a=at(p,t),e=[-Math.sin(t),Math.cos(t)],b=[a[0]+3*cu*e[0],a[1]+3*cu*e[1],a[2]];out.push(arrow(a,b,'theta'));if(!j)out.push(text(b,name,'theta',{dx:6,dy:-6,bold:true}))}
 return out;
}
// A velocity triangle at (x, y), with Cu and Cm marked and, if wanted, the blade direction b through the tip of U.
function tri(U,Cm,Cu,b,o={}){
 const x=o.x||0,y=o.y||0,e=[Math.sin(b*RAD),Math.cos(b*RAD)],out=triangle({U,Cm,Cu},{origin:[x,y]});
 if(o.blade!==false)out.push(line([[x+U-1.2*e[0],y-1.2*e[1]],[x+U+(o.L||5)*e[0],y+(o.L||5)*e[1]]],'blade',4,{a:.5,top:true}));
 if(Math.abs(Cu)>.3)out.push(arrow([x,y-1.8],[x+Cu,y-1.8],'theta',{w:2}),text([x+Cu/2,y-1.8],'Cu','theta',{dy:14,align:'center'}));
 out.push(line([[x+Cu,y],[x+Cu,y+Cm]],'m',1.6,{dash:[4,3]}),text([x+Cu,y+Cm/2],'Cm','m',Cu<.3?{dx:6}:Cu<U?{dx:-6,align:'right'}:{dx:6,dy:12}));
 return out;
}
// The three parts of the work for each kg, for the pump of the course with outlet angle b and radius ratio rr = r₂ / r₁.
function parts(b,rr){
 const u2=U1*rr,cu=u2+Cm2*Math.tan(b*RAD),W1=U1*U1+Cm1*Cm1,W2=(cu-u2)**2+Cm2*Cm2,C2=cu*cu+Cm2*Cm2,p=[(u2*u2-U1*U1)/2,(W1-W2)/2,(C2-Cm1*Cm1)/2];
 return{u2,cu,p,E:u2*cu,R:(p[0]+p[1])/(p[0]+p[1]+p[2])};
}
function bars(a){
 const lab=['(U₂² − U₁²)/2','(W₁² − W₂²)/2','(C₂² − C₁²)/2'],col=['U','W','C'],out=[];let up=0,dn=0;
 a.p.forEach((v,i)=>{const y0=v>=0?up:dn,ly=345-25*(2-i);if(v>=0)up+=v;else dn+=v;
  out.push(poly([[0,y0],[60,y0],[60,y0+v],[0,y0+v]],col[i],.85),poly([[68,ly-5],[80,ly-5],[80,ly+5],[68,ly+5]],col[i],.85),text([86,ly],lab[i]+' = '+fx(v,1),col[i],{bold:true,dy:4}))});
 out.push(poly([[215,0],[275,0],[275,a.E],[215,a.E]],'ink',.7),line([[-10,a.E],[275,a.E]],'muted',1,{dash:[4,3]}),line([[-10,0],[330,0]],'ink',1.2),
  text([283,Math.max(a.E/2,25)+8],'U₂ Cu₂ − U₁ Cu₁','ink',{dy:4}),text([283,Math.max(a.E/2,25)-8],'= '+fx(a.E,1)+' J/kg','ink',{dy:4}),text([0,-30],'in the rotor: '+fx(100*a.R,0)+' % (degree of reaction)','muted',{dy:4}));
 return out;
}
const turb=sw=>cached('w/turb/'+sw,()=>{const d=G.clone(G.normalize(PRESETS.francis_turbine));d.design_point.swirl_te_ms=sw;return{d,r:H.calculate(d)}});
const side=(title,note,box,prims)=>({title,note,box,prims});
const stemp=(b,q)=>({title:'Outlet triangle',note:'speeds in m/s, true angles',box:[-3,-5,19,6],prims:tri(U2,q*Cm2,cu2(b,q),b)});

const cuC=rng('cu','Turn given to each kg, Cu₂',0,14,.2,' m/s'),b2C=rng('b2','Outlet blade angle β₂',-75,30,1,'°'),qC=rng('qr','Flow compared with the design flow',0,1.6,.05,'',{show:x=>fx(x,2)+' × design',play:true,loop:true});
const chapter={id:'work',title:'How does a blade do work?',
 cover:[1,{}],
 goal:'After this chapter you can say how the turn of the liquid gives torque and head, and how the blade angle sets the head.',
 state:{cu:9.6,b2:-60,qr:1,rr:2.5,sw:0},
 steps:[
 {id:'torque',title:'The blade gives the liquid a turn',refs:['euler'],controls:[cuC],
  body:['The liquid enters this pump rotor with no swirl, that is, no turn around the axis. It leaves with swirl. The [[theta|arrows]] show the part of the speed C that goes around the axis. We call it Cu.',
   'Something must push the liquid sideways to give it this turn. The blade does this, and the shaft must drive the blade. The turning force on the shaft is the torque, in newton metres (N·m).',
   'Every second, a mass flow ρ Q of liquid (in kg/s) gets the turn r Cu. So the torque is [[theta|T = ρ Q (r₂ Cu₂ − r₁ Cu₁)]]. Here Cu₁ is zero, so only the outlet counts.',
   'Power is torque times the angular speed ω. Divide by the mass flow and you get the work for each kg: [[U|U₂ Cu₂ − U₁ Cu₁]], with U = ω r. This is the Euler equation. It holds with losses and without them. Without losses, this work is g H.'],
  scene(st){const d=d0;return{main:{cam:cam(d),prims:[...wall(d,'hub',.5),...blades(d,.85),...swirl(d,1,st.cu,'Cu₂'),...swirl(d,0,0,'Cu₁'),...axis(d)]},
   side:[plot({title:'Torque against Cu₂',note:'same pump, same flow',x:[0,14],y:[0,30],xt:[0,7,14],yt:[0,10,20,30],xl:'Cu₂ (m/s)',yl:'torque (N·m)',curves:[{p:[[0,0],[14,RHOQ*P.r2*14]],c:'theta'}],marks:[{p:[st.cu,RHOQ*P.r2*st.cu],c:'ink'}]})]}},
  now:st=>`Cu₂ = ${fx(st.cu)} m/s at r₂ = ${fx(P.r2*1000,0)} mm: torque ${fx(RHOQ*P.r2*st.cu,1)} N·m, power ${fx(RHOQ*U2*st.cu/1000,2)} kW.`},
 {id:'angle',title:'Lean the blade back: less head',refs:['euler'],controls:[b2C],
  body:['The outlet angle β₂ is the angle between the blade and the direction along the channel, at the trailing edge. This tool measures β from the direction along the channel. It is positive toward +θ.',
   'The rotor turns toward +θ. A blade that leans backward, away from the turn, has a negative β. Most pump blades lean backward. This pump has β₂ = −60°.',
   'The liquid leaves along the blade, as seen from the blade. That view gives the speed [[W|W]]. Its part along the channel is Cm. So its part around the axis is Cm tan β₂. Seen from outside, [[C|C = U + W]], so [[theta|Cu₂ = U₂ + Cm₂ tan β₂]].',
   'Put this into the Euler equation: [[U|g H = U₂ (U₂ + Cm₂ tan β₂)]]. More backward lean gives a smaller Cu₂ and less head. This is the ideal head. It has no loss and no slip. Slip means that the flow does not follow the blade fully. So Cu₂ is 12.7 m/s here, and 9.6 m/s in step 1, where the slip is counted.'],
  scene(st){const d=rotor(st.b2);return{main:{cam:cam(d),prims:[...wall(d,'hub',.5),...blades(d,.85),...swirl(d,1,cu2(st.b2),'Cu₂'),...axis(d)]},
   side:[stemp(st.b2,1),plot({title:'Ideal head against β₂',note:'Q fixed',x:[-75,30],y:[10,30],xt:[-75,-45,-15,15,30],yt:[10,20,30],xl:'β₂ (°)',yl:'ideal head (m)',curves:[{p:lin(22,-75,30).map(b=>[b,head(b)]),c:'blade'}],marks:[{p:[st.b2,head(st.b2)],c:'ink'}]})]}},
  now:st=>`β₂ = ${fx(st.b2,0)}°: Cu₂ = ${fx(cu2(st.b2))} m/s, ideal head ${fx(head(st.b2),1)} m.`},
 {id:'curve',title:'Change the flow, keep the rotor',refs:['head_curve'],controls:[qC],
  body:['A pump seldom runs at one flow only. Keep the rotor and change the flow Q. The speed Cm along the channel grows with Q. The blade angle does not change.',
   'The liquid still leaves along the blade. So the part Cm tan β₂ changes with Cm, and so does Cu₂. In the pictures the [[W|W]] arrow follows the blade. It gets longer as Q grows.',
   'The result is a straight line: [[U|g H = U₂² + U₂ Cm₂ tan β₂]], with Cm₂ in proportion to Q. It falls for backward blades. It is flat for radial blades, where β₂ = 0. It rises for forward blades.',
   'This is the ideal line. A real pump gives less head: the liquid does not follow the blade fully (slip, chapter 7), and there are losses.',
   `The course pump at the design flow: ${fx(head(B0),1)} m on the ideal line, ${fx(U2*P.Cu2/g,1)} m with the slip, and ${fx(P.in.H,0)} m after the losses that the course assumes.`],
  scene(st){const q=st.qr,sh=cached('w/sh',()=>sheet(d0,.5)),f=chart(sh,{neighbours:1}),te=f.P(f.S.c.at(-1)),w=[Math.tan(B0*RAD)*q*Cm2,q*Cm2];
   f.prims.push(arrow(te,[te[0]+5*w[0],te[1]+5*w[1]],'W'));f.box[3]+=10;
   const hl=(b,c,name,at)=>({p:lin(17,0,1.6).map(x=>[x,head(b,x)]),c,name,at});
   return{main:flatView([-4,-6.5,20,9.2],tri(U2,q*Cm2,cu2(B0,q),B0,{L:8})),
    side:[plot({title:'Ideal head against flow',note:'three blade shapes, same speed',x:[0,1.6],y:[14,28],xt:[0,.8,1.6],yt:[14,21,28],xl:'flow (× design)',yl:'ideal head (m)',curves:[hl(B0,'blade','backward',.8),hl(0,'ink','radial',.4),hl(30,'theta','forward',.6)],marks:[{p:[q,head(B0,q)],c:'blade'}]}),f]}},
  now:st=>`At ${fx(st.qr,2)} × design flow: Cm₂ = ${fx(st.qr*Cm2)} m/s, Cu₂ = ${fx(cu2(B0,st.qr))} m/s, ideal head ${fx(head(B0,st.qr),1)} m.${st.qr<.05?' No flow: the liquid only turns with the rotor.':''}`},
 {id:'pressure',title:'Where the pressure comes from',refs:['three_parts'],controls:[b2C,rng('rr','Outer radius r₂ compared with r₁',1.2,2.6,.05,'',{show:x=>fx(x,2)+' × r₁'})],
  body:['The work of the rotor goes into three parts. The bars show them for the pump of this course, without slip. Each bar comes from the speeds in the triangles at the blade tip of the inlet and at the outlet.',
   'Part 1: [[U|(U₂² − U₁²)/2]]. The liquid moves outward to a larger radius, where the blade moves faster. Part 2: [[W|(W₁² − W₂²)/2]]. Between the blades, the liquid slows down as seen from the blade.',
   'Part 3: [[C|(C₂² − C₁²)/2]]. This is speed seen from outside. It is not yet pressure. The casing, the fixed housing after the rotor, must slow it down to make pressure.',
   'The three parts add up to the Euler work. The share of parts 1 and 2 is the degree of reaction. A low value means that the casing must make much of the pressure.'],
  scene(st){const a=parts(st.b2,st.rr),h=r=>line([[0,r],[62,r]],'U',1.6,{dash:[5,3]});
   return{main:flatView([-15,-50,440,360],bars(a)),
    side:[meridional(d0,[h(r1*1000),h(r1*st.rr*1000),text([0,r1*1000],'r₁ = '+fx(r1*1000,0)+' mm','ink',{dy:15}),text([0,r1*st.rr*1000],'r₂ = '+fx(r1*st.rr*1000,0)+' mm','ink',{dy:-6})]),
     side('Triangles','inlet below, outlet above, speeds in m/s',[-3,-4.5,21,13],[...tri(U1,Cm1,0,0,{blade:false}),...tri(a.u2,Cm2,a.cu,0,{y:7.5,blade:false})])]}},
  now:st=>{const a=parts(st.b2,st.rr);return`Parts: ${a.p.map(x=>fx(x,1)).join(' + ')} = ${fx(a.p[0]+a.p[1]+a.p[2],1)} J/kg. Euler: U₂ Cu₂ = ${fx(a.E,1)} J/kg. Reaction ${fx(100*a.R,0)} %.${a.p[2]<0?' Part 3 is negative: C falls in the rotor, which is unusual for a pump.':''}`}},
 {id:'turbine',title:'The same equation, backward',refs:['euler'],controls:[rng('sw','Swirl left at the outlet, Cu₂',0,8,.5,' m/s')],
  body:['A turbine runs the other way. The liquid arrives with much swirl, Cu₁. It leaves with less. The rotor takes the difference and gives it to the shaft.',
   'The Euler equation has the opposite sign: work taken from each kg = [[U|U₁ Cu₁ − U₂ Cu₂]]. The guide vanes, fixed blades before the rotor, make the swirl at the inlet. Here the liquid flows inward, so the inlet is at the large radius.',
   'The head and the flow of this Francis turbine are fixed, so the work for each kg is fixed. Move the slider. Swirl that stays at the outlet takes work away, so the inlet needs more swirl.',
   'So a design usually lets the liquid leave with little swirl. The numbers come from the one-dimensional rules of this tool. They are a first estimate, not a proof of performance.'],
  scene(st){const{d,r}=turb(st.sw),m=r.layers[1],le=m.le,te=m.te,x=lin(9,0,8).map(s=>[s,turb(s).r.layers[1].le.Cu_ms]);
   return{main:{cam:cam(d),prims:[...wall(d,'hub',.5),...blades(d,.85),...swirl(d,0,le.Cu_ms,'Cu₁'),...swirl(d,1,te.Cu_ms,'Cu₂'),...axis(d)]},
    side:[side('Triangles at mid span','inlet below, outlet above, speeds in m/s',[-3,-4.5,22,16],[...tri(le.U_ms,le.Cm_ms,le.Cu_ms,0,{blade:false}),...tri(te.U_ms,te.Cm_ms,te.Cu_ms,0,{y:8.5,blade:false})]),
     plot({title:'Inlet swirl that the work needs',note:'head and flow fixed',x:[0,8],y:[10,20],xt:[0,4,8],yt:[10,15,20],xl:'Cu₂ at the outlet (m/s)',yl:'Cu₁ (m/s)',curves:[{p:x,c:'theta'}],marks:[{p:[st.sw,le.Cu_ms],c:'ink'}]})]}},
  now:st=>{const{r}=turb(st.sw),m=r.layers[1];return`Cu₂ = ${fx(st.sw)} m/s needs Cu₁ = ${fx(m.le.Cu_ms)} m/s. The shaft gets ${fx(-r.euler_work_to_fluid_Jkg,1)} J/kg, ${fx(-r.rotor_power_to_fluid_W/1000,1)} kW.`}},
 {id:'check',title:'Check yourself',refs:[],controls:[],
  body:['Answer before you look back. The answer shows immediately, with the reason.'],
  quiz:[{q:'A pump rotor gives Cu₂ = 10 m/s at U₂ = 15 m/s. The inlet has no swirl. What is the work for each kg?',a:[['5 J/kg',false,'This is a difference of two speeds. The work is a product, U₂ Cu₂.'],['150 J/kg',true,'Yes. U₂ Cu₂ = 15 × 10 = 150 J/kg when Cu₁ = 0.'],['25 J/kg',false,'This adds the speeds. The work is a product, not a sum.']]},
   {q:'The flow and the speed stay the same. You turn the blade from β₂ = −60° to β₂ = −30°. What happens to the ideal head?',a:[['It falls',false,'Less backward lean makes tan β₂ less negative. So Cu₂ grows.'],['It rises',true,'Yes. A larger Cu₂ gives more work for each kg.'],['It stays the same',false,'The head follows U₂ (U₂ + Cm₂ tan β₂), and β₂ is in it.']]},
   {q:'Which part of the work is speed that the casing after the rotor must change into pressure?',a:[['(U₂² − U₁²)/2',false,'This part comes from the way outward. It makes pressure in the rotor.'],['(W₁² − W₂²)/2',false,'This part comes from the slowdown between the blades. It makes pressure in the rotor.'],['(C₂² − C₁²)/2',true,'Yes. It is the speed seen from outside. The reaction is the share of the other two parts.']]}],
  scene(st){const d=d0;return{main:{cam:cam(d),prims:[...wall(d,'hub',.5),...blades(d,.85),...swirl(d,1,cu2(B0),'Cu₂'),...axis(d)]},side:[stemp(B0,1)]}},now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
