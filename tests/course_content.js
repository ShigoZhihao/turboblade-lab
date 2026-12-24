// Check of web/course.js and the chapters in web/course: run `node tests/course_content.js`. With a chapter id as argument, only that chapter is drawn.
// Part 1: the shapes in the pictures are the shapes of the tool, and the flat chart keeps angles.
// Part 2: every step of every chapter draws without a bad number, for the start values, for the ends of every control, and for all controls of a step at their ends together.
const fs=require('fs'),path=require('path'),web=path.join(__dirname,'../web'),only=process.argv[2];
for(const f of ['presets','geometry','hydraulics','metrics','course_refs','course','course_design'])require(path.join(web,f+'.js'));
for(const f of fs.readdirSync(path.join(web,'course')).filter(f=>/^ch.*\.js$/.test(f)).sort())require(path.join(web,'course',f));
const C=globalThis.TBCourse,G=globalThis.BladeGeometry,D=C.lib.D;
let checks=0,fails=0;
const ok=(c,msg)=>{checks++;if(!c){fails++;console.log('FAIL',msg)}},near=(a,b,e,msg)=>ok(Math.abs(a-b)<=e,`${msg}: ${a} against ${b}`);

for(const id of Object.keys(C.MACHINES))for(const v of [0,.5,1]){
 const d=C.designOf(id),sh=C.sheet(d,v),th0=-1.25,F=C.unroll(sh,0,th0),H=C.unroll(sh,1,th0),q=sh.row,name=id+' span '+v;
 // closed sheet: the camber points are the points of BladeGeometry.sample, turned about the axis
 const g=G.sample(d,0,[v-.01,v,v+.01]),cam=g.camber[1],a=th0-sh.c0;
 let far=0;cam.forEach((p,i)=>{const r=F(q.theta[i]-sh.c0,q.mp[i]),w=[Math.cos(a)*p[0]-Math.sin(a)*p[1],Math.sin(a)*p[0]+Math.cos(a)*p[1],p[2]];far=Math.max(far,Math.hypot(r[0]-w[0],r[1]-w[1],r[2]-w[2]))});
 ok(far<1e-9,name+': closed sheet leaves the machine by '+far);
 // flat sheet: x = R theta and y = R m' in the plane that the camera looks at
 const p=C.flatPitch(sh),et=[-Math.sin(th0),Math.cos(th0),0],up=[-Math.sin(p)*Math.cos(th0),-Math.sin(p)*Math.sin(th0),Math.cos(p)],o=H(0,0),dot=(x,y)=>x[0]*y[0]+x[1]*y[1]+x[2]*y[2];
 for(const [t,m] of [[.7,.2],[-2,.4],[3,.05]]){const w=H(t,m).map((x,k)=>x-o[k]);near(dot(w,et),sh.R*t,1e-9*sh.R*9,name+' flat x');near(dot(w,up),sh.R*m,1e-9*sh.R*9,name+' flat y')}
 // angles: the direction of the camber line in the flat chart is beta
 for(let i=4;i<44;i+=8){const k=1,x=q.theta[i+k]-q.theta[i-k],y=q.mp[i+k]-q.mp[i-k];near(Math.atan2(x,y)*180/Math.PI,q.beta[i],.25,name+' beta in the chart at '+i)}
 // thickness: the two sides of the section are t apart in real millimetres
 const S=C.section(sh);for(const i of [6,24,40])near(Math.hypot(S.b[i][0]-S.a[i][0],S.b[i][1]-S.a[i][1])*q.mer[i][1],q.t[i],1e-9,name+' thickness at '+i);
 // the same circle stays round at every unrolling state only at the two ends; here: flat end
 const r=q.mer[20][1],e=1e-4,c=H(q.theta[20]-sh.c0,q.mp[20]),w=[[e,0],[0,e]].map(([x,y])=>Math.hypot(...H(q.theta[20]-sh.c0+x,q.mp[20]+y).map((z,k)=>z-c[k])));near(w[0]/w[1],1,1e-6,name+' chart scale is the same in both directions');
}
ok(C.viewerSide(C.designOf('axial'))==='shroud'&&C.viewerSide(C.designOf('radial'))==='shroud','both pumps are seen from the shroud side');

