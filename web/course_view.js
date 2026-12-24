/* The course screen: draws the scenes of course.js on canvases and connects the controls.
   TBCourse.open(container, {chapter, step, onClose, onTerms}) returns {close(), show(chapter, step), state(), element}. */
(function(root){'use strict';
const C=root.TBCourse,V=root.BladeGeometry.V,REFS=root.TBCourseRefs||{TOPICS:{},WORKS:{}};
const color=c=>root.TBTheme.color(C.ROLE[c]||c),rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const FONT='13px Arial, Helvetica, sans-serif',LIGHT=[-.45,.6,.66]; // right, up, toward the viewer

/* ---------- painter ---------- */
// Camera to a projection. The camera looks from outside with "up" toward +Z at pitch 0; no perspective, so equal lengths stay equal.
function camera(cam,w,h){
 const cy=Math.cos(cam.yaw),sy=Math.sin(cam.yaw),cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch);
 const dir=[cp*cy,cp*sy,sp],right=[-sy,cy,0],up=[-sp*cy,-sp*sy,cp],k=Math.min(w/2/cam.radius,h/2/(cam.radiusY||cam.radius));
 return{dir,right,up,to:p=>{const q=V.sub(p,cam.center);return[w/2+k*V.dot(q,right),h/2-k*V.dot(q,up),V.dot(q,dir)]}};
}
function paper(box,w,h){const k=Math.min(w/(box[2]-box[0]),h/(box[3]-box[1])),ox=(w-k*(box[2]-box[0]))/2,oy=(h-k*(box[3]-box[1]))/2;
 return{dir:null,to:p=>[ox+k*(p[0]-box[0]),h-oy-k*(p[1]-box[1]),0]}}
function head(c,a,b,size){const l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,x=(b[0]-a[0])/l,y=(b[1]-a[1])/l;c.beginPath();c.moveTo(b[0],b[1]);c.lineTo(b[0]-x*size-y*size*.42,b[1]-y*size+x*size*.42);c.lineTo(b[0]-x*size+y*size*.42,b[1]-y*size-x*size*.42);c.closePath();c.fill()}
function paint(canvas,prims,view){
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(root.devicePixelRatio||1,2);if(!w||!h)return;
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
 const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);c.lineJoin='round';c.lineCap='round';c.font=FONT;
 const pj=view(w,h),flat=!pj.dir,items=[],late=[],light=flat?null:V.add(V.add(V.mul(pj.right,LIGHT[0]),V.mul(pj.up,LIGHT[1])),V.mul(pj.dir,LIGHT[2]));
 for(const p of prims){
  const q=p.p.map(pj.to);
  if(flat||p.top){late.push({p,q});continue}
  // A long line crosses many faces, so sort it piece by piece.
  if(p.k==='line'){for(let i=0;i<q.length-1;i++)items.push({p,q:[q[i],q[i+1]],z:(q[i][2]+q[i+1][2])/2+(p.bias||.4),dash:i})}
  else items.push({p,q,z:q.reduce((s,a)=>s+a[2],0)/q.length+(p.bias||0)-(p.away?14*Math.sign(V.dot(p.away,pj.dir)):0)});
 }
 items.sort((a,b)=>a.z-b.z);
 for(const it of items.concat(late)){
  const p=it.p,q=it.q,base=color(p.c);c.globalAlpha=p.a===undefined?1:p.a;
  if(p.k==='poly'){
   let f=base;if(p.shade&&!flat){const P=p.p,n=V.cross(V.sub(P[2],P[0]),V.sub(P[3]||P[1],P[1])),l=V.norm(n)||1,s=V.dot(n,pj.dir)<0?-1:1,b=.66+.42*Math.max(0,s*V.dot(n,light)/l);f='rgb('+rgb(base).map(x=>Math.min(255,Math.round(x*b))).join(',')+')'}
   c.beginPath();q.forEach((a,i)=>i?c.lineTo(a[0],a[1]):c.moveTo(a[0],a[1]));c.closePath();c.fillStyle=f;c.fill();
   // A hairline in the same colour closes the gaps between solid neighbours.
   if(c.globalAlpha>.9){c.strokeStyle=p.flat?color('panel'):f;c.lineWidth=p.flat?.8:.6;c.stroke()}
  }else if(p.k==='line'){
   if(p.dash&&it.dash!==undefined&&it.dash%2)continue;
   c.strokeStyle=base;c.lineWidth=p.w;c.setLineDash(p.dash&&it.dash===undefined?p.dash:[]);c.beginPath();q.forEach((a,i)=>i?c.lineTo(a[0],a[1]):c.moveTo(a[0],a[1]));c.stroke();c.setLineDash([]);
   if(p.head&&q.length>1){c.fillStyle=base;head(c,q[Math.max(0,q.length-3)],q[q.length-1],11)}
  }else if(p.k==='arrow'){
   const[a,b]=q,l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<2)continue;const n=Math.min(12,l*.6),e=[b[0]-(b[0]-a[0])/l*n*.8,b[1]-(b[1]-a[1])/l*n*.8];
   c.strokeStyle=c.fillStyle=base;c.lineWidth=p.w;c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(e[0],e[1]);c.stroke();head(c,a,b,n);
  }else if(p.k==='dot'){c.beginPath();c.arc(q[0][0],q[0][1],p.r,0,7);c.fillStyle=base;c.fill();if(p.r>4){c.strokeStyle=color('panel');c.lineWidth=1.5;c.stroke()}}
  else if(p.k==='text'){
   c.font=(p.bold?'bold 15px':'13px')+' Arial, Helvetica, sans-serif';c.textAlign=p.align||'left';const tw=c.measureText(p.t).width,al=c.textAlign;let x=q[0][0]+(p.dx||0),y=q[0][1]+(p.dy||0)+4;
   const l=al==='left'?0:al==='center'?tw/2:tw;x=Math.min(w-4-(tw-l),Math.max(4+l,x));y=Math.min(h-5,Math.max(14,y));
   c.lineWidth=4;c.strokeStyle=color('panel');c.globalAlpha=.9;c.strokeText(p.t,x,y);c.globalAlpha=1;c.fillStyle=base;c.fillText(p.t,x,y);
  }
 }
 c.globalAlpha=1;
}

