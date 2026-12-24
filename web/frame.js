/* Page frame: collapsible step rail and draggable column and pane sizes. Two parts:
   1. TBFrame.model: pure functions (no DOM). They never mutate their input; each returns a new state.
      They run under Node for tests/frame_model.js.
   2. TBFrame.create: DOM part (grid variables, drag bars, keyboard, window-resize fit).
   State (view state only, never part of the design JSON):
   {version:1, rail:'open'|'collapsed', widths:{rail,inspector,views}, weights:{trianglePane,meridionalPane,anglePane,thicknessPane}}
   A null width means the responsive default of the page. A weight is the relative flex-grow of a pane (default 1);
   the pane of the current step keeps its emphasis as a multiplier on top of the weight. */
(function(root){'use strict';
const VERSION=1,DOCK_MIN=320,RAIL_DEFAULT=184,RAIL_COLLAPSED=44,EMPHASIS=1.45,W_MIN=.2,W_MAX=5;
const LIMITS={rail:[150,360],inspector:[220,600],views:[280,1000]};
const COLUMNS=['rail','inspector','views'];
const PANES=['trianglePane','meridionalPane','anglePane','thicknessPane'];
const PANE_NAMES={triangles:'trianglePane',meridional:'meridionalPane',angle:'anglePane',thickness:'thicknessPane'};
const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const num=x=>typeof x==='number'&&Number.isFinite(x);
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const clone=x=>JSON.parse(JSON.stringify(x));
const inRange=(v,lo,hi)=>num(v)&&v>=lo&&v<=hi;

function defaults(){
 const weights={};for(const id of PANES)weights[id]=1;
 return{version:VERSION,rail:'open',widths:{rail:null,inspector:null,views:null},weights};
}

// Repair stored data: every bad field returns to its default; the rest is kept.
function normalize(stored){
 let s=stored;if(typeof s==='string'){try{s=JSON.parse(s)}catch(e){return defaults()}}
 const out=defaults();
 if(!isObj(s)||s.version!==VERSION)return out;
 if(s.rail==='open'||s.rail==='collapsed')out.rail=s.rail;
 if(isObj(s.widths))for(const k of COLUMNS)if(inRange(s.widths[k],...LIMITS[k]))out.widths[k]=Math.round(s.widths[k]);
 if(isObj(s.weights))for(const id of PANES)if(inRange(s.weights[id],W_MIN,W_MAX))out.weights[id]=s.weights[id];
 return out;
}

function setRail(state,mode){const s=clone(state);s.rail=mode==='collapsed'?'collapsed':'open';return s}
// One column width in px (clamped to its limits) or null for the default.
function setWidth(state,key,px){
 if(!COLUMNS.includes(key))throw Error('Unknown column '+key);
 const s=clone(state);s.widths[key]=px===null||!num(px)?null:Math.round(clamp(px,...LIMITS[key]));return s;
}
// Weights by pane id; each is clamped to W_MIN..W_MAX.
function setWeights(state,weights){
 const s=clone(state);for(const id of PANES)if(id in weights&&num(weights[id]))s.weights[id]=clamp(weights[id],W_MIN,W_MAX);return s;
}
// Move the border between panes a (above) and b (below) so that a gets share f of their joint size.
// mult holds the emphasis multiplier of each pane; the pair keeps its joint effective grow, so the other panes do not move.
function resizePanes(state,a,b,f,mult={}){
 const ma=mult[a]||1,mb=mult[b]||1,wa=state.weights[a],wb=state.weights[b],G=wa*ma+wb*mb;
 const lo=Math.max(W_MIN*ma/G,1-W_MAX*mb/G),hi=Math.min(W_MAX*ma/G,1-W_MIN*mb/G);
 if(lo>hi)return clone(state);
 const share=clamp(f,lo,hi),s=clone(state);s.weights[a]=share*G/ma;s.weights[b]=(1-share)*G/mb;return s;
}
// The share of pane a in the pair (a, b), as resizePanes reads it.
function share(state,a,b,mult={}){const ga=state.weights[a]*(mult[a]||1),gb=state.weights[b]*(mult[b]||1);return ga/(ga+gb)}
// Apply a frame_set request (reset first, then the named fields). The command route checks the request against the
// frame_set schema in web/commands.json before this runs; tests/frame_model.js keeps that schema equal to these limits.
function apply(state,patch){
 let s=patch.reset?defaults():clone(state);
 if(patch.rail)s=setRail(s,patch.rail);
 for(const k of Object.keys(patch.widths||{}))s=setWidth(s,k,patch.widths[k]);
 for(const k of Object.keys(patch.weights||{}))s=setWeights(s,{[PANE_NAMES[k]]:patch.weights[k]});
 return s;
}

// Column widths in px for a window of totalWidth px. The dock keeps at least DOCK_MIN px; when the columns do not fit,
// each one gives up its share above its own minimum in the same proportion. The stored state is not changed.
function fit(state,totalWidth){
 const collapsed=state.rail==='collapsed',w=state.widths;
 const want={
  rail:collapsed?RAIL_COLLAPSED:clamp(w.rail===null?RAIL_DEFAULT:w.rail,...LIMITS.rail),
  inspector:clamp(w.inspector===null?Math.max(220,.16*totalWidth):w.inspector,...LIMITS.inspector),
  views:clamp(w.views===null?Math.max(330,.24*totalWidth):w.views,...LIMITS.views)};
 const min={rail:collapsed?RAIL_COLLAPSED:LIMITS.rail[0],inspector:LIMITS.inspector[0],views:LIMITS.views[0]};
 const sumWant=COLUMNS.reduce((t,k)=>t+want[k],0),sumMin=COLUMNS.reduce((t,k)=>t+min[k],0);
 const room=Math.max(totalWidth-DOCK_MIN,sumMin);
 const k=sumWant<=room?1:(room-sumMin)/(sumWant-sumMin);
 const out={};for(const c of COLUMNS)out[c]=Math.round(min[c]+(want[c]-min[c])*k);
 out.dock=Math.max(0,Math.round(totalWidth)-out.rail-out.inspector-out.views);
 return out;
}

const model={VERSION,DOCK_MIN,RAIL_DEFAULT,RAIL_COLLAPSED,EMPHASIS,W_MIN,W_MAX,LIMITS,COLUMNS,PANES,PANE_NAMES,
 defaults,normalize,setRail,setWidth,setWeights,resizePanes,share,apply,fit};

/* ---------------- DOM part ----------------
   Column widths reach the page grid as CSS variables on <body> (--col-rail, --col-insp, --col-views), always from fit(),
   so the dock keeps its minimum from the first paint on. Pane weights are the CSS variable --w of each pane, and the
   emphasis of the current step's pane is --emph on the stack. Column bars sit in the grid cell of the column they end;
   pane bars sit between visible panes. */
function create(options={}){
 const win=window,doc=document,key=options.storageKey,body=doc.body;
 const $=id=>doc.getElementById(id);
 const rail=$('rail'),insp=$('inspectorPanel'),stack=$('fourviews'),frame=$('auxPane'),toggle=$('railToggle');
 const columnEl={rail,inspector:insp,views:stack},cssVar={rail:'--col-rail',inspector:'--col-insp',views:'--col-views'};
 const panes=PANES.map($);
 let state=defaults();
 if(key)try{state=normalize(win.localStorage.getItem(key))}catch(e){}
 const mult=()=>{const m={};for(const p of panes)m[p.id]=p.classList.contains('on')?EMPHASIS:1;return m};
 const visiblePanes=()=>stack.classList.contains('maximized')?[]:panes.filter(p=>win.getComputedStyle(p).display!=='none');
 const px=el=>Math.round(el.getBoundingClientRect().width);

 function applyColumns(s){
  const f=fit(s,body.clientWidth||win.innerWidth);for(const k of COLUMNS)body.style.setProperty(cssVar[k],f[k]+'px');
  const collapsed=s.rail==='collapsed';
  rail.classList.toggle('collapsed',collapsed);
  if(toggle){
   toggle.setAttribute('aria-expanded',String(!collapsed));toggle.setAttribute('aria-controls','rail');
   toggle.title=collapsed?'Expand the step list':'Collapse the step list';toggle.setAttribute('aria-label',toggle.title);
   toggle.textContent=collapsed?'\u00BB':'\u00AB';
   toggle.dataset.args=JSON.stringify({rail:collapsed?'open':'collapsed'});
  }
  colBars.rail.hidden=collapsed;
  for(const k of COLUMNS)colBars[k].setAttribute('aria-valuenow',px(columnEl[k]));
 }
 function applyWeights(s){
  for(const p of panes)p.style.setProperty('--w',String(s.weights[p.id]));
  const m=mult();for(const bar of stack.querySelectorAll('.fbar-row'))bar.setAttribute('aria-valuenow',Math.round(100*share(s,bar.dataset.a,bar.dataset.b,m)));
 }
 function applyAll(){applyColumns(state);applyWeights(state)}
 function commit(next){
  state=next;if(key)try{win.localStorage.setItem(key,JSON.stringify(state))}catch(e){}
  applyAll();
 }
 function el(tag,cls,attrs={}){const e=doc.createElement(tag);e.className=cls;for(const k in attrs)e.setAttribute(k,attrs[k]);return e}

 // Pointer drag with live update; commit on release, restore on cancel.
 function drag(bar,onDown,onMove,onUp){
  let live=null;
  bar.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();bar.setPointerCapture(e.pointerId);bar.classList.add('drag');live={ctx:onDown(e),next:null}});
  bar.addEventListener('pointermove',e=>{if(!live)return;live.next=onMove(live.ctx,e)||live.next});
  const end=keep=>{if(!live)return;const l=live;live=null;bar.classList.remove('drag');onUp(l.next,keep)};
  bar.addEventListener('pointerup',()=>end(true));bar.addEventListener('pointercancel',()=>end(false));
 }

 // Column bars: one per column border, in the grid cell of the column they end.
 const colBars={};
 COLUMNS.forEach((k,i)=>{
  const label={rail:'Resize the step list',inspector:'Resize the inspector',views:'Resize the four views'}[k];
  const bar=el('div','fbar fbar-col',{role:'separator',tabindex:'0','aria-orientation':'vertical','aria-label':label,'aria-valuemin':LIMITS[k][0],'aria-valuemax':LIMITS[k][1],'data-col':k});
  bar.style.gridColumn=String(i+1);colBars[k]=bar;body.appendChild(bar);
  drag(bar,e=>{const r=columnEl[k].getBoundingClientRect();return{left:r.left,grab:e.clientX-r.right}},
   (c,e)=>{const next=setWidth(state,k,e.clientX-c.grab-c.left);applyColumns(next);return next},
   (next,keep)=>{if(keep&&next)commit(next);else applyColumns(state)});
  bar.addEventListener('keydown',e=>{
   const d={ArrowLeft:-16,ArrowRight:16}[e.key];if(d===undefined)return;e.preventDefault();commit(setWidth(state,k,px(columnEl[k])+d));
  });
  bar.addEventListener('dblclick',()=>commit(setWidth(state,k,null)));
 });

 // Pane bars: rebuilt when the set of visible panes changes (step change, sides mode, maximized view).
 let signature='';
 function paneBars(){
  const vis=visiblePanes(),sig=vis.map(p=>p.id).join();
  if(sig===signature)return;signature=sig;
  for(const b of stack.querySelectorAll('.fbar-row'))b.remove();
  for(let i=0;i<vis.length-1;i++){
   const a=vis[i].id,b=vis[i+1].id;
   const bar=el('div','fbar fbar-row',{role:'separator',tabindex:'0','aria-orientation':'horizontal','aria-label':'Resize the views above and below','aria-valuemin':Math.round(W_MIN*100),'aria-valuemax':Math.round(W_MAX*100)});
   bar.dataset.a=a;bar.dataset.b=b;vis[i].after(bar);
   drag(bar,e=>{const ra=$(a).getBoundingClientRect(),rb=$(b).getBoundingClientRect();return{top:ra.top,total:ra.height+rb.height,grab:e.clientY-ra.bottom,m:mult()}},
    (c,e)=>{const next=resizePanes(state,a,b,(e.clientY-c.grab-c.top)/c.total,c.m);applyWeights(next);return next},
    (next,keep)=>{if(keep&&next)commit(next);else applyWeights(state)});
   bar.addEventListener('keydown',e=>{
    const d={ArrowUp:-.05,ArrowDown:.05}[e.key];if(d===undefined)return;e.preventDefault();
    const m=mult();commit(resizePanes(state,a,b,share(state,a,b,m)+d,m));
   });
   bar.addEventListener('dblclick',()=>commit(setWeights(state,{[a]:1,[b]:1})));
  }
 }
 // A class change in the stack can change the visible panes and the emphasis, so the bars and their values follow.
 const watch=new win.MutationObserver(list=>{if(list.some(r=>r.target===stack||r.target.parentNode===stack)){paneBars();applyWeights(state)}});
 watch.observe(stack,{attributes:true,attributeFilter:['class'],subtree:true});

 win.addEventListener('resize',()=>applyColumns(state));
 stack.style.setProperty('--emph',String(EMPHASIS));paneBars();applyAll();

 const api={
  state:()=>clone(state),
  set(patch){commit(apply(state,patch))},
  // Measured sizes: the four columns in px and the visible panes' heights in px.
  measure(){
   const columns={rail:px(rail),inspector:px(insp),views:px(stack),dock:px(frame)},heights={};
   for(const p of visiblePanes())heights[p.id]=Math.round(p.getBoundingClientRect().height);
   return{columns,panes:heights};
  },
 };
 return api;
}

root.TBFrame={model,create};
if(typeof module!=='undefined')module.exports=root.TBFrame;
})(typeof window!=='undefined'?window:globalThis);
