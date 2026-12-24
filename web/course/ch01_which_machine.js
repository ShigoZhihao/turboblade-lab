/* Chapter 1: which machine fits the job. */
(function(root){'use strict';
const C=root.TBCourse,{G,PRESETS,lin,lerp,clamp,fx,cached,poly,line,arrow,text,blades,wall,axis,bounds,meridional,plot,flatView,D}=C.lib,R=D.RANGE;

const EX={radial:{preset:'radial_pump',name:'radial pump',yaw:-1.25,pitch:-.62},mixed:{preset:'mixed_flow',name:'mixed-flow pump',yaw:-1.25,pitch:-.3},axial:{preset:'axial_pump',name:'axial pump',yaw:-1.25,pitch:.42},
 francis:{preset:'francis_turbine',name:'Francis turbine',yaw:-1.25,pitch:-.45},propeller:{preset:'propeller_turbine',name:'propeller turbine',yaw:-1.25,pitch:.42}};
const dOf=k=>cached('ex/'+k,()=>G.normalize(PRESETS[EX[k].preset]));
const rotor=(k,a=1)=>{const d=dOf(k);return{cam:Object.assign({yaw:EX[k].yaw,pitch:EX[k].pitch},bounds(d)),prims:[...wall(d,'hub',.9*a),...blades(d,a),...axis(d)]}};
const curve=(d,w)=>lin(41).map(u=>G.merEval(d[w],d.meridional_types[w])(u));
const nqOf=st=>D.nq(st.Q,st.H,st.n);
const pumpKind=q=>q<=R.radial[1]?'radial':q<=R.mixed[1]?'mixed':'axial',turbKind=q=>q<(R.francis[1]+R.propeller[0])/2?'francis':'propeller';
const RHO={water:1000,oil:850},NAME={water:'water',oil:'light oil'};
const kPa=(st,rho)=>rho*D.g*st.H/1000;
const rng=(key,label,min,max,step,dec,unit)=>({key,type:'range',label,min,max,step,show:x=>fx(x,dec)+unit});
const Qc=max=>rng('Q','Flow Q',.005,max,.005,3,' m³/s'),Hc=(max,step)=>rng('H','Head H',2,max,step,0,' m'),nc=rng('n','Speed n',300,3600,50,0,' rpm');
const band=(x,name,a)=>({x,name,c:'guide',a});
const nqAxis=(st,bands,what)=>plot({title:what+', n_q = '+fx(nqOf(st),0),note:'specific speed on a log axis',x:[5,500],xlog:true,xt:[10,20,50,100,200],y:[0,1],yt:[],bands,marks:[{p:[nqOf(st),.45],c:'ink'}]});
const PUMPB=[band(R.radial,'radial',.1),band(R.mixed,'mixed',.25),band(R.axial,'axial',.1)],TURBB=[band([5,R.pelton[1]],'Pelton',.1),band(R.francis,'Francis',.25),band(R.propeller,'propeller',.1)];

// Head coefficient from the chart values of the sources, joined on a log axis; the 1-D rules of D.pump then give the size.
const psiOf=q=>{const P=[[11,.55],[53,.4],[210,.1]],x=Math.log(clamp(q,11,210)),i=x<Math.log(53)?0:1,a=Math.log(P[i][0]);return lerp(P[i][1],P[i+1][1],(x-a)/(Math.log(P[i+1][0])-a))};
const pumpAt=q=>cached('pump/'+q,()=>D.pump({Q:.02,n:1450,H:(1450*Math.sqrt(.02)/q)**(4/3),psi:psiOf(q)}));
const QS=lin(30,...R.radial).map(q=>[q,pumpAt(q)]);
const jobBox=[0,-10,660,430];

const chapter={id:'which_machine',title:'Which machine fits the job?',
 cover:[1,{Q:.02,H:12,n:1450}],
 goal:'After this chapter you can compute the specific speed n_q of a job and say which family of machine fits it.',
 state:{Q:.02,H:12,n:1450,liq:'water',nq:35},
 steps:[
 {id:'job',title:'Start with the job',refs:['head'],start:{Q:.02,H:12,n:1450},controls:[Qc(.2),Hc(200,1),{key:'liq',type:'choice',label:'Liquid',options:[['water','Water, 1000 kg/m³'],['oil','Light oil, 850 kg/m³']]}],
  body:['A pump has a job. It must move a flow Q of liquid up to a height H. The flow Q is the volume that passes each second, in m³/s. The sketch shows a lower tank, a pump, a pipe and an upper tank.',
   'The height H is the head: the height to which the pump can lift the liquid. We give it in metres, not as a pressure.',
   'The pump raises the pressure of the liquid by ρ g H. Here ρ is the density of the liquid in kg/m³ and g = 9.81 m/s². Change the liquid in the control. The pump lifts both to the same height. Only the pressure rise changes.',
   'So the head describes the job without the liquid. The power that the liquid receives is ρ g Q H. The shaft, the rod that turns the pump, needs more, because a real pump has losses.'],
  scene(st){const rho=RHO[st.liq],top=140+210*st.H/200,yb=top-45,pw=8+Math.min(14,14*st.Q/.2),P=kPa(st,rho),out=[];
   out.push(line([[0,30],[660,30]],'guide',1.2),line([[30,100],[30,30],[140,30],[140,100]],'ink',2.5),poly([[30,30],[140,30],[140,80],[30,80]],'sheet',.35),
    line([[340,top+25],[340,yb],[470,yb],[470,top+25]],'ink',2.5),poly([[340,yb],[470,yb],[470,top],[340,top]],'sheet',.35),line([[346,yb],[346,30]],'guide',1.2,{dash:[5,4]}),line([[464,yb],[464,30]],'guide',1.2,{dash:[5,4]}),
    line([[100,50],[196,50]],'wall',pw),line([[254,50],[405,50],[405,yb+12]],'wall',pw),poly(lin(25,0,2*Math.PI).map(t=>[225+30*Math.cos(t),50+30*Math.sin(t)]),'blade',.85),text([225,92],'pump','ink',{align:'center'}),
    arrow([285,50],[375,50],'W',{w:pw-5}),line([[140,80],[525,80]],'guide',1,{dash:[3,3]}),line([[470,top],[525,top]],'guide',1,{dash:[3,3]}),arrow([515,80],[515,top],'ink'),
    text([522,(80+top)/2],'H = '+fx(st.H,0)+' m','ink',{bold:true,dy:4}),text([85,108],'lower tank','muted',{align:'center'}),text([405,top+38],'upper tank','muted',{align:'center'}),
    text([225,12],'pressure rise in the pump: ρ g H = '+fx(P,0)+' kPa','ink',{align:'center'}));
   const col=(l,i)=>{const x=40+190*i,a=l===st.liq?1:.35,r=RHO[l];return[poly([[x,30],[x+60,30],[x+60,130],[x,130]],'sheet',.35*a),line([[x,30],[x,130]],'sheet',2,{a}),line([[x+60,30],[x+60,130]],'sheet',2,{a}),text([x+30,142],'H = '+fx(st.H,0)+' m','ink',{align:'center',a}),
    poly([[x+72,30],[x+92,30],[x+92,30+100*r/1000],[x+72,30+100*r/1000]],'ink',.7*a),text([x+45,14],NAME[l]+': '+fx(kPa(st,r),0)+' kPa','ink',{align:'center',a})]};
   return{main:flatView(jobBox,out),side:[{title:'Same height, different pressure',note:'column: head. bar: pressure',box:[0,-6,400,190],prims:[...col('water',0),...col('oil',1)]}]}},
  now:st=>`${NAME[st.liq]}: Q = ${fx(st.Q,3)} m³/s up ${fx(st.H,0)} m needs at least ρ g Q H = ${fx(RHO[st.liq]*D.g*st.Q*st.H/1000,2)} kW. The pump raises the pressure by ${fx(kPa(st,RHO[st.liq]),0)} kPa.`},
 {id:'number',title:'One number for the shape',refs:['specific_speed'],start:{Q:.02,H:12,n:1450},controls:[Qc(.5),Hc(100,1),nc],
  body:['Pumps for different jobs look different. A radial pump throws the liquid outward. An axial pump pushes it along the axis. A mixed-flow pump is in between. One number tells which form fits.',
   'It is the specific speed: n_q = n √Q / H^0.75. Use n in rpm (turns each minute), Q in m³/s and H in m. The unit of n_q is not simple. Compare only numbers that you made the same way.',
   'Move the sliders. About n_q 10 to 65 gives a radial pump, about 65 to 140 a mixed-flow pump and about 140 to 340 an axial pump. The limits come from a chart. They are not sharp.',
   'The picture shows the rotor, the turning wheel with the blades. It is an example of the form. It is not a design for your numbers. The last chapter designs one.'],
  scene(st){const k=pumpKind(nqOf(st));return{main:rotor(k),side:[nqAxis(st,PUMPB,'Pumps'),meridional(dOf(k))]}},
  now:st=>{const q=nqOf(st),k=pumpKind(q);return`n_q = ${fx(q,0)} for Q = ${fx(st.Q,3)} m³/s, H = ${fx(st.H,0)} m, n = ${fx(st.n,0)} rpm. ${q<R.radial[0]||q>R.axial[1]?'This is outside the chart of about 10 to 340. ':''}Nearest example: ${EX[k].name}.`}},
 {id:'why',title:'Why does the shape change?',refs:['specific_speed'],controls:[rng('nq','Specific speed n_q (flow and speed stay the same)',R.radial[0],R.axial[1],1,0,'')],
  body:['Keep the flow at 0.02 m³/s and the speed at 1450 rpm. Now change n_q. A low n_q means a great head. A high n_q means a small head.',
   'A great head needs a fast rim. The rim is the outer edge of the wheel. At the same speed n, a fast rim means a large wheel. The flow is small for this wheel. So the channel at the outlet is narrow and the wheel is flat: a radial pump.',
   'A small head with the same flow is the opposite. The rim can be slow. The liquid needs a wide passage and goes straight through along the axis, as in a propeller. The mixed-flow wheel is the form between.',
   'The plots use the 1-D rules of this course for radial wheels. The head coefficient ψ = g H / U₂² tells how much head the rim speed U₂ gives. Here it falls with n_q, as in a chart. The results are first estimates.'],
  scene(st){const act=pumpKind(st.nq),out=[],size=125;
   ['radial','mixed','axial'].forEach((k,i)=>{const d=dOf(k),h=curve(d,'hub'),s=curve(d,'shroud'),all=h.concat(s),rm=Math.max(...all.map(p=>p[1])),z=all.map(p=>p[0]),zc=(Math.min(...z)+Math.max(...z))/2,K=size/rm,cx=110+220*i,cy=235,on=k===act,a=on?1:.3;
    const P=(p,sg)=>[cx+K*(p[0]-zc),cy+sg*K*p[1]],mid=h.map((p,j)=>[(p[0]+s[j][0])/2,(p[1]+s[j][1])/2]);
    out.push(line([[cx-105,cy],[cx+105,cy]],'ink',1,{dash:[10,4,2,4],a}));
    for(const sg of [1,-1])out.push(poly(h.concat(s.slice().reverse()).map(p=>P(p,sg)),'sheet',.35*a),line(h.map(p=>P(p,sg)),'wall',on?3:1.6,{a}),line(s.map(p=>P(p,sg)),'wall',on?3:1.6,{a}));
    out.push(line(mid.map(p=>P(p,1)),'m',on?3:1.6,{a}),arrow(P(mid[36],1),P(mid[40],1),'m',{a,w:on?3:1.6}),text([cx,cy-size-22],EX[k].name,on?'ink':'muted',{align:'center',bold:on}),text([cx,cy-size-40],['n_q about 10 to 65','about 65 to 140','about 140 to 340'][i],'muted',{align:'center'}))});
   out.push(text([330,395],'Side cuts, all drawn at the same diameter. Dash-dot line: the axis. The lower half is the mirror image.','muted',{align:'center'}));
   const ok=st.nq<=R.radial[1],q=pumpAt(clamp(st.nq,...R.radial)),xr=[10,80],mk=y=>ok?[{p:[st.nq,y],c:'ink'}]:[];
   const pl=(title,note,f,y,yt)=>plot({title,note,x:xr,xlog:true,xt:[10,20,40,80],y,yt,curves:[{p:QS.map(([x,p])=>[x,f(p)]),c:'blade',w:2.6}],marks:mk(f(q))});
   return{main:flatView(jobBox,out),side:[pl('Outlet width b₂ / outlet radius r₂','n_q 10 to 65, flow coefficient fixed at 0.1',p=>p.b2/p.r2,[0,.8],[0,.4,.8]),pl('Wheel diameter 2 r₂ in mm','the same flow and speed',p=>2000*p.r2,[0,450],[0,150,300,450])]}},
  now:st=>{const k=pumpKind(st.nq);if(st.nq>R.radial[1])return`n_q = ${fx(st.nq,0)}: the ${k==='mixed'?'mixed-flow':'axial'} form. The radial rules of this course do not hold here, so the plots show no point.`;
   const p=pumpAt(st.nq);return`n_q = ${fx(st.nq,0)}: the head is ${fx(p.in.H,1)} m and the wheel has a diameter of ${fx(2000*p.r2,0)} mm. The outlet width is ${fx(100*p.b2/p.r2,0)} % of the outer radius.`}},
 {id:'turbines',title:'The same question for a water turbine',refs:['turbine_choice'],start:{Q:2,H:40,n:500},controls:[Hc(800,2),rng('Q','Flow Q',.1,20,.1,1,' m³/s')],
  body:['A river gives the flow Q and the head H. The turbine uses them to turn a shaft. We choose only the speed n of the shaft. Here it is 500 rpm.',
   'Use the same formula for n_q. About n_q below 15: a Pelton wheel, a wheel in a free jet. It is not a shape of this tool. About 15 to 130: a Francis turbine. About 185 to 330: a propeller turbine. The chart has a gap between 130 and 185.',
   'In the Francis rotor, the water enters at the outer edge and leaves near the axis. This is the flow of a radial pump, backward. For a very high head with a small flow, the Pelton wheel fits.',
   'A turbine with a high head has a low n_q, as a pump does. The shape changes in the same order: from a flat wheel to a propeller.'],
  scene(st){const q=nqOf(st),pel=q<R.pelton[1],k=turbKind(q),d=dOf(k);return{main:rotor(k,pel?.3:1),side:[nqAxis(st,TURBB,'Turbines'),meridional(d,pel?[text(d.hub[1],'no Pelton wheel here','warn',{dx:10,dy:-55})]:[])]}},
  now:st=>{const q=nqOf(st),k=turbKind(q);return`H = ${fx(st.H,0)} m, Q = ${fx(st.Q,1)} m³/s, n = ${fx(st.n,0)} rpm: n_q = ${fx(q,0)}. ${q<R.pelton[1]?'A Pelton wheel fits. The pale Francis rotor is only a reminder: this tool has no Pelton wheel.':q>R.propeller[1]?'This is above the chart (it ends at about '+R.propeller[1]+'). The nearest example is the propeller turbine.':(q>R.francis[1]&&q<R.propeller[0]?'This is in the gap of the chart. ':'')+'Nearest example: '+EX[k].name+'.'}`}},
 {id:'check',title:'Check yourself',refs:[],controls:[],
  body:['Answer before you look back. The answer shows immediately, with the reason.'],
  quiz:[{q:'The same pump lifts water and light oil to the same height. What is the same for both liquids?',a:[['The pressure rise',false,'The pressure rise is ρ g H. It changes with the density ρ.'],['The head H',true,'Yes. The head is a height. It does not depend on the liquid.'],['The power ρ g Q H',false,'It also contains ρ, so it changes with the liquid.']]},
   {q:'A pump must give Q = 0.02 m³/s and H = 12 m at 1450 rpm. What is n_q = n √Q / H^0.75?',a:[['About 17',false,'You divided by H, not by H^0.75.'],['About 32',true,'Yes: 1450 × 0.141 / 6.45 = 32. This is a radial pump.'],['About 64',false,'√0.02 is 0.141, not 0.28.']]},
   {q:'A water turbine has n_q about 250. Which type fits?',a:[['Pelton wheel',false,'A Pelton wheel fits below about 15.'],['Francis turbine',false,'A Francis turbine fits about 15 to 130.'],['Propeller turbine',true,'Yes. About 185 to 330 is the range of propeller wheels.']]}],
  scene:st=>({main:rotor('radial'),side:[]}),now:()=>''}]};
C.add(chapter);
})(typeof window!=='undefined'?window:globalThis);
