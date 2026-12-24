/* Chapter 2: what sets the size of the rotor. */
(function(root){'use strict';
const C=root.TBCourse,{V,TAU,lin,fx,cached,D,MACHINES,at,line,arrow,text,quads,blades,wall,ring,axis,meridional,plot,triangle}=C.lib;
const BASE={H:12,psi:.5,n:1450,eye:1,phi2:.1},YAW=MACHINES.radial.yaw,K=3.5;
const P=st=>cached('how/'+[st.H,st.psi,st.n,st.eye,st.phi2].join('/'),()=>{const p=D.pump({H:st.H,psi:st.psi,n:st.n,eye:st.eye,phi2:st.phi2});return{p,d:p.design()}});
const cam=(z,r,pitch=MACHINES.radial.pitch)=>({yaw:YAW,pitch,center:[0,0,z],radius:r});
const rotor=(d,a=.9)=>[...wall(d,'hub',a-.05),...blades(d,a),axis(d)[0]];
const tang=[-Math.sin(YAW),Math.cos(YAW),0];
const rim=d=>[(d.hub.at(-1)[0]+d.shroud.at(-1)[0])/2,d.hub.at(-1)[1]];
const rimArrow=(d,p)=>{const z=rim(d),a=at(z,YAW),b=V.add(a,V.mul(tang,K*p.U2));return[ring(z,'U',1.4,{dash:[6,4]}),arrow(a,b,'U',{w:4}),text(b,'U₂ = '+fx(p.U2,1)+' m/s','U',{bold:true,dx:8,dy:-8})]};
const slider=(key,label,min,max,step,show)=>({key,type:'range',label,min,max,step,show});
const mixed=p=>p.nq>D.RANGE.radial[1]?` Here n_q = ${fx(p.nq,0)}: chapter 1 gives a mixed-flow pump for this job, so a radial wheel is a poor shape.`:'';
const g=9.80665,kmh=u=>fx(3.6*u,0);
// Eye of the inlet without blade thickness: the speeds at the tip radius r (m).
const eyeAt=(p,r)=>{const U=p.omega*r,Cm=p.in.Q/(Math.PI*r*r*(1-D.NU**2));return{U,Cm,W:Math.hypot(U,Cm)}};

const chapter={id:'how_big',title:'How big does it get?',
 cover:[0,{}],
 goal:'After this chapter you can say what sets the outer radius, the inlet radius and the outlet width of a radial pump.',
 state:Object.assign({},BASE),
 steps:[
 {id:'rim',title:'The rim speed gives the head',refs:['head_coefficient'],start:BASE,
  controls:[slider('H','Head H',5,24,1,x=>fx(x,0)+' m'),slider('psi','Head coefficient ψ',.35,.55,.01,x=>fx(x,2))],
  body:['This is a pump rotor. The flow in this chapter is Q = 0.02 m³/s, 20 litres each second. The edge of the wheel, the rim, moves in a circle. The [[U|blade speed U₂]] is the speed of the rim at the outlet. The arrow is drawn to scale: a longer arrow is a faster rim.',
   'The head H is the height to which the pump lifts the liquid. The rim must move fast enough to give this head. The head coefficient ψ says how much head each rim speed gives: ψ = g H / U₂². Here g = 9.81 m/s², and ψ has no unit. A chart for pumps gives about 0.55 to 0.35 for radial wheels. Rocket pumps reach more than 0.70, but this needs 20 to 60 blades. This wheel has 6.',
   'Turn the formula round: [[U|U₂ = √(g H / ψ)]]. Four times the head needs only twice the rim speed. A small ψ means that the rim must move faster for the same head.',
   'This is a first estimate. It starts the design. It does not prove that the pump will reach the head.'],
  scene(st){const{p,d}=P(st),H=[],mk=(psi,c,w,name)=>({p:lin(21,4,24).map(h=>[h,Math.sqrt(g*h/psi)]),c,w,name,at:.75,dy:-8});H.push(mk(.35,'muted',1.6,'ψ 0.35'),Object.assign(mk(.55,'muted',1.6,'ψ 0.55'),{dy:16}),mk(st.psi,'U',3));
   return{main:{cam:cam(48,185),prims:[...rotor(d),...rimArrow(d,p)]},side:[plot({title:'Rim speed against head',note:'the strong line is the ψ that you chose',x:[4,24],y:[0,35],xt:[5,10,15,20,24],yt:[0,10,20,30],xl:'head H (m)',yl:'U₂ (m/s)',curves:H,marks:[{p:[st.H,p.U2],c:'U'}]})]}},
  now:st=>{const{p}=P(st);return`H = ${fx(st.H,0)} m and ψ = ${fx(st.psi,2)} give U₂ = ${fx(p.U2,1)} m/s (${kmh(p.U2)} km/h). At ${fx(st.n,0)} rpm the outlet radius is ${fx(p.r2*1000,0)} mm.`}},
 {id:'speed',title:'Turn faster, build smaller',refs:['blade_speed_limit'],start:BASE,
  controls:[slider('n','Speed n',900,3600,50,x=>fx(x,0)+' rpm')],
  body:['The rim speed is the turn rate times the radius: [[U|U₂ = ω r₂]]. The turn rate ω is in radians each second: ω = 2π n / 60, with n in turns each minute (rpm).',
   'H and ψ do not change here, so U₂ does not change. The arrow keeps its length. Now turn the rotor faster. The same rim speed needs a smaller radius: r₂ = U₂ / ω. The dashed ring is the size at 1450 rpm.',
   'A small wheel is cheaper. So why not turn it very fast? Two limits stop us. The first is cavitation: the liquid boils where the pressure is too low. The outlet rim keeps its speed, but the blades at the inlet move faster: 6.2 m/s at 1450 rpm, 11.3 m/s at 3600 rpm. Cavitation gets worse with the square of this speed. The second is strength: the small wheel has wide blades, and they carry the same head.',
   'The eye, the round inlet opening of the wheel, also becomes smaller when the speed rises. This plot and the picture are only a first estimate. They do not check cavitation or strength.'],
  scene(st){const{p,d}=P(st),z=rim(d),R0=P(BASE).p.r2*1000,ns=lin(31,900,3600),q=ns.map(n=>D.pump({H:st.H,psi:st.psi,n}));
   return{main:{cam:cam(48,190),prims:[...rotor(d),ring([z[0],R0],'muted',1.6,{dash:[3,4]}),text(at([z[0],R0],YAW+Math.PI),'size at 1450 rpm','muted',{dy:R0>p.r2*1000?-8:14,align:'center',halo:true}),...rimArrow(d,p)]},
    side:[plot({title:'Radii against speed',note:'same H and ψ',x:[900,3600],y:[0,180],xt:[900,1800,2700,3600],yt:[0,60,120],xl:'speed n (rpm)',yl:'radius (mm)',
     curves:[{p:ns.map((n,i)=>[n,q[i].r2*1000]),c:'ink',name:'outlet r₂',at:.2,dy:-10},{p:ns.map((n,i)=>[n,q[i].r1s*1000]),c:'m',name:'inlet r₁',at:.2,dy:-10}],marks:[{p:[st.n,p.r2*1000],c:'ink'}]})]}},
  now:st=>{const{p}=P(st);return`At ${fx(st.n,0)} rpm: ω = ${fx(p.omega,0)} rad/s and r₂ = ${fx(p.r2*1000,0)} mm, so the wheel has a diameter of ${fx(p.r2*2000,0)} mm.${mixed(p)}`}},
 {id:'eye',title:'How wide is the inlet?',refs:['eye_size'],start:BASE,
  controls:[slider('eye','Inlet radius, in % of the one with the smallest W',.6,1.6,.02,x=>Math.round(x*100)+' %')],
  body:['The liquid enters the rotor through the eye, the round opening of the inlet. The speed along the axis is [[m|Cm = Q / A]], where A is the free ring area. The ring lies between the inner wall, the hub, and the outer wall, the shroud. The liquid arrives with no swirl, so this is all of its speed C, the speed that a person beside the machine sees.',
   'A small eye is a small area, so Cm is high. A large eye gives a low Cm, but its edge is far from the axis. There the [[U|blade speed U = ω r]] is high.',
   'The blade tip meets the liquid with [[W|W, the speed seen from the blade]]. The two speeds stand at a right angle, so W² = U² + Cm². A small eye makes Cm the large part. A large eye makes U the large part. In between, W is smallest. This course takes this radius as the start. A chart of real pumps gives a larger eye, about 120 % for this pump. A larger eye also resists cavitation better.',
   'The smallest W is at the tip radius r = (2 Q² / (π² k² ω²))^(1/6). Here k = 1 − (hub radius / tip radius)². Here the hub radius is 35 % of the tip radius. The plot ignores the blade thickness.'],
  scene(st){const{p,d}=P(st),z0=-7,t=eyeAt(p,p.r1s),b=eyeAt(p,D.bestEye(p.in.Q,p.in.n)),r=p.r1s*1000,rh=p.r1h*1000,o=at([z0,r],YAW),Kk=5,
   cr=lin(41,16,80).map(x=>[x,eyeAt(p,x/1000)]);
   return{main:{cam:cam(8,140,-.8),prims:[...rotor(d,.3),...quads([rh,r].map(x=>lin(49,0,TAU).map(s=>at([0,x],s))),'m',.35),ring([0,r],'ink',2.6),
     arrow(o,V.add(o,[0,0,Kk*t.Cm]),'C'),arrow(o,V.add(o,V.mul(tang,Kk*t.U)),'U'),arrow(V.add(o,V.mul(tang,Kk*t.U)),V.add(o,[0,0,Kk*t.Cm]),'W',{w:3.4}),
     text(V.add(o,V.mul(tang,Kk*t.U/2)),'U','U',{bold:true,dy:14}),text(V.add(o,[0,0,Kk*t.Cm/2]),'C','C',{bold:true,dx:-10}),text(V.add(o,[...V.mul(tang,Kk*t.U/2).slice(0,2),Kk*t.Cm/2]),'W','W',{bold:true,dx:8,dy:-6})]},
    side:[plot({title:'Speeds at the blade tip against eye radius',note:'the mark shows the smallest W',x:[16,80],y:[0,22],xt:[20,30,40,50,60,70,80],yt:[0,5,10,15,20],xl:'eye radius (mm)',yl:'speed (m/s)',
     curves:[{p:cr.map(([x,v])=>[x,v.U]),c:'U',name:'U',at:.95},{p:cr.map(([x,v])=>[x,v.Cm]),c:'m',name:'Cm',at:.55,dy:14},{p:cr.map(([x,v])=>[x,v.W]),c:'W',w:3,name:'W',at:.8,dy:-12}],
     marks:[{p:[r,t.W],c:'W',drop:false},{p:[D.bestEye(p.in.Q,p.in.n)*1000,b.W],c:'ok',name:'smallest W'}]}),
     {title:'Velocity triangle at the tip',note:'metres each second, along the channel up',box:[-3,-2.5,17,16],prims:triangle({U:t.U,Cm:t.Cm,Cu:0})}]}},
  now:st=>{const{p}=P(st),t=eyeAt(p,p.r1s),best=D.bestEye(p.in.Q,p.in.n);return`Eye radius ${fx(p.r1s*1000,0)} mm (${Math.round(st.eye*100)} % of ${fx(best*1000,0)} mm, the radius with the smallest W). At the tip U = ${fx(t.U,1)}, Cm = ${fx(t.Cm,1)} and W = ${fx(t.W,1)} m/s. The smallest W is ${fx(eyeAt(p,best).W,1)} m/s.`}},
 {id:'width',title:'How wide is the outlet?',refs:['flow_coefficient'],start:BASE,
  controls:[slider('phi2','Flow coefficient φ₂',.05,.2,.005,x=>fx(x,3))],
  body:['The liquid leaves the rotor through a ring: a short cylinder with the radius r₂ and the width b₂. The coloured band is this ring. The arrows show the speed [[m|Cm₂]] through it, straight outward.',
   'The flow through the ring is the area times the speed: [[m|Q = 2π r₂ b₂ Cm₂]]. For the same Q, a wide ring needs only a slow Cm₂. A narrow ring needs a fast Cm₂.',
   'To compare machines of all sizes, designers use the flow coefficient φ₂ = Cm₂ / U₂. It has no unit. It is the speed through the ring as a part of the rim speed. Usual values are about 0.05 to 0.30. The slider goes to 0.20.',
   'So the width follows from φ₂: b₂ = Q / (2π r₂ φ₂ U₂). Move φ₂ and watch the ring. The blade thickness takes a small part of the area, so the tool makes b₂ a little larger than this formula.'],
  scene(st){const{p,d}=P(st),R=d.hub.at(-1)[1],zs=d.shroud.at(-1)[0],zh=d.hub.at(-1)[0],th=lin(7,YAW-1.2,YAW+1.2);
   const ph=lin(16,.05,.2).map(f=>[f,D.pump({H:st.H,psi:st.psi,n:st.n,phi2:f}).b2*1000]);
   return{main:{cam:cam(38,150),prims:[...rotor(d,.4),...quads([zs,zh].map(z=>lin(61,0,TAU).map(s=>at([z,R],s))),'m',.55),...th.map(t=>arrow(at([(zs+zh)/2,R],t),at([(zs+zh)/2,R+20*p.Cm2],t),'m',{w:3})),
     text(at([(zs+zh)/2,R+20*p.Cm2],YAW),'Cm₂ = '+fx(p.Cm2,2)+' m/s','m',{bold:true,dx:8,dy:-8})]},
    side:[Object.assign(meridional(d,[line([[zs,R],[zh,R]],'m',5),text([(zs+zh)/2,R],'b₂','m',{bold:true,dy:-10,align:'center'})]),{box:[-12,-8,100,114]}),
     plot({title:'Outlet width against φ₂',note:'same Q, H, ψ and n',x:[.05,.2],y:[0,50],xt:[.05,.1,.15,.2],yt:[0,10,20,30,40],xl:'flow coefficient φ₂',yl:'b₂ (mm)',curves:[{p:ph,c:'m',name:'b₂',at:.2}],marks:[{p:[st.phi2,p.b2*1000],c:'m'}]})]}},
  now:st=>{const{p}=P(st),A=TAU*p.r2*p.b2;return`φ₂ = ${fx(st.phi2,3)} gives Cm₂ = ${fx(p.Cm2,2)} m/s. The outlet ring is ${fx(p.b2*1000,1)} mm wide and has an area of ${fx(A*1e4,0)} cm². The blades close ${fx(100*(1-p.open[1]),0)} % of it.`}},
 {id:'check',title:'Check yourself',refs:[],controls:[],start:BASE,
  body:['Answer before you look back. The answer shows immediately, with the reason.'],
  quiz:[{q:'H and ψ stay the same. The rotor turns twice as fast. What happens to the outlet radius r₂?',a:[['It stays the same',false,'U₂ stays the same, but ω is twice as large. So r₂ must change.'],['It becomes half',true,'Yes. U₂ stays the same and U₂ = ω r₂, so doubling ω halves r₂.'],['It becomes twice as large',false,'A faster turn at the same rim speed needs a smaller radius.']]},
   {q:'You make the eye much larger than the radius with the smallest W. What grows most at the blade tip?',a:[['The speed Cm along the axis',false,'Cm falls when the area grows.'],['Nothing changes',false,'W has its smallest value only at one radius.'],['The blade speed U',true,'Yes. U = ω r grows with r, and Cm falls with 1 / r². So U becomes the large part of W.']]},
   {q:'Q and r₂ stay the same. You double the flow coefficient φ₂. What happens to the outlet width b₂?',a:[['It becomes half',true,'Yes. Q = 2π r₂ b₂ φ₂ U₂, so a doubled φ₂ gives half b₂ (U₂ is the same).'],['It becomes twice as large',false,'A faster Cm₂ needs less area, not more.'],['It stays the same',false,'The area and the speed together must give Q.']]}],
  scene(st){const{p,d}=P(st);return{main:{cam:cam(48,185),prims:[...rotor(d),...rimArrow(d,p)]},side:[]}},now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
