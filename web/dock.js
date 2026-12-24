/* Dockable panel frame. Two parts:
   1. TBDock.model: pure layout functions (no DOM). They never mutate their input; each returns a new layout.
      They run under Node for tests/dock_model.js.
   2. TBDock.create: DOM renderer (tabs, split bars, pointer drag with drop-zone overlay, keyboard, menu).
   Layout (view state only, never part of the design JSON):
   {version:1, root:<node>, closed:[ids]}
   node = {type:'tabs', panels:[1+ ids], active:id} | {type:'split', dir:'row'|'col', ratio:0.15..0.85, a:node, b:node}
   Each known id appears exactly once, in the tree or in closed. At most 4 splits. Split paths: '' = root, then 'a'/'b' per level. */
(function(root){'use strict';
const VERSION=1,MIN=0.15,MAX=0.85,MAX_SPLITS=4,ZONES=['left','right','top','bottom','center'];
const DEFAULT_PANELS=['3d','b2b','te_detail','contour','graph','table'];
const clone=x=>JSON.parse(JSON.stringify(x));
const clamp=r=>Math.min(MAX,Math.max(MIN,r));
const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
function fail(msg){const e=Error(msg);e.code='dock_invalid';throw e}

function defaultLayout(ids=DEFAULT_PANELS){return{version:VERSION,root:{type:'tabs',panels:[...ids],active:ids[0]},closed:[]}}
function walk(node,fn,path=''){if(!node)return;fn(node,path);if(node.type==='split'){walk(node.a,fn,path+'a');walk(node.b,fn,path+'b')}}
function groups(L){const out=[];walk(L.root,(n,p)=>{if(n.type==='tabs')out.push({path:p,panels:[...n.panels],active:n.active})});return out}
function splits(L){const out=[];walk(L.root,(n,p)=>{if(n.type==='split')out.push({path:p,dir:n.dir,ratio:n.ratio})});return out}
function openPanels(L){return groups(L).flatMap(g=>g.panels)}
function visible(L){return groups(L).map(g=>g.active)}
function nodeAt(L,path){let n=L.root;for(const c of path){if(!n||n.type!=='split')return null;n=n[c]}return n||null}
function groupOf(rootNode,id){let found=null;walk(rootNode,n=>{if(n.type==='tabs'&&n.panels.includes(id))found=n});return found}
function countSplits(node){let k=0;walk(node,n=>{if(n.type==='split')k++});return k}
// Replace one node object by another; returns the new root.
function replace(node,old,neu){if(node===old)return neu;if(node.type==='split'){node.a=replace(node.a,old,neu);node.b=replace(node.b,old,neu)}return node}
// Collapse empty tabs nodes into their sibling and keep each active id valid.
function prune(node){
 if(!node)return null;
 if(node.type==='tabs'){if(!node.panels.length)return null;if(!node.panels.includes(node.active))node.active=node.panels[0];return node}
 node.a=prune(node.a);node.b=prune(node.b);if(!node.a)return node.b;if(!node.b)return node.a;return node;
}
function finish(L,ids){const open=new Set(openPanels(L));L.closed=ids.filter(id=>!open.has(id));return L}
function known(ids,id){if(!ids.includes(id))fail('Unknown panel: '+id)}
function idsOf(L){return[...openPanels(L),...L.closed]}

// Strict check used by view_layout_set: report problems, never repair.
function validate(input,ids=DEFAULT_PANELS){
 const errors=[],seen=new Set();
 if(!isObj(input))return{ok:false,errors:['layout must be an object']};
 if(input.version!==VERSION)errors.push('version must be '+VERSION);
 const check=(n,p)=>{
  if(!isObj(n)){errors.push('node '+(p||'root')+' must be an object');return}
  if(n.type==='tabs'){
   if(!Array.isArray(n.panels)||!n.panels.length){errors.push('tabs '+(p||'root')+' needs 1+ panels');return}
   for(const id of n.panels){if(!ids.includes(id))errors.push('unknown panel '+id);else if(seen.has(id))errors.push('duplicate panel '+id);seen.add(id)}
   if(!n.panels.includes(n.active))errors.push('active of tabs '+(p||'root')+' is not one of its panels');
  }else if(n.type==='split'){
   if(n.dir!=='row'&&n.dir!=='col')errors.push('split '+(p||'root')+' dir must be row or col');
   if(typeof n.ratio!=='number'||!(n.ratio>=MIN&&n.ratio<=MAX))errors.push('split '+(p||'root')+' ratio must be '+MIN+'..'+MAX);
   check(n.a,p+'a');check(n.b,p+'b');
  }else errors.push('node '+(p||'root')+' type must be tabs or split');
 };
 check(input.root,'');
 if(isObj(input.root)&&countSplits(input.root)>MAX_SPLITS)errors.push('at most '+MAX_SPLITS+' splits');
 if(!Array.isArray(input.closed))errors.push('closed must be an array');
 else for(const id of input.closed){if(!ids.includes(id))errors.push('unknown closed panel '+id);else if(seen.has(id))errors.push('panel '+id+' appears twice');seen.add(id)}
 for(const id of ids)if(!seen.has(id))errors.push('panel '+id+' is missing');
 return{ok:!errors.length,errors};
}

// Lenient load: always returns a valid layout. Used for stored layouts.
function repair(input,ids=DEFAULT_PANELS){
 if(typeof input==='string'){try{input=JSON.parse(input)}catch(e){return defaultLayout(ids)}}
 if(!isObj(input)||input.version!==VERSION)return defaultLayout(ids);
 const seen=new Set();
 const fix=n=>{
  if(!isObj(n))return null;
  if(n.type==='tabs'){
   const panels=(Array.isArray(n.panels)?n.panels:[]).filter(id=>typeof id==='string'&&ids.includes(id)&&!seen.has(id));
   panels.forEach(id=>seen.add(id));if(!panels.length)return null;
   return{type:'tabs',panels,active:panels.includes(n.active)?n.active:panels[0]};
  }
  if(n.type!=='split')return null;
  const a=fix(n.a),b=fix(n.b);if(!a)return b;if(!b)return a;
  return{type:'split',dir:n.dir==='col'?'col':'row',ratio:Number.isFinite(n.ratio)?clamp(n.ratio):0.5,a,b};
 };
 let r=fix(input.root);
 // Too many splits: merge a split whose children are both tabs, until the limit holds.
 while(r&&countSplits(r)>MAX_SPLITS){let target=null;walk(r,n=>{if(!target&&n.type==='split'&&n.a.type==='tabs'&&n.b.type==='tabs')target=n});
  r=replace(r,target,{type:'tabs',panels:[...target.a.panels,...target.b.panels],active:target.a.active})}
 // The frame never becomes empty.
 if(!r)r={type:'tabs',panels:[ids[0]],active:ids[0]};
 return finish({version:VERSION,root:r,closed:[]},ids);
}

function activate(L,id){
 const ids=idsOf(L);known(ids,id);if(L.closed.includes(id))return open(L,id);
 const t=clone(L);groupOf(t.root,id).active=id;return t;
}
// Reopen a closed panel as a tab of the group that holds `target` (default: first group). Open panels are only activated.
function open(L,id,target){
 const ids=idsOf(L);known(ids,id);if(!L.closed.includes(id))return activate(L,id);
 return dock(L,id,target||groups(L)[0].panels[0],'center');
}
// Close a panel. The last open panel is never closed: the same layout object is returned.
function close(L,id){
 const ids=idsOf(L);known(ids,id);if(L.closed.includes(id)||openPanels(L).length<2)return L;
 const t=clone(L),g=groupOf(t.root,id);g.panels=g.panels.filter(x=>x!==id);t.root=prune(t.root);return finish(t,ids);
}
// Move `panel` (open or closed) next to the group that holds `target`. zone center inserts as a tab at `index` (default end);
// an edge zone splits that group. Docking a group's only panel onto its own edge is a no-op (same object returned).
function dock(L,panel,target,zone,index){
 const ids=idsOf(L);known(ids,panel);known(ids,target);if(!ZONES.includes(zone))fail('zone must be one of '+ZONES.join(', '));
 if(L.closed.includes(target))fail('Target panel is closed: '+target);
 const t=clone(L),tg=groupOf(t.root,target),from=groupOf(t.root,panel);
 let oldIndex=-1;if(from){oldIndex=from.panels.indexOf(panel);from.panels=from.panels.filter(x=>x!==panel)}
 if(!tg.panels.length)return L;
 t.root=prune(t.root);
 if(zone==='center'){
  let i=Number.isInteger(index)?index:tg.panels.length;if(from===tg&&oldIndex>=0&&oldIndex<i)i--;
  i=Math.max(0,Math.min(tg.panels.length,i));tg.panels.splice(i,0,panel);tg.active=panel;
 }else{
  if(countSplits(t.root)>=MAX_SPLITS)fail('At most '+MAX_SPLITS+' splits');
  const fresh={type:'tabs',panels:[panel],active:panel},first=zone==='left'||zone==='top';
  t.root=replace(t.root,tg,{type:'split',dir:zone==='left'||zone==='right'?'row':'col',ratio:0.5,a:first?fresh:tg,b:first?tg:fresh});
 }
 return finish(t,ids);
}
function resize(L,path,ratio){
 const t=clone(L),n=nodeAt(t,path);if(!n||n.type!=='split')fail('No split at path "'+path+'"');
 if(!Number.isFinite(ratio))fail('ratio must be a number');n.ratio=clamp(ratio);return t;
}
const reset=ids=>defaultLayout(ids);
const serialize=L=>JSON.stringify(L);
const parse=(text,ids)=>repair(text,ids);

const model={VERSION,MIN,MAX,MAX_SPLITS,ZONES,DEFAULT_PANELS,defaultLayout,validate,repair,activate,open,close,dock,resize,reset,
 serialize,parse,groups,splits,openPanels,visible,nodeAt,splitCount:L=>countSplits(L.root)};

/* ---------------- DOM part ----------------
   Tabs, close buttons and menu items carry data-cmd/data-args that name registry commands (view_open, view_close)
   for command coverage; their own click listeners stop propagation so the page's delegated handler does not run them twice. */
const CSS=`.dock{display:flex;min-width:0;min-height:0;overflow:hidden}
.dock-split{display:flex;flex:1 1 0;min-width:0;min-height:0}.dock-split[data-dir=col]{flex-direction:column}
.dock-split>.dock-cell{display:flex;min-width:0;min-height:0;overflow:hidden}
.dock-bar{flex:0 0 5px;background:var(--line);cursor:col-resize;touch-action:none}.dock-split[data-dir=col]>.dock-bar{cursor:row-resize}
.dock-bar:hover,.dock-bar:focus-visible{background:var(--accent);outline:none}
.dock-group{display:flex;flex-direction:column;flex:1 1 0;min-width:0;min-height:0;background:var(--panel)}
.dock-strip{display:flex;align-items:stretch;gap:1px;background:var(--chrome);border-bottom:1px solid var(--line);min-height:26px;overflow-x:auto;overflow-y:hidden}
.dock-tab{display:flex;align-items:center;border:0;background:transparent;color:var(--muted);font:12px Arial,Helvetica,sans-serif;padding:0 4px 0 10px;white-space:nowrap;cursor:pointer;touch-action:none;user-select:none}
.dock-tab[aria-selected=true]{background:var(--panel);color:var(--ink);box-shadow:inset 0 2px 0 var(--accent)}
.dock-tab:focus-visible,.dock-x:focus-visible,.dock-add:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.dock-x,.dock-add{border:0;background:transparent;color:inherit;font:14px Arial,Helvetica,sans-serif;padding:0 6px;cursor:pointer}
.dock-add{margin-left:auto;color:var(--muted)}
.dock-body{position:relative;flex:1 1 0;min-height:0;overflow:hidden}.dock-panel{position:absolute;inset:0;overflow:hidden}
.dock-drop{position:fixed;pointer-events:none;background:color-mix(in srgb,var(--accent) 25%,transparent);border:2px solid var(--accent);z-index:1000;display:none}
.dock-menu{position:fixed;z-index:1001;display:flex;flex-direction:column;min-width:170px;padding:4px 0;background:var(--panel);color:var(--ink);border:1px solid var(--line);box-shadow:0 4px 14px rgba(0,0,40,.25)}
.dock-menu button{border:0;background:transparent;color:inherit;text-align:left;font:12px Arial,Helvetica,sans-serif;padding:6px 12px;cursor:pointer}
.dock-menu button:hover,.dock-menu button:focus{background:var(--chrome);outline:none}
.dock-menu hr{border:0;border-top:1px solid var(--line);margin:3px 0;width:100%}`;

/* create(container, options) -> controller.
   options.panels: [{id,title}] in default order. options.mount(id, el): called once per panel; may return
   {activate(), deactivate(), resize(w,h), fit()}. options.onChange(layout): after each layout change.
   The host gives the container its size (the dock fills it with flex children).
   options.onReset(): runs the + menu's Reset layout item (default: reset to the default layout).
   options.storageKey: localStorage key (default 'turboblade.ui.layout.v1'; null disables storage). options.layout: initial layout. */
function create(container,options={}){
 const doc=container.ownerDocument,win=doc.defaultView,panels=options.panels||DEFAULT_PANELS.map(id=>({id,title:id}));
 const ids=panels.map(p=>p.id),title=id=>(panels.find(p=>p.id===id)||{}).title||id,key=options.storageKey===undefined?'turboblade.ui.layout.v1':options.storageKey;
 if(!doc.getElementById('tb-dock-style')){const s=doc.createElement('style');s.id='tb-dock-style';s.textContent=CSS;doc.head.appendChild(s)}
 let stored=null;if(key)try{stored=win.localStorage.getItem(key)}catch(e){}
 let layout=repair(options.layout||stored||defaultLayout(ids),ids),shown=new Set(),menu=null,drag=null;
 container.classList.add('dock');
 const els={},handles={},sizes={};
 const ro=typeof win.ResizeObserver==='function'?new win.ResizeObserver(entries=>{for(const en of entries){const id=en.target.dataset.panel,w=Math.round(en.contentRect.width),h=Math.round(en.contentRect.height);
  if(!shown.has(id)||!w||!h||(sizes[id]&&sizes[id][0]===w&&sizes[id][1]===h))continue;sizes[id]=[w,h];handles[id]?.resize?.(w,h)}}):null;
 for(const id of ids){const el=doc.createElement('div');el.className='dock-panel';el.dataset.panel=id;el.setAttribute('role','tabpanel');el.id='dock-panel-'+id;els[id]=el;
  handles[id]=(options.mount&&options.mount(id,el))||{};if(ro)ro.observe(el)}
 const overlay=doc.createElement('div');overlay.className='dock-drop';doc.body.appendChild(overlay);

 function commit(next,focus){
  if(next===layout)return false;layout=next;if(key)try{win.localStorage.setItem(key,serialize(layout))}catch(e){}
  render(focus);options.onChange?.(clone(layout));return true;
 }
 function el(tag,cls,attrs={}){const e=doc.createElement(tag);if(cls)e.className=cls;for(const k in attrs)e.setAttribute(k,attrs[k]);return e}
 function build(node,path){
  if(node.type==='split'){
   const box=el('div','dock-split',{'data-dir':node.dir,'data-path':path}),a=el('div','dock-cell'),b=el('div','dock-cell');
   a.style.flex=node.ratio+' 1 0';b.style.flex=(1-node.ratio)+' 1 0';a.appendChild(build(node.a,path+'a'));b.appendChild(build(node.b,path+'b'));
   const bar=el('div','dock-bar',{role:'separator',tabindex:'0','data-path':path,'aria-orientation':node.dir==='row'?'vertical':'horizontal',
    'aria-valuemin':MIN*100,'aria-valuemax':MAX*100,'aria-valuenow':Math.round(node.ratio*100),'aria-label':'Resize panels'});
   bindBar(bar,box,a,b,path,node.dir);box.append(a,bar,b);return box;
  }
  const g=el('div','dock-group',{'data-path':path}),strip=el('div','dock-strip',{role:'tablist'}),body=el('div','dock-body');
  const single=openPanels(layout).length<2; // the last open panel cannot be closed, so its tab has no close mark
  for(const id of node.panels){
   const on=id===node.active,tab=el('div','dock-tab',{role:'tab','data-panel':id,'data-cmd':'view_open','data-args':JSON.stringify({view:id}),'aria-selected':on,'aria-controls':'dock-panel-'+id,tabindex:on?'0':'-1'});
   tab.append(title(id));const x=el('button','dock-x',{type:'button',tabindex:'-1','data-cmd':'view_close','data-args':JSON.stringify({panel:id}),'data-panel':id,'aria-label':'Close '+title(id),title:'Close'});x.textContent='×';
   x.addEventListener('click',e=>{e.stopPropagation();api.close(id)});if(!single)tab.appendChild(x);bindTab(tab,id);strip.appendChild(tab);
   els[id].style.display=on?'':'none';body.appendChild(els[id]);
  }
  // The + menu lists the closed panels and always ends with Reset layout.
  {const add=el('button','dock-add',{type:'button','aria-label':'Open a panel or reset the layout',title:'Open panel or reset layout'});add.textContent='+';
   add.addEventListener('click',e=>{e.stopPropagation();const items=layout.closed.map(id=>[title(id),()=>api.reveal(id,node.active),{'data-cmd':'view_open','data-args':JSON.stringify({view:id}),'data-panel':id}]);
    if(items.length)items.push(null);items.push(['Reset layout',()=>options.onReset?options.onReset():api.reset(),{'data-cmd':'dock_reset','data-args':'{}','data-menu':'reset'}]);openMenu(add,items)});strip.appendChild(add)}
  g.append(strip,body);return g;
 }
 function render(focus){
  const active=doc.activeElement,want=focus||(container.contains(active)?(active.dataset.panel?{tab:active.dataset.panel}:active.dataset.path!==undefined?{bar:active.dataset.path}:null):null);
  closeMenu();for(const id of ids)if(layout.closed.includes(id)&&els[id].parentNode)els[id].remove();
  container.replaceChildren(build(layout.root,''));
  const now=new Set(visible(layout));
  for(const id of ids){if(now.has(id)&&!shown.has(id)){delete sizes[id];handles[id].activate?.()}else if(!now.has(id)&&shown.has(id))handles[id].deactivate?.()}
  shown=now;
  if(want){const t=want.tab?container.querySelector('.dock-tab[data-panel="'+want.tab+'"]'):container.querySelector('.dock-bar[data-path="'+want.bar+'"]');if(t)t.focus()}
 }
 function bindBar(bar,box,a,b,path,dir){
  const set=r=>{a.style.flex=r+' 1 0';b.style.flex=(1-r)+' 1 0';bar.setAttribute('aria-valuenow',Math.round(r*100))};
  const ratioAt=e=>{const r=box.getBoundingClientRect();return clamp(dir==='row'?(e.clientX-r.left)/r.width:(e.clientY-r.top)/r.height)};
  let live=null;
  bar.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();bar.setPointerCapture(e.pointerId);live=nodeAt(layout,path).ratio});
  bar.addEventListener('pointermove',e=>{if(live===null)return;live=ratioAt(e);set(live)});
  const end=keep=>{if(live===null)return;const r=live;live=null;if(keep)commit(resize(layout,path,r),{bar:path});else set(nodeAt(layout,path).ratio)};
  bar.addEventListener('pointerup',()=>end(true));bar.addEventListener('pointercancel',()=>end(false));
  bar.addEventListener('keydown',e=>{const r=nodeAt(layout,path).ratio,step={ArrowLeft:-.05,ArrowUp:-.05,ArrowRight:.05,ArrowDown:.05}[e.key];
   let v=step!==undefined?r+step:e.key==='Home'?MIN:e.key==='End'?MAX:null;if(v===null)return;e.preventDefault();commit(resize(layout,path,v),{bar:path})});
 }
 function tabMenu(tab,id){
  const g=groups(layout),mine=g.find(x=>x.panels.includes(id)),items=[];
  for(const [label,zone] of [['Split left','left'],['Split right','right'],['Split up','top'],['Split down','bottom']])items.push([label,()=>split(id,zone)]);
  const others=g.filter(x=>x!==mine);if(others.length){items.push(null);for(const o of others)items.push(['Move to group: '+title(o.active),()=>tryDock(id,o.active,'center')])}
  items.push(null,['Close',()=>api.close(id),{'data-cmd':'view_close','data-args':JSON.stringify({panel:id}),'data-panel':id}]);openMenu(tab,items);
 }
 // Split a tab out of its own group toward `zone`; needs another panel left in the group.
 function split(id,zone){const g=groups(layout).find(x=>x.panels.includes(id)),other=g&&g.panels.find(x=>x!==id);if(other)tryDock(id,other,zone,undefined,{tab:id})}
 function tryDock(...args){const f=args[4]||{tab:args[0]};try{return commit(dock(layout,args[0],args[1],args[2],args[3]),f)}catch(e){if(e.code==='dock_invalid'){console.warn(e.message);return false}throw e}}
 function bindTab(tab,id){
  tab.addEventListener('click',e=>{e.stopPropagation();if(drag&&drag.done)return;commit(activate(layout,id),{tab:id})});
  tab.addEventListener('contextmenu',e=>{e.preventDefault();tabMenu(tab,id)});
  tab.addEventListener('keydown',e=>{
   const strip=[...tab.parentNode.querySelectorAll('.dock-tab')],i=strip.indexOf(tab);
   if(e.altKey&&e.shiftKey&&e.key.startsWith('Arrow')){e.preventDefault();split(id,{ArrowLeft:'left',ArrowRight:'right',ArrowUp:'top',ArrowDown:'bottom'}[e.key]);return}
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const n=strip[(i+(e.key==='ArrowRight'?1:-1)+strip.length)%strip.length];strip.forEach(t=>t.tabIndex=-1);n.tabIndex=0;n.focus()}
   else if(e.key==='Enter'||e.key===' '){e.preventDefault();commit(activate(layout,id),{tab:id})}
   else if(e.key==='Delete'){e.preventDefault();api.close(id)}
   else if((e.shiftKey&&e.key==='F10')||e.key==='ContextMenu'){e.preventDefault();tabMenu(tab,id)}
  });
  tab.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('.dock-x'))return;drag={id,pid:e.pointerId,x:e.clientX,y:e.clientY,on:false,done:false,drop:null};tab.setPointerCapture(e.pointerId)});
  tab.addEventListener('pointermove',e=>{if(!drag||drag.pid!==e.pointerId)return;if(!drag.on&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;drag.on=true;drag.drop=hit(e.clientX,e.clientY)});
  tab.addEventListener('pointerup',e=>{if(!drag||drag.pid!==e.pointerId)return;const d=drag;endDrag();if(d.on){d.done=true;drag=d;win.setTimeout(()=>{if(drag===d)drag=null},0);if(d.drop)tryDock(d.id,d.drop.target,d.drop.zone,d.drop.index)}});
  tab.addEventListener('pointercancel',endDrag);
 }
 function endDrag(){drag=null;overlay.style.display='none'}
 // Find the drop target under the pointer and draw the overlay.
 function hit(x,y){
  const under=doc.elementFromPoint(x,y),g=under&&under.closest&&under.closest('.dock-group');
  if(!g||!container.contains(g)){overlay.style.display='none';return null}
  const node=nodeAt(layout,g.dataset.path),strip=g.querySelector('.dock-strip'),body=g.querySelector('.dock-body'),show=(l,t,w,h)=>Object.assign(overlay.style,{display:'block',left:l+'px',top:t+'px',width:w+'px',height:h+'px'});
  if(strip.contains(under)){const tabs=[...strip.querySelectorAll('.dock-tab')];let index=tabs.findIndex(t=>{const r=t.getBoundingClientRect();return x<r.left+r.width/2});if(index<0)index=tabs.length;
   const r=(tabs[index]||tabs[tabs.length-1]).getBoundingClientRect(),sr=strip.getBoundingClientRect();show(index<tabs.length?r.left-2:r.right-2,sr.top,4,sr.height);return{target:node.active,zone:'center',index}}
  const r=body.getBoundingClientRect(),u=(x-r.left)/r.width,v=(y-r.top)/r.height;
  const edges=[['left',u],['right',1-u],['top',v],['bottom',1-v]].filter(e=>e[1]<.25).sort((p,q)=>p[1]-q[1]),zone=edges.length?edges[0][0]:'center';
  const box={left:[r.left,r.top,r.width/2,r.height],right:[r.left+r.width/2,r.top,r.width/2,r.height],top:[r.left,r.top,r.width,r.height/2],bottom:[r.left,r.top+r.height/2,r.width,r.height/2],center:[r.left,r.top,r.width,r.height]}[zone];
  show(...box);return{target:node.active,zone};
 }
 function openMenu(anchor,items){
  closeMenu();menu=el('div','dock-menu',{role:'menu'});const back=anchor;
  for(const it of items){if(!it){menu.appendChild(el('hr'));continue}const b=el('button','',{type:'button',role:'menuitem',tabindex:'-1',...(it[2]||{})});b.textContent=it[0];b.addEventListener('click',e=>{e.stopPropagation();closeMenu();it[1]()});menu.appendChild(b)}
  const r=anchor.getBoundingClientRect();Object.assign(menu.style,{left:r.left+'px',top:r.bottom+'px'});doc.body.appendChild(menu);
  const list=[...menu.querySelectorAll('button')];list[0]?.focus();
  menu.addEventListener('keydown',e=>{const i=list.indexOf(doc.activeElement);
   if(e.key==='Escape'){e.preventDefault();closeMenu();if(back.isConnected)back.focus()}
   else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();list[(i+(e.key==='ArrowDown'?1:-1)+list.length)%list.length].focus()}});
  win.setTimeout(()=>doc.addEventListener('pointerdown',outside,true),0);
 }
 function outside(e){if(menu&&!menu.contains(e.target))closeMenu()}
 function closeMenu(){if(menu){menu.remove();menu=null;doc.removeEventListener('pointerdown',outside,true)}}
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag&&drag.on)endDrag()});

 const api={
  layout:()=>clone(layout),
  set(L){const v=validate(L,ids);if(!v.ok){const e=Error('Invalid layout: '+v.errors.join('; '));e.code='dock_invalid';e.errors=v.errors;throw e}commit(clone(L))},
  reveal(id,target){const changed=commit(open(layout,id,target),{tab:id});if(!changed)render({tab:id});return true},
  close:id=>commit(close(layout,id)),
  dock:(panel,target,zone,index)=>commit(dock(layout,panel,target,zone,index)),
  resize:(path,ratio)=>commit(resize(layout,path,ratio)),
  reset:()=>commit(defaultLayout(ids)),
  visible:()=>visible(layout),
  element:id=>els[id],
  handle:id=>handles[id],
 };
 render();return api;
}

root.TBDock={model,create};
if(typeof module!=='undefined')module.exports=root.TBDock;
})(typeof window!=='undefined'?window:globalThis);
