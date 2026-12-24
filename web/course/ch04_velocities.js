/* Chapter 4: two observers, two speeds. */
(function(root){'use strict';
const C=root.TBCourse,{D,H,TAU,RAD,lerp,lin,clamp,fx,cached,sheet,section,poly,line,arrow,dot,text,meridional,layerLine,triangle,flatView,plot}=C.lib;

const KAPPA=.007; // seconds: a speed of 1 mm/s is drawn 0.007 mm long
const pump=o=>cached('p4/'+JSON.stringify(o||{}),()=>D.pump(o)),design=o=>cached('d4/'+JSON.stringify(o||{}),()=>pump(o).design());
const sgn=x=>(x<0?'−':'+')+fx(Math.abs(x),0);
const bar=(c,a,len,w)=>{const e=[Math.sin(a*RAD),Math.cos(a*RAD)],n=[e[1],-e[0]],P=(s,t)=>[c[0]+e[0]*len*s/2+n[0]*w*t/2,c[1]+e[1]*len*s/2+n[1]*w*t/2];return poly([P(-1,-1),P(1,-1),P(1,1),P(-1,1)],'blade',.6)};
const arc=(p,a,b,r,c,w=2.4,o={})=>line(lin(17,a,b).map(t=>[p[0]+r*Math.sin(t),p[1]+r*Math.cos(t)]),c,w,o);
const note=(b,rows,right)=>rows.map(([c,t],i)=>text([b[right?2:0],b[3]],t,c,{dx:right?-8:8,dy:18*i+14,align:right?'right':'left'}));
const ax=b=>{const L=(b[2]-b[0])*.1,p=[b[0]+L*.3,b[1]+L*.3];return[arrow(p,[p[0]+L,p[1]],'theta'),text([p[0]+L,p[1]],'around the axis, +θ','theta',{dx:7}),arrow(p,[p[0],p[1]+L],'m'),text([p[0],p[1]+L],'along the channel','m',{dy:-10})]};
const side=(title,note_,box,prims)=>({title,note:note_,box,prims});
const merAt=(d,i,p)=>meridional(d,[line([layerLine(d,0)[i],layerLine(d,1)[i]],'sheet',3),dot(layerLine(d,.5)[i],'ink',6),text(layerLine(d,.5)[i],p,'ink',{dx:10,dy:-10})]);

/* ---- 1. one drop in the blade row of the course pump, mid span. Chart units: x = R theta, y = R m' (mm). ---- */
const K=()=>cached('kin4',()=>{
 const p=pump(),d=design(),sh=sheet(d,.5),q=sh.row,R=sh.R,S=q.m.at(-1),ar=H.areaAlongM(d,25),Q=p.in.Q;
 const cm=f=>{const a=ar.fraction;let i=0;while(i<a.length-2&&a[i+1]<f)i++;const w=(f-a[i])/(a[i+1]-a[i]);return Q/(lerp(ar.area_m2[i],ar.area_m2[i+1],w)*lerp(p.open[0],p.open[1],f))};
 const t=[0];for(let i=1;i<q.m.length;i++)t.push(t[i-1]+(q.m[i]-q.m[i-1])/1000/cm((q.m[i]+q.m[i-1])/(2*S)));
 const pitch=R*TAU/sh.Z;
 return{q,R,t,T:t.at(-1),w:p.omega,pitch,S:section(sh),x:q.theta.map(v=>(v-sh.c0)*R+pitch/2),y:q.mp.map(v=>v*R),ya:sh.st[0].mp*R,yb:sh.st.at(-1).mp*R};
});
function spot(k,tau){let i=0;while(i<k.t.length-2&&k.t[i+1]<tau)i++;const w=clamp((tau-k.t[i])/(k.t[i+1]-k.t[i]),0,1);return[lerp(k.x[i],k.x[i+1],w),lerp(k.y[i],k.y[i+1],w),i]}
// Chart velocity (mm/s) of the drop for the chosen observer, and the same speed in m/s at the true radius.
function speed(k,g,tau){const e=k.T/200,a=spot(k,Math.max(0,tau-e)),b=spot(k,Math.min(k.T,tau+e)),dt=(Math.min(k.T,tau+e)-Math.max(0,tau-e)),v=[(b[0]-a[0])/dt+(g?k.w*k.R:0),(b[1]-a[1])/dt];return{v,ms:Math.hypot(...v)*k.q.mer[spot(k,tau)[2]][1]/k.R/1000}}
function view(who,tau,main){
 const k=K(),g=who==='ground',P=spot(k,tau),sh=g?k.w*k.R*tau:0,pitch=k.pitch,G=i=>[k.x[i]+(g?k.w*k.R*k.t[i]:0),k.y[i]];
 const path=k.x.map((_,i)=>G(i)),xs=path.map(p=>p[0]),box=g?[Math.min(...xs)-1.3*pitch,k.ya-8,Math.max(...xs)+1.9*pitch,k.yb+14]:[Math.min(...xs)-1.7*pitch,k.ya-8,Math.max(...xs)+1.7*pitch,k.yb+14];
 const here=[P[0]+sh,P[1]],out=[],j0=Math.ceil((box[0]-70-sh)/pitch),j1=Math.floor((box[2]+70-sh)/pitch),s=speed(k,g,tau),c=g?'C':'W';
 for(let j=j0;j<=j1;j++){const o=sh+j*pitch;if(!g&&Math.abs(j)>1)continue;out.push(poly([...k.S.a.map(q=>[q[0]*k.R+o,q[1]*k.R]),...k.S.b.map(q=>[q[0]*k.R+o,q[1]*k.R]).reverse()],'blade',j===0?.95:.45))}
 const ahead=path.filter((_,i)=>k.t[i]<tau);
 out.push(line(path,c,2,{dash:[5,4],a:.5}),line(ahead.concat([here]),c,3.6),...(main?ax(box):[]),dot(here,'ink',7),arrow(here,[here[0]+KAPPA*s.v[0],here[1]+KAPPA*s.v[1]],c,{w:3}),text([here[0]+KAPPA*s.v[0],here[1]+KAPPA*s.v[1]],c,c,{bold:true,dx:8,dy:-4}));
 const lb=[k.S.c[0][0]*k.R+sh,k.S.c[0][1]*k.R-9];
 if(g){const ul=KAPPA*k.w*k.R;out.push(arrow([lb[0]-ul,lb[1]],lb,'U'),text([lb[0]-ul,lb[1]],'U','U',{bold:true,dx:-4,dy:-8,align:'right'}))}
 if(main&&!g)out.push(text([k.S.c[0][0]*k.R,k.S.c[0][1]*k.R-9],'the rider is on the dark blade','muted',{dy:16,dx:-6}));
 return{box,prims:out,s,tau};
}
const who={key:'who',type:'choice',label:'Who looks',options:[['ground','A person who stands beside the machine'],['blade','A person who rides on the blade']]};

/* ---- 2 to 5: velocity triangles ---- */
const cmpSum=st=>{const b=st.Wa*RAD,t={U:st.U,Cm:st.Wl*Math.cos(b),Cu:st.U+st.Wl*Math.sin(b)};return Object.assign(D.tri(t.U,t.Cm,t.Cu,st.Wa),{Wl:st.Wl})};
const TB=[-9,-2.4,18,9.5];
// The inlet opening of the course pump stays. Flow and speed change the triangle, and the blade follows at 2 degrees from W.
const inletOf=st=>{const p=pump(),r=p.le[1].U/p.omega,Cm=p.Cm1*st.Q/p.in.Q,t=D.tri(TAU*st.n/60*r,Cm,0);t.metal=t.beta+p.in.inc;return t};
const outletOf=st=>{const p=pump(),Cm=st.Q/(TAU*p.r2*p.b2*p.open[1]),sl=D.slip(st.b2,p.in.Z),U=p.U2;return Object.assign(D.tri(U,Cm,U*(1-sl)+Cm*Math.tan(st.b2*RAD),st.b2),{sl})};
const angOf=st=>{const b=st.beta*RAD,Cm=5,U=8,Wu=Cm*Math.tan(b);return D.tri(U,Cm,U+Wu,st.beta)};
const pr=(r,m)=>`${r}${fx(m,1)} m/s`;

const chapter={id:'velocities',title:'Two observers, two speeds',
 cover:[1,{U:8,Wl:6,Wa:-40}],
 goal:'After this chapter you can say who sees which speed, draw the velocity triangle at the inlet and the outlet, and read an angle from a book.',
 state:{who:'ground',time:.4,U:8,Wl:6,Wa:-40,Q:.02,n:1450,b2:-60,beta:-40,conv:'tool'},
 steps:[
 {id:'observers',title:'One drop, two observers',refs:['two_frames'],controls:[{key:'time',type:'range',label:'Time',min:0,max:1,step:.01,play:true,loop:true,show:x=>fx(x*K().T*1000,0)+' ms'},who],
  body:['Follow one drop of water through the pump. An observer is a person who looks at the drop. Press Play. Two observers look at the same drop at the same time.',
   '[[C|The first observer stands beside the machine.]] This observer sees the blades move to the right with the [[U|blade speed U]]. [[W|The second observer rides on one blade.]] For this observer the blades stand still.',
   'They see two different paths and two different speeds. The first observer sees the speed [[C|C]]. The rider sees the speed [[W|W]]. The small picture shows the other observer.',
   'Both are right. A speed has no meaning until you say who looks. The numbers here are a first estimate: the speed along the channel follows the flow area of the course pump, and the drop follows the blade to the end. Step 4 shows that the real liquid does not.'],
  scene(st){const a=view(st.who,st.time*K().T,true),b=view(st.who==='ground'?'blade':'ground',st.time*K().T);return{main:flatView(a.box,a.prims),side:[side(st.who==='ground'?'The rider sees':'The person beside the machine sees',st.who==='ground'?'the blades stand still':'the blades move to the right',b.box,b.prims)]}},
  now:st=>{const k=K(),t=st.time*k.T;return`After ${fx(t*1000,0)} ms the first observer sees the drop at ${fx(speed(k,true,t).ms)} m/s. The rider sees it at ${fx(speed(k,false,t).ms)} m/s.`}},
 {id:'sum',title:'C = U + W',refs:['two_frames'],controls:[{key:'U',type:'range',label:'Blade speed U',min:.5,max:10,step:.5,show:x=>fx(x)+' m/s'},{key:'Wl',type:'range',label:'Speed W along the blade',min:1,max:8,step:.5,show:x=>fx(x)+' m/s'},{key:'Wa',type:'range',label:'Angle β of the blade',min:-75,max:60,step:1,show:x=>fx(x,0)+'°'}],
  body:['You know this from a train. The train moves with the speed U. You walk inside the train with the speed W. A person on the platform sees you move with the speed C = U + W.',
   'The same is true here. The [[U|blade speed U]] is the train. The drop walks along the blade with the [[W|speed W]]. The person beside the machine sees the [[C|speed C]].',
   'Each speed has a direction, so it is an arrow. The lengths do not add. Draw U. Draw W from the tip of U. The arrow from the start of U to the tip of W is C. This picture is a velocity triangle.',
   'The angle β of W is counted from the direction [[m|along the channel]], positive toward [[theta|+θ]], the way the rotor turns. A pump blade leans backward, so its β is negative.'],
  scene(st){const t=cmpSum(st),b=TB,out=[...triangle(t,{}),...ax(b),...note(b,[['U',`U = ${pr('',t.U)}`],['W',`W = ${pr('',t.Wl)}`],['C',`C = ${pr('',t.C)}`]])],e=[Math.sin(st.Wa*RAD),Math.cos(st.Wa*RAD)];
   return{main:flatView(b,out),side:[side('Train and walker','the blade moves with U; the drop moves along it with W',b,[bar([0,0],st.Wa,11,.5),arrow([0,0],[t.U,0],'U'),arrow([0,0],[t.Wl*e[0],t.Wl*e[1]],'W'),arrow([0,0],[t.Cu,t.Cm],'C'),line([[t.U,0],[t.Cu,t.Cm],[t.Wl*e[0],t.Wl*e[1]]],'guide',1,{dash:[4,3]}),text([0,0],'blade',  'blade',{dx:-34,dy:16})])]}},
  now:st=>{const t=cmpSum(st);return`U = ${pr('',t.U)} and W = ${pr('',t.Wl)} at β = ${sgn(st.Wa)}° give C = ${pr('',t.C)}, not ${pr('',t.U+t.Wl)}.`}},
 {id:'inlet',title:'The triangle at the inlet',refs:['inlet_triangle'],controls:[{key:'Q',type:'range',label:'Flow Q',min:.005,max:.04,step:.0025,show:x=>fx(x*1000,1)+' L/s'},{key:'n',type:'range',label:'Speed n',min:900,max:2900,step:50,show:x=>fx(x,0)+' rpm'}],
  body:['Look at the leading edge, where the liquid meets the blade. The liquid comes straight in. It has no swirl, which means no turn around the axis. So [[C|C]] has only one part: Cm, the speed [[m|along the channel]].',
   'The blade moves with [[U|U]] at this radius. The rider sees [[W|W]] = C − U. The arrow W is slanted. The small picture shows where in the machine this place is.',
   'A blade must point along W. If it does not, the liquid hits the side of the blade. The blade here stands 2° away from W. Chapter 7 shows this angle, the incidence.',
   'The inlet opening of the course pump stays the same here. More flow gives a larger Cm, so W stands up. More speed gives a larger U, so W leans over. In both cases W turns, and the blade must follow. The numbers are a first estimate.'],
  scene(st){const t=inletOf(st),d=design(),b=[-1.5,-4,12.5,11],L=1.15*t.W,e=[-t.U,t.Cm],m=[t.U+e[0]/2,e[1]/2],a=t.metal;
   const out=[bar(m,a,L*1.12,.35),...triangle(t,{}),line([[t.U,0],[t.U,t.Cm*.55]],'m',1.2,{dash:[4,3]}),arc([t.U,0],0,t.beta*RAD,1.6,'ink',2),text([t.U,1.6],'β','ink',{bold:true,dx:10}),text([m[0]+Math.sin(a*RAD)*L*.56,m[1]+Math.cos(a*RAD)*L*.56],'blade','blade',{dx:-10,dy:-10,align:'right'}),...ax(b),...note(b,[['U',`U = ${pr('',t.U)}`],['m',`Cm = ${pr('',t.Cm)}`],['W',`W = ${pr('',t.W)}`]],true)];
   return{main:flatView(b,out),side:[Object.assign(merAt(d,0,'this radius'),{title:'Where in the machine',note:'meridional view: the leading edge, hub to shroud'})]}},
  now:st=>{const t=inletOf(st);return`U = ${pr('',t.U)} and Cm = ${pr('',t.Cm)} give W = ${pr('',t.W)} at β = ${sgn(t.beta)}°. The blade must point to ${sgn(t.metal)}°.`}},
 {id:'outlet',title:'The triangle at the outlet',refs:['inlet_triangle'],controls:[{key:'b2',type:'range',label:'Blade angle β₂ at the outlet',min:-75,max:30,step:1,show:x=>fx(x,0)+'°'},{key:'Q',type:'range',label:'Flow Q',min:.005,max:.04,step:.0025,show:x=>fx(x*1000,1)+' L/s'}],
  body:['Now look at the trailing edge, where the liquid leaves the blade. Here the rim speed [[U|U]] is large: 15.3 m/s for this pump. The liquid leaves roughly along the blade, so [[W|W]] leans backward as the blade does.',
   'Add U and W. The result [[C|C]] has a large part [[theta|around the axis]]. This part is Cu. It is the swirl that the blade gave to the liquid. C is far from W.',
   'At the design flow the observer beside the machine sees a fast, swirling stream. The rider sees a slower stream. This swirl is where the head of the pump comes from. Chapter 6 shows how.',
   'The liquid does not follow the blade to its end. So W leans more than the blade, by about 15° in this pump. This is slip, see chapter 7. A blade that leans more backward gives less Cu.'],
  scene(st){const t=outletOf(st),d=design(),b=[-2.5,-3.8,17.5,5.6],y=-1.4,c=[t.Cu,t.Cm],len=Math.max(2.5,1.1*t.W),m=[t.U+Math.sin(st.b2*RAD)*len/2,Math.cos(st.b2*RAD)*len/2];
   const out=[bar(m,st.b2,len,.3),...triangle(t,{}),arrow([0,y],[t.Cu,y],'theta'),text([t.Cu/2,y],'Cu','theta',{bold:true,align:'center',dy:16}),line([c,[t.Cu,y]],'theta',1,{dash:[3,3]}),line([[t.Cu,0],c],'m',3),text([t.Cu,t.Cm/2],'Cm','m',{bold:true,dx:8}),...ax(b),...note(b,[['U',`U = ${pr('',t.U)}`],['W',`W = ${pr('',t.W)}`],['C',`C = ${pr('',t.C)}`],['theta',`Cu = ${pr('',t.Cu)}`]])];
   return{main:flatView(b,out),side:[Object.assign(merAt(d,48,'this radius'),{title:'Where in the machine',note:'meridional view: the trailing edge, hub to shroud'})]}},
  now:st=>{const t=outletOf(st);return`The blade leaves at ${sgn(st.b2)}°. The liquid leaves at ${sgn(t.beta)}°. Cu = ${pr('',t.Cu)}, and C = ${pr('',t.C)} is ${fx(t.C/t.W,1)} times W.${st.b2>0?' The slip rule of the course is for backward blades, so read this picture as a warning, not as a design.':Math.abs(t.beta-st.b2)>25?' Cm is small against the slip here, so W turns far from the blade.':''}`}},
 {id:'angles',title:'Two ways to count an angle',refs:['angle_convention'],controls:[{key:'beta',type:'range',label:'Angle β of W',min:-75,max:30,step:1,show:x=>fx(x,0)+'°'},{key:'conv',type:'choice',label:'Count from',options:[['tool','The direction along the channel (this tool)'],['book','The direction around the axis (many books)']]}],
  body:['You know two angles now. α is the angle of [[C|C]]. β is the angle of [[W|W]]. Each needs a line to start from.',
   'This tool starts from the direction [[m|along the channel]]. Many books start from the direction [[theta|around the axis]]. The numbers are not the same: β of the book = 90° + β of this tool.',
   'The blade does not change. Only the number changes. The two start lines make a right angle, 90°. So −40° here is 50° in such a book, 0° is 90°, and a forward blade of +30° is 120°.',
   'Our sign tells the side: a negative β leans backward. Before you use an angle from a book, ask where it starts.'],
  scene(st){const t=angOf(st),b=[-12.5,-2.4,11.5,9.5],U=[t.U,0],tool=st.conv==='tool',al=t.alpha*RAD,bt=t.beta*RAD,r=2.2,bk=a=>90+a,ba=a=>90-a,lab=(p,a,r_,t_,c)=>text([p[0]+r_*Math.sin(a),p[1]+r_*Math.cos(a)],t_,c,{bold:true,align:'center'});
   const A=[0,0],out=[bar([t.U+(t.Cu-t.U)/2,t.Cm/2],t.beta,1.3*t.W,.35),...triangle(t,{}),line([U,[t.U,6.5]],'m',1.2,{dash:[4,3]}),line([U,[t.U-6,0]],'theta',1.2,{dash:[4,3]}),line([A,[0,6.5]],'m',1.2,{dash:[4,3]}),line([A,[6,0]],'theta',1.2,{dash:[4,3]}),
    arc(U,0,bt,r,'m',tool?3.4:1.4,{a:tool?1:.4}),arc(U,bt,-Math.PI/2,r,'theta',tool?1.4:3.4,{a:tool?.4:1}),arc(A,0,al,r,'m',tool?3.4:1.4,{a:tool?1:.4}),arc(A,al,Math.PI/2,r,'theta',tool?1.4:3.4,{a:tool?.4:1}),
    ...(tool?[lab(U,bt/2,r*.6,'β','m'),lab(A,al/2,r*.6,'α','m')]:[lab(U,(bt-Math.PI/2)/2,r*.6,'β','theta'),lab(A,(al+Math.PI/2)/2,r*.6,'α','theta')]),...note(b,[['ink',tool?'Counted from the channel direction:':'Counted from the direction around the axis:'],['W',`β = ${tool?sgn(t.beta):fx(bk(t.beta),0)}°`],['C',`α = ${tool?sgn(t.alpha):fx(ba(t.alpha),0)}°`]])];
   const x=lin(151,-75,75).map(v=>[v,bk(v)]);
   return{main:flatView(b,out),side:[plot({x:[-80,80],y:[0,180],xt:[-80,-40,0,40,80],yt:[0,45,90,135,180],xl:'β of this tool (°)',yl:'β of the book (°)',title:'Book against tool',note:'the blade stays; the number changes',curves:[{p:x,c:'blade'}],marks:[{p:[t.beta,bk(t.beta)],c:'ink',name:fx(bk(t.beta),0)+'°'}]})]}},
  now:st=>`The blade leans ${st.beta<0?'backward':st.beta>0?'forward':'not at all'}. This tool gives β = ${sgn(st.beta)}°, a book gives ${fx(90+st.beta,0)}°.`},
 {id:'check',title:'Check yourself',refs:[],controls:[],
  body:['Answer before you look back. The answer shows immediately, with the reason.'],
  quiz:[{q:'A drop moves straight up for the observer beside the machine. The blades move to the right. What does the rider see?',a:[['The same straight line',false,'The rider moves with the blade. For the rider, the blade stands still and the drop moves to the left.'],['A line that goes up and to the left',true,'Yes. W = C − U. The U part points to the left for the rider.'],['The drop does not move',false,'The drop moves along the blade. Only the blade does not move for the rider.']]},
   {q:'At the inlet, Cm = 4 m/s and U = 3 m/s. C has no part around the axis. What is the length of W?',a:[['7 m/s',false,'Speeds are arrows. The lengths do not add when the arrows have different directions.'],['5 m/s',true,'Yes. W = C − U, so W² = 4² + 3² = 25.'],['1 m/s',false,'The two parts are at a right angle. Then you use the sum of squares, not the difference.']]},
   {q:'A book gives a blade angle of 50° from the direction around the axis. What is the size of β in this tool?',a:[['50°',false,'This is the book number. It starts from another line.'],['40°, with the sign for the side',true,'Yes. 90° − 50° = 40°. A blade that leans backward has β = −40°.'],['90°',false,'90° is the whole right angle between the two start lines.']]}],
  scene(st){const a=Object.assign({},st,{Wa:-40,Wl:6,U:8}),t=cmpSum(a),b=TB;return{main:flatView(b,[...triangle(t,{}),...ax(b)]),side:[]}},now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