const bad=x=>typeof x==='number'?!Number.isFinite(x):Array.isArray(x)?x.some(bad):false,ROLES=['ink','muted','accent','signal','warn','ok','guide',...Object.keys(C.ROLE)];
function draw(ch,i,st,tag){
 const s=ch.steps[i];let r;try{r=s.scene(st)}catch(e){ok(false,tag+': '+e.message);return}
 for(const [part,list] of [['main',r.main.prims],...r.side.map((p,k)=>['side '+k,p.prims])]){
  ok(list.length>0,tag+' '+part+' is empty');ok(!list.some(p=>bad(p.p)),tag+' '+part+': bad number');
  ok(list.every(p=>ROLES.includes(p.c)),tag+' '+part+': unknown colour '+[...new Set(list.map(p=>p.c))].filter(c=>!ROLES.includes(c)));
  ok(list.length<9000,tag+' '+part+': too many parts '+list.length);
 }
 ok(r.main.box?!bad(r.main.box)&&r.main.box.length===4:!bad(Object.values(r.main.cam).flat()),tag+': bad camera or box');ok(!r.side.some(p=>bad(p.box)),tag+': bad box');
 const now=s.now(st);ok(typeof now==='string'&&!/NaN|undefined|Infinity|\$\{/.test(now),tag+': sentence "'+now+'"');
}
const REFS=globalThis.TBCourseRefs;
const ids=C.CHAPTERS.map(c=>c.id);ok(new Set(ids).size===ids.length,'chapter ids are unique');
for(const ch of C.CHAPTERS){
 ok(new Set(ch.steps.map(s=>s.id)).size===ch.steps.length,ch.id+': step ids are unique');
 ok(ch.cover&&ch.steps[ch.cover[0]]&&ch.goal,ch.id+': cover picture and goal');
 if(only&&ch.id!==only)continue;const st=C.initial(ch);
 ch.steps.forEach((s,i)=>{
  C.enter(ch,i,st);const tag=ch.id+'/'+s.id;draw(ch,i,st,tag);
  for(const c of s.controls){const vals=c.type==='range'?[c.min,(c.min+c.max)/2,c.max].map(v=>c.step>=1?Math.round(v):v):c.type==='check'?[false,true]:c.options.map(o=>o[0]);
   for(const v of vals)draw(ch,i,Object.assign({},st,{[c.key]:v}),`${tag} ${c.key}=${v}`);ok(c.key in ch.state,tag+': control '+c.key+' has no start value')}
  // all controls of the step at their ends together
  if(s.controls.length>1)for(const o of s.controls.map(c=>[c.key,c.type==='range'?[c.min,c.max]:c.type==='check'?[false,true]:c.options.map(q=>q[0])]).reduce((l,[k,v])=>l.flatMap(x=>v.map(y=>({...x,[k]:y}))),[{}]))draw(ch,i,Object.assign({},st,o),tag+' '+JSON.stringify(o));
  const text=[s.title,...s.body].join(' ');ok(!/[　-鿿]/.test(text),tag+': text is not English');
  for(const m of text.matchAll(/\[\[(\w+)\|/g))ok(m[1] in C.ROLE,tag+': unknown mark '+m[1]);
  const long=text.replace(/\[\[\w+\||\]\]/g,'').split(/[.?!:]\s/).filter(x=>x.split(/\s+/).length>27);ok(!long.length,tag+': sentence too long: '+long[0]);
  for(const q of s.quiz||[])ok(q.a.filter(a=>a[1]).length===1&&q.a.every(a=>a[2].length>10),tag+': one right answer, a reason for each');
  if(REFS)for(const r of s.refs)ok(REFS.TOPICS[r]&&REFS.TOPICS[r].length>0,tag+': no source for topic '+r);
 });
}
// Sources: each work is complete and used, and each statement that says "read" names the place in the text.
const steps=C.CHAPTERS.flatMap(c=>c.steps),used=new Set([...steps.flatMap(s=>s.refs).flatMap(r=>REFS.TOPICS[r]||[]),...REFS.TOOL.flatMap(r=>r.sources)].map(x=>x.work));
for(const [k,w] of Object.entries(REFS.WORKS)){ok(['authors','year','title','source','url'].every(f=>w[f]),'work '+k+' is not complete');ok(/^https:\/\//.test(w.url),'work '+k+': link');ok(used.has(k),'work '+k+' is not used')}
for(const r of REFS.TOOL)for(const f of r.file.split(', '))ok(fs.existsSync(path.join(__dirname,'..',f)),'source table: no file '+f);
for(const [k,list] of [...Object.entries(REFS.TOPICS),...REFS.TOOL.map(r=>[r.part,r.sources])]){ok(!(k in REFS.TOPICS)||steps.some(s=>s.refs.includes(k)),'topic '+k+' is not used');for(const x of list){ok(x.work in REFS.WORKS,k+': unknown work '+x.work);ok(!x.read||x.where.length>0,k+'/'+x.work+': no place in the text');ok(x.why.length>5,k+'/'+x.work+': no reason')}}
// the reference document is written from the same data
require('child_process').execFileSync(process.execPath,[path.join(__dirname,'../scripts/build_references.js'),'--check'],{stdio:'inherit'});
// learn_open accepts exactly the chapters and steps that exist
const cmd=require('../web/commands.json'),lo=JSON.stringify(cmd).match(/"id":"learn_open".*?"additionalProperties"/)[0];
ok(lo.includes('"chapter":{"type":"string","enum":'+JSON.stringify(ids)+'}'),'learn_open lists the chapters');ok(lo.includes('"maximum":'+(Math.max(...C.CHAPTERS.map(c=>c.steps.length))-1)),'learn_open step limit');
// the numbers in the text of the chapter numbers_to_blade
const s2=C.initial(C.CHAPTERS.find(c=>c.id==='numbers_to_blade')),d=C.designOf('radial');ok(d.chord_samples===49,'49 points along the blade in the example');
const flat=C.sideGap(Object.assign({},s2,{n:9}),false).gap,curve=C.sideGap(Object.assign({},s2,{n:9}),true).gap;ok(curve<flat/3,`smooth curve is closer than flat pieces (${curve.toFixed(4)} against ${flat.toFixed(4)} mm)`);
// the pump of the course is a valid design, and the calculation of the tool agrees with the simple rules
const H=globalThis.BladeHydraulics;let worst=0;
for(const Q of [.01,.03])for(const head of [8,30])for(const n of [1450,2900])for(const psi of [.35,.65])for(const Z of [3,10]){const p=D.pump({Q,H:head,n,psi,Z});if(p.r2<1.15*p.r1s)continue;
 const r=H.calculate(p.design()),mid=r.layers[1];worst=Math.max(worst,Math.abs(r.head_residual_m),Math.abs(mid.le.Cm_ms-p.Cm1)/p.Cm1,Math.abs(mid.te.beta_meridional_deg-p.te.beta)/90,Math.abs(mid.le.metal_beta_meridional_deg-p.beta1[1])/90)}
ok(worst<1e-3,'course pump against the tool: '+worst);
console.log(`course_content: ${checks-fails}/${checks} checks passed`);
process.exit(fails?1:0);