const mainView=(m,cam)=>m.box?(w,h)=>paper(m.box,w,h):(w,h)=>camera(cam||m.cam,w,h);

/* ---------- screen ---------- */
const CSS=`.tbc{color:var(--ink);background:var(--panel);border-radius:6px;display:flex;flex-direction:column;min-width:0;height:100%;font:14px/1.5 Arial,Helvetica,sans-serif;outline:none}
.tbc button{height:auto;min-height:28px;white-space:normal;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:5px 12px;cursor:pointer}
.tbc button:hover{background:var(--hover)}
.tbc button:focus-visible,.tbc input:focus-visible,.tbc a:focus-visible,.tbc summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.tbc button.main,.tbc button[aria-pressed="true"],.tbc button[aria-current="step"]{background:var(--accent);border-color:var(--accent);color:var(--primary-ink)}
.tbc button:disabled{opacity:.45;cursor:default}
.tbc-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 14px;border-bottom:1px solid var(--line)}
.tbc-head h2{font-size:15px;margin:0;flex:1 1 260px}
.tbc-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.55fr) minmax(300px,1fr)}
.tbc-fig{display:flex;flex-direction:column;min-width:0;min-height:0;border-right:1px solid var(--line)}
.tbc-main{flex:1 1 300px;min-height:220px;width:100%;display:block;touch-action:none;cursor:grab}
.tbc-main:active{cursor:grabbing}
.tbc-now{margin:0;padding:6px 14px;min-height:33px;color:var(--subtext);background:var(--chrome);border-top:1px solid var(--line)}
.tbc-ctl{display:grid;gap:8px;padding:10px 14px;border-top:1px solid var(--line)}
.tbc-row{display:grid;grid-template-columns:minmax(120px,250px) minmax(80px,1fr) auto;gap:10px;align-items:center}
.tbc-row output{min-width:46px;text-align:right;font-variant-numeric:tabular-nums}
.tbc-row input[type=range]{width:100%;accent-color:var(--accent)}
.tbc-row .set{display:flex;flex-wrap:wrap;gap:6px;grid-column:2/4}
.tbc-row .val{display:flex;gap:8px;align-items:center;justify-content:flex-end;min-width:118px}
.tbc-row label.wide{grid-column:1/4;display:flex;gap:8px;align-items:center}
.tbc-side{display:flex;flex-direction:column;gap:12px;padding:14px;min-width:0;overflow:auto}
.tbc-side h3{margin:0;font-size:19px;line-height:1.25}
.tbc-side p{margin:0}
.tbc-count{color:var(--muted);font-size:12px}
.tbc-side mark{background:none;color:inherit;font-weight:700;border-bottom:3px solid currentColor;padding:0}
.tbc-pics{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:10px}
.tbc-pics figure{margin:0;border:1px solid var(--line);border-radius:4px;padding:6px 8px}
.tbc-pics canvas{width:100%;height:190px;display:block}
.tbc-pics figcaption{font-size:12px;color:var(--muted)}
.tbc-pics figcaption b{color:var(--ink)}
.tbc-q{display:grid;gap:6px;border-top:1px solid var(--line);padding-top:10px}
.tbc-q button{text-align:left;justify-content:flex-start}
.tbc-q .good{border-color:var(--ok);border-width:2px}
.tbc-q .bad{border-color:var(--error);border-width:2px}
.tbc-src{font-size:12.5px;border-top:1px solid var(--line);padding-top:8px}
.tbc-src summary{cursor:pointer;font-weight:700}
.tbc-src ul{margin:6px 0 0;padding-left:18px}
.tbc-src li{margin-bottom:7px}
.tbc-src a{color:var(--signal)}
.tbc-foot{display:flex;align-items:center;gap:8px;padding:8px 14px;border-top:1px solid var(--line)}
.tbc-steps{display:flex;flex-wrap:wrap;gap:4px;flex:1;justify-content:center}
.tbc-steps button{min-width:32px;padding:4px 8px}
.tbc-home{padding:18px;overflow:auto;display:grid;gap:14px;align-content:start}
.tbc-home .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px}
.tbc-card{text-align:left;display:grid;gap:8px;align-content:start;padding:12px!important}
.tbc-card canvas{width:100%;height:210px;display:block}
.tbc-card b{font-size:16px}
@media (max-width:860px){.tbc{height:auto}.tbc-body{grid-template-columns:minmax(0,1fr)}.tbc-fig{border-right:0}.tbc-main{height:320px;flex:none}.tbc-row{grid-template-columns:1fr auto}.tbc-row label{grid-column:1/3}.tbc-row .set{grid-column:1/3}}`;
function open(container,opts={}){
 const doc=container.ownerDocument;
 if(!doc.getElementById('tbcourse-style')){const s=doc.createElement('style');s.id='tbcourse-style';s.textContent=CSS;doc.head.appendChild(s)}
 const el=(tag,cls,attrs={},...kids)=>{const e=doc.createElement(tag);if(cls)e.className=cls;for(const k in attrs)e.setAttribute(k,attrs[k]);e.append(...kids);return e};
 const button=(label,fn,cls='',attrs={})=>{const b=el('button',cls,Object.assign({type:'button'},attrs),label);b.addEventListener('click',fn);return b};
 // [[role|words]] becomes coloured words, in the colour of that thing in the pictures.
 const rich=s=>s.split(/(\[\[\w+\|[^\]]+\]\])/).filter(Boolean).map(x=>{const m=/^\[\[(\w+)\|(.+)\]\]$/.exec(x);if(!m)return x;const e=el('mark','',{},m[2]);e.style.color='var(--'+C.ROLE[m[1]]+')';return e});
 const top=el('section','tbc',{role:'region','aria-label':'Course: learn the basics',tabindex:'-1'});container.append(top);
 let ch=null,step=0,st=null,look={yaw:0,pitch:0},closed=false,timer=0,frame=0,parts={},redrawHome=null;
 const stop=()=>{if(timer){cancelAnimationFrame(timer);timer=0;if(parts.play)parts.play.textContent='Play'}};
 function draw(){
  frame=0;if(closed)return;if(!ch){if(redrawHome)redrawHome();return}
  const r=ch.steps[step].scene(st),cam=Object.assign({},r.main.cam);
  const free=1-(r.main.lock||0);
  if(!r.main.box){cam.yaw+=look.yaw*free;cam.pitch=cam.pitch+look.pitch*free;if(free===1)cam.pitch=Math.max(-1.5,Math.min(1.5,cam.pitch))}
  paint(parts.main,r.main.prims,mainView(r.main,cam));
  r.side.forEach((p,i)=>parts.pics[i]&&paint(parts.pics[i],p.prims,(w,h)=>paper(p.box,w,h)));
  parts.now.textContent=ch.steps[step].now(st);
 }
 const redraw=()=>{if(!frame)frame=requestAnimationFrame(draw)};
 function control(c){
  const id='tbc-'+c.key;
  if(c.type==='check'){const i=el('input','',{type:'checkbox',id});i.checked=!!st[c.key];i.addEventListener('change',()=>{st[c.key]=i.checked;redraw()});return el('div','tbc-row',{},el('label','wide',{for:id},i,c.label))}
  if(c.type==='choice'){const set=el('div','set',{role:'group','aria-label':c.label});c.options.forEach(([v,t])=>set.append(button(t,e=>{st[c.key]=v;set.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===e.currentTarget)));redraw()},'',{'aria-pressed':String(st[c.key]===v)})));return el('div','tbc-row',{},el('span','',{},c.label),set)}
  const i=el('input','',{type:'range',id,min:c.min,max:c.max,step:c.step}),o=el('output','',{for:id}),val=el('span','val',{},o),put=()=>{i.value=st[c.key];o.textContent=c.show(st[c.key])};put();
  i.addEventListener('input',()=>{stop();st[c.key]=Number(i.value);put();redraw()});
  if(c.play){const b=button('Play',()=>{if(timer)return stop();stop();parts.play=b;b.textContent='Pause';if(st[c.key]>=c.max-1e-9)st[c.key]=c.min;let last=0;
   const tick=t=>{if(last)st[c.key]=Math.min(c.max,st[c.key]+(c.max-c.min)*Math.min(.1,(t-last)/1000)/5);last=t;put();draw();if(st[c.key]>=c.max-1e-9&&c.loop)st[c.key]=c.min;if(st[c.key]>=c.max-1e-9){timer=0;b.textContent='Play again'}else timer=requestAnimationFrame(tick)};timer=requestAnimationFrame(tick)});val.append(b)}
  return el('div','tbc-row',{},el('label','',{for:id},c.label),i,val);
 }
 const cite=k=>{const w=REFS.WORKS[k];return[w.authors+' ('+w.year+'). ',el('a','',{href:w.url,target:'_blank',rel:'noopener noreferrer'},w.title),'. '+w.source]};
 function sources(topics){
  const works=[...new Map(topics.flatMap(t=>REFS.TOPICS[t]||[]).map(x=>[x.work,x])).values()];if(!works.length)return[];
  const box=el('details','tbc-src',{open:''},el('summary','',{},'Sources for this step'));
  for(const [read,title] of [[true,''],[false,'Further reading']]){const part=works.filter(x=>x.read===read);if(!part.length)continue;if(title)box.append(el('p','tbc-count',{},title));box.append(el('ul','',{},...part.map(x=>el('li','',{},...cite(x.work),(x.where?', '+x.where:'')+'. ',el('span','tbc-count',{},x.why)))))}
  return[box];
 }
 function quiz(list){return list.map((q,k)=>{const box=el('div','tbc-q',{role:'group','aria-label':q.q},el('b','',{},(k+1)+'. '+q.q)),why=el('p','',{'aria-live':'polite'});
  q.a.forEach(([t,good,reason])=>box.append(button(t,e=>{box.querySelectorAll('button').forEach(b=>b.classList.remove('good','bad'));e.currentTarget.classList.add(good?'good':'bad');why.textContent=reason})));box.append(why);return box})}
 function bar(title){const h=el('div','tbc-head',{},el('h2','',{},title));if(ch)h.prepend(button('All chapters',()=>home()));if(opts.onTerms)h.append(button('Terms and figures',()=>opts.onTerms()));h.append(button('Close',close,'',{'aria-label':'Close the course (Escape)'}));return h}
 function render(focus){
  stop();const s=ch.steps[step],n=ch.steps.length;top.textContent='';parts={pics:[]};
  parts.main=el('canvas','tbc-main',{role:'img','aria-label':s.title+(s.scene(st).main.box?'':'. Drag to turn the picture.')});parts.now=el('p','tbc-now',{'aria-live':'off'});
  const fig=el('div','tbc-fig',{},parts.main,parts.now);if(s.controls.length)fig.append(el('div','tbc-ctl',{},...s.controls.map(control)));
  const pics=el('div','tbc-pics');for(const p of s.scene(st).side){const cv=el('canvas','',{role:'img','aria-label':p.title+': '+p.note});parts.pics.push(cv);pics.append(el('figure','',{},cv,el('figcaption','',{},el('b','',{},p.title),': '+p.note)))}
  const h=el('h3','',{tabindex:'-1'},s.title),side=el('div','tbc-side',{},el('span','tbc-count',{},'Step '+(step+1)+' of '+n),h,...s.body.map(t=>el('p','',{},...rich(t))),...quiz(s.quiz||[]),pics,...sources(s.refs));
  const last=step===n-1,next=C.CHAPTERS[C.CHAPTERS.indexOf(ch)+1],nav=el('div','tbc-steps',{role:'group','aria-label':'Steps'},...ch.steps.map((x,i)=>button(String(i+1),()=>show(ch.id,i),'',Object.assign({title:x.title,'aria-label':'Step '+(i+1)+': '+x.title},i===step?{'aria-current':'step'}:{}))));
  const back=button('Back',()=>show(ch.id,step-1));back.disabled=step===0;
  top.append(bar(ch.title),el('div','tbc-body',{},fig,side),el('div','tbc-foot',{},back,nav,last?button(next?'Next chapter':'All chapters',()=>next?show(next.id,0):home(),'main'):button('Next',()=>show(ch.id,step+1),'main')));
  let drag=null;const m=parts.main;
  m.addEventListener('pointerdown',e=>{m.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]});
  m.addEventListener('pointermove',e=>{if(!drag)return;look.yaw-=(e.clientX-drag[0])*.008;look.pitch=Math.max(-2.6,Math.min(2.6,look.pitch+(e.clientY-drag[1])*.008));drag=[e.clientX,e.clientY];redraw()});
  for(const t of ['pointerup','pointercancel'])m.addEventListener(t,()=>drag=null);
  m.addEventListener('dblclick',()=>{look={yaw:0,pitch:0};redraw()});
  size.disconnect();[parts.main,...parts.pics].forEach(x=>size.observe(x));draw();if(focus!==false)h.focus({preventScroll:true});
 }
 const size=new ResizeObserver(redraw);root.addEventListener('tb-themechange',redraw);
 // values: control values to put back, when the reader returns from the terms.
 function show(id,i=0,values={}){
  const c=C.CHAPTERS.find(x=>x.id===id);if(!c)throw Error('Unknown chapter: '+id);if(c!==ch){ch=c;st=C.initial(c);look={yaw:0,pitch:0}}
  step=Math.max(0,Math.min(c.steps.length-1,i));C.enter(ch,step,st);Object.assign(st,values);render();return api;
 }
 // All sources, with the steps that use them.
 function library(){
  const use=k=>C.CHAPTERS.flatMap((c,i)=>c.steps.map((s,j)=>s.refs.some(r=>(REFS.TOPICS[r]||[]).some(x=>x.work===k))?(i+1)+'.'+(j+1):null)).filter(Boolean).join(', ');
  return el('details','tbc-src',{},el('summary','',{},'All sources ('+Object.keys(REFS.WORKS).length+')'),el('ul','',{},...Object.keys(REFS.WORKS).map(k=>el('li','',{},...cite(k),'. ',el('span','tbc-count',{},'Used in step '+use(k))))));
 }
 // The first screen: one card per chapter, each with a real picture of the chapter.
 function home(){
  stop();ch=null;step=0;top.textContent='';size.disconnect();const cv=[];
  const cards=C.CHAPTERS.map((c,i)=>{const k=el('canvas','',{'aria-hidden':'true'});cv.push([k,c]);const b=button('',()=>show(c.id,0),'tbc-card');b.append(k,el('span','tbc-count',{},'Chapter '+(i+1)+' · '+c.steps.length+' steps'),el('b','',{},c.title),el('span','',{},c.goal));return b});
  top.append(bar('Learn the basics'),el('div','tbc-home',{},el('p','',{},'Move the pictures. Each chapter starts from the real machine and uses the same geometry code as the tool.'),el('div','cards',{},...cards),library()));
  redrawHome=()=>cv.forEach(([k,c])=>{const [i,o]=c.cover,r=c.steps[i].scene(Object.assign(C.initial(c),o));paint(k,r.main.prims.filter(p=>p.k!=='text'),mainView(r.main))});
  cv.forEach(x=>size.observe(x[0]));redrawHome();top.focus({preventScroll:true});return api;
 }
 function close(){if(closed)return;stop();closed=true;size.disconnect();root.removeEventListener('tb-themechange',redraw);top.remove();if(opts.onClose)opts.onClose()}
 top.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}});
 const api={close,show,home,redraw,element:top,state:()=>({chapter:ch?ch.id:null,step:ch?ch.steps[step].id:null,closed}),values:()=>Object.assign({},st)};
 if(opts.chapter)show(opts.chapter,Math.max(0,typeof opts.step==='string'?C.CHAPTERS.find(c=>c.id===opts.chapter).steps.findIndex(s=>s.id===opts.step):opts.step||0),opts.values);else home();
 return api;
}
C.open=open;
})(typeof window!=='undefined'?window:globalThis);
