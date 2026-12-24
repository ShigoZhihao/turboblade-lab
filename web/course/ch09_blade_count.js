/* Chapter 9: how many blades, and how thick. */
(function(root){'use strict';
const C=root.TBCourse,{G,H,D,TAU,RAD,lerp,lin,clamp,fx,cached,designOf,rowAt,sheet,poly,line,arrow,dot,text,chart,plot,triangle,flatView,meridional}=C.lib,TM=root.TBMetrics;

const pumpOf=(st,Z=st.Z,psi=st.psi,tmax=st.tmax)=>cached(`bc/${Z}/${psi}/${tmax}`,()=>D.pump({Z,psi,tmax}));
const dOf=(st,fix=false)=>cached(`bcd/${st.Z}/${st.psi}/${st.tmax}/${fix?st.b2:''}`,()=>{const d=pumpOf(st).design();
 if(fix)d.beta=d.beta.map(r=>r.map((x,i)=>clamp(x+(st.b2-r.at(-1))*d.stations[i],-80,80)));return d});
const sol=D.solidity;
// The smallest open part of the ring along the middle sheet: the blade is thickest behind the inlet edge.
const openMin=st=>{let d;try{d=dOf(st)}catch(e){return 0}const q=rowAt(d,.5);return Math.min(...q.mer.map((p,i)=>1-d.blade_count*q.t[i]/(TAU*p[1]*Math.cos(q.beta[i]*RAD))))};
const memo=new Map();
function thr(st){const k=[st.Z,st.psi,st.tmax,st.b2].join('/');if(!memo.has(k)){if(memo.size>80)memo.clear();
 const d=dOf(st,true),g=G.sample(d,0,[.49,.5,.51]),dv=TM.developed(g,1),th=TM.throat(g,1,st.Z),r=dv.plus.reduce((b,p)=>Math.abs(p[0]-th.a[0])<Math.abs(b[0]-th.a[0])?p:b)[2];
 memo.set(k,{d,dv,th,s:TAU*r/st.Z})}return memo.get(k)}
const mk=(key,label,min,max,step,unit='')=>({key,type:'range',label,min,max,step,show:x=>fx(x,step<1?(step<.1?2:1):0)+unit});
// The blade number rule for radial wheels, with the mean square inlet radius and the mean of the two blade angles.
const RULE=(()=>{const p=D.pump(),r1=Math.sqrt((p.r1s**2+p.r1h**2)/2);return 6.5*(p.r2+r1)/(p.r2-r1)*Math.cos((p.beta1[1]+p.beta2)/2*RAD)})();
// Mid span of the axial example pump: the triangles of the tool's own 1-D calculation, and the solidity.
const axialRow=()=>cached('axial row',()=>{const d=G.clone(designOf('axial'));d.design_point.enabled=true;const l=H.calculate(d).layers[1],e=q=>D.tri(q.U_ms,q.Cm_ms,q.Cu_ms);return{le:e(l.le),te:e(l.te),sigma:sol(d).sigma,Z:d.blade_count}});
const Zc=mk('Z','Number of blades Z',2,14,1),psiC=mk('psi','Head coefficient ψ',.35,.55,.05),tC=mk('tmax','Thickest part of the blade, tmax',1,10,.5,' mm'),b2C=mk('b2','Outlet angle β₂',-80,-30,1,'°');
const ZS=lin(13,2,14),pct=x=>fx(100*x,0)+' %';

const chapter={id:'blade_count',title:'How many blades, and how thick?',
 cover:[0,{Z:8}],
 goal:'After this chapter you can say what a change of the blade number or of the blade thickness does to the guidance, to the inlet and to the narrowest gap.',
 state:{Z:6,psi:.5,tmax:4,b2:-60},
 steps:[
 {id:'few',title:'Few blades or many',refs:['solidity'],controls:[Zc],start:{tmax:4},
  body:['The picture shows one sheet of flow laid flat, the blade-to-blade view. Three [[blade|blades]] of the row stand in it. Move the slider: the number of blades in the machine changes, and the gap between blades changes with it.',
   'Two lengths matter. [[blade|L]] is the length of a blade along its centre line. [[theta|s]] is the distance between two blades, measured around the axis. The ratio is the solidity: σ = L / s.',
   'With few blades, σ is low. Each blade guides the liquid little, so the liquid leaves at another angle than the blade points. This lost part of the turn is the slip. In a straight row of an axial machine, the ideal flow follows the blade when σ is above about 1. In a radial wheel some slip always stays, and there the number Z matters most. With many blades there is more friction, weight and cost.',
   'The plot shows the price of both choices. Slip falls when Z rises, but the blades close more of the inlet. The head stays the same (ψ = 0.5), so the course changes the outlet angle β₂ with Z. Liquid pumps usually have 4 to 8 blades at the inlet.',
   `Rules give a first number. One rule for radial wheels is Z = 6.5 (D₂ + D₁) / (D₂ − D₁) × cos β, with the mean blade angle. For this pump it gives ${fx(RULE,1)}. This course takes 6 and looks at the effects.`],
  scene(st){const d=dOf(st),sh=cached('bcs/'+[st.Z,st.psi,st.tmax],()=>sheet(d,.5)),f=chart(sh,{neighbours:1}),n=f.S.c.length,a=f.P(f.S.c[n>>1],0),b=f.P(f.S.c[n>>1],1);
   f.prims.push(line(f.S.c.map(q=>f.P(q)),'ink',2,{dash:[6,4],top:true}),arrow(a,b,'theta'),arrow(b,a,'theta'),text([(a[0]+b[0])/2,a[1]],'s','theta',{bold:true,dy:-8,align:'center'}),text(f.P(f.S.c[Math.floor(.8*n)],0),'L','ink',{bold:true,dx:-14}));
   const sl=Z=>100*D.pump({Z,psi:st.psi,tmax:st.tmax}).slip,cl=Z=>100*(1-D.pump({Z,psi:st.psi,tmax:st.tmax}).open[0]);
   return{main:flatView(f.box,f.prims),side:[plot({title:'What each choice costs',note:'percent against the number of blades',x:[2,14],y:[0,50],xt:[2,4,6,8,10,12,14],yt:[0,10,20,30,40,50],xl:'number of blades Z',yl:'%',
    curves:[{p:ZS.map(Z=>[Z,sl(Z)]),c:'theta',name:'slip (% of U₂)',at:.12,dx:10,dy:-6,align:'left'},{p:ZS.map(Z=>[Z,cl(Z)]),c:'blade',name:'closed inlet',at:.95,dy:-12,align:'right'}],marks:[{p:[st.Z,sl(st.Z)],c:'theta'},{p:[st.Z,cl(st.Z)],c:'blade',drop:false}]})]}},
  now:st=>{const p=pumpOf(st),s=sol(dOf(st));return`Z = ${st.Z}: σ = ${fx(s.sigma,1)} (L = ${fx(s.L,0)} mm, s = ${fx(s.s,0)} mm). Slip takes ${pct(p.slip)} of U₂ and the blades close ${pct(1-p.open[0])} of the inlet.${p.beta2>0?' With so few blades the blade must lean forward to give this head. These blades need a lower ψ, which means a larger wheel.':''}`}},
 {id:'load',title:'How hard each blade works',refs:['loading'],controls:[psiC,Zc],
  body:['The blade must slow the liquid as seen by the blade. [[W|W]] is this speed. The triangles show it at the blade tip: W₁ at the inlet and W₂ at the outlet. The ratio W₂ / W₁ is the slowdown.',
   'To slow a flow in a channel is hard. If the slowdown is too strong, the flow leaves the blade surface. The head coefficient ψ = g H / U₂² says how much head each unit of blade speed must give. Raise ψ: the ratio falls and each blade works harder.',
   'Axial machines use the diffusion factor D = 1 − W₂/W₁ + ΔWu / (2 σ W₁). ΔWu is the change of the speed part around the axis. In cascade tests the loss rises sharply above D = 0.6. At the tip of a real compressor rotor the limit is lower, about 0.35.',
   'The lower plot shows another machine: D of the axial example pump of this tool at mid span. Its σ is not the σ of your radial pump. More blades raise the solidity σ, so each blade has less to do and D falls. The two limits come from axial compressors.'],
  scene(st){const p=pumpOf(st),a=p.le[2],o=p.te,x=axialRow(),Df=s=>1-x.te.W/x.le.W+Math.abs(x.te.Wu-x.le.Wu)/(2*s*x.le.W),sg=x.sigma*st.Z/x.Z,y1=8,y2=1.2;
   const sl=q=>D.pump({Z:st.Z,psi:q,tmax:st.tmax}).slowdown;
   return{main:flatView([-4,-2,23,16],[...triangle(a,{origin:[0,y1]}),...triangle(o,{origin:[0,y2]}),text([-3.6,y1+5.4],`Inlet, blade tip: W₁ = ${fx(a.W)} m/s`,'ink'),text([-3.6,y2+4.2],`Outlet: W₂ = ${fx(o.W)} m/s`,'ink')]),
    side:[plot({title:'Slowdown W₂ / W₁ against ψ',note:'below 1: the liquid slows down',x:[.35,.55],y:[0,1.8],xt:[.35,.4,.45,.5,.55],yt:[0,.6,1.2,1.8],xl:'head coefficient ψ',yl:'W₂ / W₁',
      curves:[{p:lin(21,.35,.55).map(q=>[q,sl(q)]),c:'W',name:'slowdown',at:.15,dy:-10},{p:[[.35,1],[.55,1]],c:'muted',dash:[4,4],name:'no change',at:.98,dy:-9,align:'right'}],marks:[{p:[st.psi,p.slowdown],c:'W'}]}),
     plot({title:'D of the axial example pump',note:'against solidity σ',x:[.3,3],y:[0,1.2],xt:[.5,1,1.5,2,2.5,3],yt:[0,.35,.6,.9,1.2],xl:'solidity σ',yl:'D',bands:[{y:[.6,1.2],c:'warn',a:.16,name:'axial cascades: loss rises'}],
      curves:[{p:lin(41,.3,3).map(s=>[s,Df(s)]),c:'blade',name:'D',at:.8,dy:-10},{p:[[.3,.35],[3,.35]],c:'muted',dash:[4,4],name:'0.35 limit at a rotor tip',at:.7,dy:14,align:'center'}],marks:[{p:[sg,Df(sg)],c:'blade'}]})]}},
  now:st=>{const p=pumpOf(st),r=p.slowdown;return`ψ = ${fx(st.psi,2)}, Z = ${st.Z}: at the blade tip W₁ = ${fx(p.le[2].W)} m/s and W₂ = ${fx(p.te.W)} m/s, a ratio of ${fx(r,2)}.${r>1?' The liquid speeds up here, so nothing is slowed.':r<.4?' This is a strong slowdown for one blade.':''}`}},
 {id:'thick',title:'Thick blades close the channel',refs:['blockage'],controls:[tC,Zc],start:{tmax:8},
  body:['Cut the pump inlet with a cylinder and unroll it, as you cut a can. The picture shows this cut. The [[blade|blade colour]] marks the blades that the cylinder cuts. The liquid can pass only through the gaps. The arrows show [[m|Cm₁]], the speed along the channel.',
   'At the inlet edge this blade is thinner than its thickest part: t = 0.35 tmax. The flow sees a wider block, t / cos β₁, because the blade leans. Z blocks close a part of the circle. The open part of the area is 1 − Z t / (2π r cos β₁).',
   'The same flow Q must pass through a smaller area. So Cm₁ = Q / A rises. The flow then meets the blade at a different angle, so β₁ must change too. For pumps keep the open part above 80 % at the inlet and above 85 % at the outlet.',
   'Thick blades are strong. Thin blades keep the channel open. Set Z to 10 or more and make the blade thicker: the open part of the inlet crosses the 80 % limit. Behind the inlet edge the blade is thicker, so the channel closes more there.'],
  scene(st){const p=pumpOf(st),Z=st.Z,rm=1000*lerp(p.r1h,p.r1s,.5),B=p.beta1[1]*RAD,t=.35*st.tmax,w=t/Math.cos(B),s=TAU*rm/Z,L=TAU*rm,H=40,sh=H*Math.tan(B),pr=[],Rs=[p.r1h,lerp(p.r1h,p.r1s,.5),p.r1s].map(x=>1000*x);
   const x0=Math.min(0,sh)-8,x1=L+8,clip=q=>[[1,x0],[-1,x1]].reduce((P,[d,c])=>P.flatMap((p,i)=>{const n=P[(i+1)%P.length],a=d*(p[0]-c)>=0,b=d*(n[0]-c)>=0,x=[c,p[1]+(n[1]-p[1])*(c-p[0])/(n[0]-p[0])];return a&&b?[n]:a?[x]:b?[x,n]:[]}),q);
   for(const o of [-L,0,L])for(let k=0;k<Z;k++){const x=o+(k+.5)*s-w/2,q=clip([[x,0],[x+w,0],[x+w+sh,H],[x+sh,H]]);if(q.length>2)pr.push(poly(q,'blade',1))}
   for(let k=1;k<=Z;k++)pr.push(arrow([k*s,-28],[k*s,-28+5*p.Cm1],'m'));
   pr.push(line([[0,0],[L,0],[L,H],[0,H],[0,0]],'ink',1.2,{dash:[6,4]}),text([L/2,H+6],`open ${pct(p.open[0])} of the circle (r = ${fx(rm)} mm)`,'ink',{align:'center'}),text([2,-34],`Cm₁ = ${fx(p.Cm1,2)} m/s`,'m'),text([L,-34],'left edge = right edge','muted',{align:'right'}));
   const wd=(r,b)=>t/Math.cos(b*RAD)/r/2,ring=r=>lin(61,0,TAU).map(a=>[r*Math.cos(a),r*Math.sin(a)]),blk=[];
   for(let k=0;k<Z;k++){const c=k*TAU/Z,ps=Rs.map((r,i)=>[r,wd(r,p.beta1[i])]);blk.push(poly([...ps.map(([r,h])=>[r*Math.cos(c-h),r*Math.sin(c-h)]),...ps.slice().reverse().map(([r,h])=>[r*Math.cos(c+h),r*Math.sin(c+h)])],'blade',1))}
   const op=q=>100*D.pump({Z,psi:st.psi,tmax:q}).open[0],cm=q=>100*D.pump({Z,psi:st.psi,tmax:q}).Cm1/D.pump({Z,psi:st.psi,tmax:1}).Cm1,an=q=>100*D.pump({Z,psi:st.psi,tmax:q}).beta1[1]/D.pump({Z,psi:st.psi,tmax:1}).beta1[1],T=lin(10,1,10);
   return{main:flatView([x0,-40,x1,H+12],pr),side:[
    {title:'Inlet seen along the axis',note:'the blades close part of the ring',box:[-1.2*Rs[2],-1.1*Rs[2],1.2*Rs[2],1.1*Rs[2]],prims:[line(ring(Rs[2]),'wall',2),line(ring(Rs[0]),'wall',2),...blk]},
    plot({title:'Open part of the inlet',note:'percent, against the thickness',x:[1,10],y:[60,100],xt:[1,4,7,10],yt:[60,70,80,90,100],xl:'tmax in mm',yl:'%',bands:[{y:[60,80],c:'warn',a:.18,name:'below 80 %: too closed',low:true}],curves:[{p:T.map(q=>[q,op(q)]),c:'blade'}],marks:[{p:[st.tmax,op(st.tmax)],c:'blade'}]}),
    plot({title:'What the inlet does',note:'percent of the value of the thinnest blade',x:[1,10],y:[70,160],xt:[1,4,7,10],yt:[80,100,120,140,160],xl:'tmax in mm',yl:'%',curves:[{p:T.map(q=>[q,cm(q)]),c:'m',name:'Cm₁ rises',at:.5,dy:-10},{p:T.map(q=>[q,an(q)]),c:'blade',name:'|β₁| falls',at:.5,dy:14}],marks:[{p:[st.tmax,cm(st.tmax)],c:'m',drop:false},{p:[st.tmax,an(st.tmax)],c:'blade',drop:false}]})]}},
  now:st=>{const p=pumpOf(st);return`tmax = ${fx(st.tmax,1)} mm, so t = ${fx(.35*st.tmax,1)} mm at the inlet edge: ${pct(1-p.open[0])} of the inlet is closed, so Cm₁ = ${fx(p.Cm1,2)} m/s and β₁ = ${fx(p.beta1[1])}° at mid span.${openMin(st)?` Further in, the open part falls to ${pct(openMin(st))}.`:' Further in there is no room between the blades: the tool refuses this blade.'}${p.open[0]<.8?' The open part is below the 80 % limit.':''}`}},
 {id:'throat',title:'The narrowest gap between two blades',refs:['throat'],controls:[Zc,b2C],start:{tmax:4,b2:-60},
  body:['Look at the row again, now in true lengths on the middle sheet. Between two blades the gap is not the same everywhere. The shortest line from one blade to the next is the throat. Its length o is the geometric throat.',
   'Why does it matter? The throat is the smallest opening that the whole flow must pass. In a gas machine it sets the largest flow: when the gas reaches the speed of sound there, no more gas can pass.',
   'In a turbine the throat sets the outlet angle. With the distance s between blades: cos α₂ = o / s. The angle is measured from the direction along the channel. A thin trailing edge, as thin as strength allows, keeps the throat clean.',
   'At β₂ = −60° the narrowest gap of this pump is near the inlet, and small changes of β₂ hardly move it. Now lean the outlet more, below about −70°. The narrowest gap jumps toward the outlet and gets much smaller. This tool measures the throat in the flat plane. It ignores the flow direction.'],
  scene(st){const{d,dv,th,s}=thr(st),step=TAU/st.Z,o=dv.plus.concat(dv.minus.slice().reverse()),pr=[],q=rowAt(d,.5),e=ps=>ps.map(p=>[p[1],p[0]]);
   for(const k of [-1,0,1])pr.push(poly(o.map(p=>[p[1]+k*p[2]*step,p[0]]),'blade',k?.55:.95));
   const a=[th.a[1],th.a[0]],b=[th.b[1],th.b[0]],xs=pr.flatMap(x=>x.p.map(p=>p[0])),ys=o.map(p=>p[0]),px=.06*(Math.max(...xs)-Math.min(...xs));
   pr.push(line([a,b],'ink',3),dot(a,'ink',5),dot(b,'ink',5),text([(a[0]+b[0])/2,(a[1]+b[1])/2],`o = ${fx(th.width)} mm`,'ink',{dx:12,dy:18,align:'left',halo:true}));
   pr.push(text([o[0][1],o[0][0]],'inlet','muted',{dx:-10,dy:14,align:'right'}),text([dv.plus.at(-1)[1],dv.plus.at(-1)[0]],'outlet','muted',{dy:-10,align:'center'}));
   const i=q.m.reduce((j,m,k)=>Math.abs(m-th.a[0])<Math.abs(q.m[j]-th.a[0])?k:j,0),sw=Z=>thr(Object.assign({},st,{Z})).th.width,W=ZS.map(Z=>[Z,sw(Z)]),top=Math.ceil(Math.max(...W.map(w=>w[1]))/20)*20;
   return{main:flatView([Math.min(...xs)-px,Math.min(...ys)-px,Math.max(...xs)+px,Math.max(...ys)+px],pr),
    side:[plot({title:'Throat against the number of blades',note:'millimetres, middle sheet',x:[2,14],y:[0,top],xt:[2,4,6,8,10,12,14],yt:lin(5,0,top),xl:'number of blades Z',yl:'mm',curves:[{p:W,c:'ink'}],marks:[{p:[st.Z,th.width],c:'ink'}]}),
     meridional(d,[dot(q.mer[i],'ink',6),text(q.mer[i],'throat','ink',{dx:9,dy:-9})])]}},
  now:st=>{const{th,d}=thr(st),q=rowAt(d,.5);return`Z = ${st.Z}, β₂ = ${fx(st.b2,0)}°: the throat is o = ${fx(th.width)} mm, at ${fx(100*th.a[0]/q.m.at(-1),0)} % of the way along the channel.`}},
 {id:'check',title:'Check yourself',refs:[],controls:[],start:{Z:6,psi:.5,tmax:4,b2:-60},
  body:['Answer before you look back. The answer shows immediately, with the reason.'],
  quiz:[{q:'A row has a solidity well below 1. What do you expect?',a:[['The liquid is guided perfectly',false,'Perfect guidance needs enough blades. Low solidity means few blades or short blades.'],['The blades guide the liquid little, so it leaves at another angle than the blade points',true,'Yes. This is slip, or deviation in an axial machine. Few or short blades guide the liquid less.'],['The inlet is closed by the blades',false,'Few blades close less of the inlet. The closing comes from many or thick blades.']]},
   {q:'You make the blades thicker, and the flow Q stays the same. What happens to Cm₁ at the inlet?',a:[['It rises, because the open area is smaller',true,'Yes. Cm₁ = Q / A. With a smaller A, the same flow must go faster.'],['It falls, because the blades slow the liquid',false,'The blades take area from the flow. They do not add area, so the speed cannot fall.'],['It stays the same, because Q is the same',false,'Q is the same, but A is not. The speed is Q / A, so it changes with A.']]},
   {q:'In a turbine row, what does the throat o tell you together with the distance s?',a:[['The thickness of the blade',false,'The thickness is a separate design number. The throat is a distance between two blades.'],['The number of blades that you need',false,'Z is chosen first. Then the throat follows from the shape of the blades.'],['The outlet angle: cos α₂ = o / s',true,'Yes. A smaller throat for the same distance gives a flow that turns more.']]}],
  scene:st=>({main:chapter.steps[0].scene(st).main,side:[]}),now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
