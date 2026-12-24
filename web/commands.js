/* Page side of the shared command registry.
 * One entry point, TBCommands.run(id, args, {source}), serves GUI buttons (data-cmd),
 * the Ctrl+K command search, and commands forwarded by the local server
 * (GET /api/ui/events -> run -> POST /api/ui/results/{rid}).
 * Page commands run here through handlers that web/app.js registers; service commands
 * are sent to POST /api/commands/{id}. The registry data is web/commands.json,
 * inlined by build_html.py as window.TB_COMMANDS. */
(function(root){
'use strict';
const REG=root.TB_COMMANDS||{groups:[],commands:[],aliases:{}};
const byId=Object.create(null);REG.commands.forEach(c=>byId[c.id]=c);
const groupTitle=Object.create(null);REG.groups.forEach(g=>groupTitle[g.id]=g.title);
const ONLINE=root.location&&/^https?:$/.test(root.location.protocol);
const handlers=Object.create(null);
// Page commands whose feature this build does not have yet. They answer with an error
// instead of doing nothing, so a caller never mistakes a no-op for success.
const LATER={};   // id -> missing feature; empty when every registered page command has a handler
const state={stream:ONLINE?'connecting':'offline',pageId:null,lastCommand:null};
let onError=msg=>console.warn(msg),onDone=()=>{};

class CommandError extends Error{constructor(code,message){super(message);this.code=code}}
function unavailable(id,feature){let c=byId[id];return new CommandError('unavailable','Not available in this build: "'+(c?c.title:id)+'" ('+id+') needs '+feature+', which this build does not include yet.')}

// Small JSON Schema subset: type, enum, const, string/number/array/object limits,
// required, properties, additionalProperties. The server checks forwarded calls
// with a full validator as well; this keeps local calls on the same contract.
const isObj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function typeOk(t,v){return t==='object'?isObj(v):t==='array'?Array.isArray(v):t==='integer'?Number.isInteger(v):t==='number'?typeof v==='number'&&Number.isFinite(v):t==='null'?v===null:typeof v===t}
function check(s,v,path,errs){
 if(!isObj(s))return;
 if(s.enum&&!s.enum.some(x=>same(x,v))){errs.push(path+' must be one of: '+s.enum.join(', '));return}
 if('const' in s&&!same(s.const,v)){errs.push(path+' must be '+JSON.stringify(s.const));return}
 if(s.type){let ts=Array.isArray(s.type)?s.type:[s.type];if(!ts.some(t=>typeOk(t,v))){errs.push(path+' must be of type '+ts.join(' or '));return}}
 if(typeof v==='number'&&!Number.isFinite(v)){errs.push(path+' must be a finite number');return}
 if(typeof v==='string'){
  if(s.minLength!==undefined&&v.length<s.minLength)errs.push(path+' is shorter than '+s.minLength+' characters');
  if(s.maxLength!==undefined&&v.length>s.maxLength)errs.push(path+' is longer than '+s.maxLength+' characters');
  if(s.pattern&&!new RegExp(s.pattern).test(v))errs.push(path+' does not match '+s.pattern)}
 if(typeof v==='number'){
  if(s.minimum!==undefined&&v<s.minimum)errs.push(path+' must be >= '+s.minimum);
  if(s.maximum!==undefined&&v>s.maximum)errs.push(path+' must be <= '+s.maximum);
  if(s.exclusiveMinimum!==undefined&&v<=s.exclusiveMinimum)errs.push(path+' must be > '+s.exclusiveMinimum);
  if(s.exclusiveMaximum!==undefined&&v>=s.exclusiveMaximum)errs.push(path+' must be < '+s.exclusiveMaximum)}
 if(Array.isArray(v)){
  if(s.minItems!==undefined&&v.length<s.minItems)errs.push(path+' needs at least '+s.minItems+' items');
  if(s.maxItems!==undefined&&v.length>s.maxItems)errs.push(path+' allows at most '+s.maxItems+' items');
  if(isObj(s.items))v.forEach((x,i)=>check(s.items,x,path+'/'+i,errs))}
 if(isObj(v)){
  let keys=Object.keys(v),props=s.properties||{};
  if(s.minProperties!==undefined&&keys.length<s.minProperties)errs.push(path+' needs at least '+s.minProperties+' of: '+Object.keys(props).join(', '));
  if(s.maxProperties!==undefined&&keys.length>s.maxProperties)errs.push(path+' allows at most '+s.maxProperties+' of: '+Object.keys(props).join(', '));
  (s.required||[]).forEach(k=>{if(!(k in v))errs.push(path+' needs property "'+k+'"')});
  for(let k of keys){if(Object.prototype.hasOwnProperty.call(props,k))check(props[k],v[k],path+'/'+k,errs);
   else if(s.additionalProperties===false)errs.push(path+' has unknown property "'+k+'"');
   else if(isObj(s.additionalProperties))check(s.additionalProperties,v[k],path+'/'+k,errs)}}
}
function validate(schema,args){let errs=[];check(schema,args,'arguments',errs);return errs}

async function callService(id,args){
 if(!ONLINE)throw new CommandError('offline','The server is not connected. "'+byId[id].title+'" ('+id+') runs in the local app; start it with python app.py and open http://127.0.0.1:8765.');
 let r=await fetch('/api/commands/'+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)}),o=null;
 try{o=await r.json()}catch(e){}
 if(!r.ok)throw new CommandError('failed',o&&typeof o.detail==='string'?o.detail:'Server error '+r.status+(o?': '+JSON.stringify(o.detail||o):''));
 return o.result;
}

// Run a command. Page handlers start synchronously inside this call (old callers such as
// TurboBladeApp.actions expect the dialog to be open when they return); the result is a Promise.
function run(id,args,opts){
 opts=opts||{};
 try{
  let c=byId[id];if(!c)throw new CommandError('unknown','Unknown command: '+id);
  if(args===undefined||args===null)args={};
  if(!isObj(args))throw new CommandError('invalid','Arguments for '+id+' must be a JSON object');
  state.lastCommand={id,source:opts.source||'api'};
  if(c.kind==='service')return callService(id,args);
  let errs=validate(c.input_schema,args);
  if(errs.length)throw new CommandError('invalid','Invalid arguments for '+id+': '+errs.join('; '));
  let h=handlers[id];
  if(LATER[id]||!h)throw unavailable(id,LATER[id]||'a page handler');
  let f=typeof h==='function'?h:h.run;
  return Promise.resolve(f(args,opts));
 }catch(e){return Promise.reject(e)}
}
// GUI form of run: errors go to the status line instead of an unhandled rejection.
function exec(id,args,source){
 return run(id,args,{source:source||'gui'}).then(r=>{let c=byId[id];if(c&&c.annotations&&c.annotations.readOnly&&source==='palette')onDone(c);return r},e=>{if(!e.shown)onError(e.message);return undefined});
}
function register(map,hooks){Object.assign(handlers,map);if(hooks&&hooks.onError)onError=hooks.onError;if(hooks&&hooks.onDone)onDone=hooks.onDone}
function alias(key){let a=REG.aliases[key];if(!a)throw new CommandError('unknown','Unknown legacy action: '+key);return{command:a.command,args:JSON.parse(JSON.stringify(a.args))}}
function legacyActions(){let out={};for(let k of Object.keys(REG.aliases)){let a=REG.aliases[k];out[k]=()=>exec(a.command,JSON.parse(JSON.stringify(a.args)),'legacy')}return out}
function available(id,args){let c=byId[id];if(!c||LATER[id])return false;if(c.kind==='service')return true;let h=handlers[id];if(!h)return false;return typeof h==='function'||!h.available||h.available(args||{})}

// One delegated handler for every element that names a command.
// data-action (old key) is still read for markup that tests or users may keep.
document.addEventListener('click',e=>{
 let el=e.target.closest('[data-cmd],[data-action]');if(!el||el.disabled)return;
 let id,args;
 try{if(el.dataset.cmd){id=el.dataset.cmd;args=el.dataset.args?JSON.parse(el.dataset.args):{}}else{let a=alias(el.dataset.action);id=a.command;args=a.args}}
 catch(err){onError(err.message);return}
 exec(id,args,'gui');
});

// Live channel: the server forwards page commands from HTTP and MCP to this page.
const MAX_RESULT=900000;   // the server refuses request bodies above 1 MB
function post(rid,body){
 let text;try{text=JSON.stringify(body)}catch(e){text=JSON.stringify({ok:false,error:'Result is not JSON: '+e.message})}
 if(text.length>MAX_RESULT)text=JSON.stringify({ok:false,error:'Result is too large to return ('+text.length+' bytes); use target "download" in the page.'});
 return fetch('/api/ui/results/'+encodeURIComponent(rid),{method:'POST',headers:{'Content-Type':'application/json'},body:text}).catch(e=>console.warn('Could not post command result',e));
}
function connect(){
 if(!ONLINE||!root.EventSource){state.stream='offline';return}
 let es=new EventSource('/api/ui/events');
 es.addEventListener('ready',e=>{state.stream='connected';try{state.pageId=JSON.parse(e.data).page_id}catch(_){}});
 es.addEventListener('command',e=>{let m;try{m=JSON.parse(e.data)}catch(_){return}
  run(m.id,m.args,{source:'remote'}).then(r=>post(m.rid,{ok:true,result:r===undefined?null:r}),err=>post(m.rid,{ok:false,error:String(err&&err.message||err).slice(0,3900)}))});
 es.onerror=()=>{state.stream=es.readyState===2?'closed':'reconnecting'};
 TB.eventSource=es;
 // Resolved registry: adds the service commands' input schemas (from the MCP tools).
 fetch('/api/commands').then(r=>r.ok?r.json():null).then(o=>{if(o&&o.commands)o.commands.forEach(c=>{let own=byId[c.id];if(own&&own.kind==='service'&&c.input_schema){own.input_schema=c.input_schema;own.annotations=c.annotations}})}).catch(()=>{});
}

// Ctrl+K command search. Entries: commands that run without arguments, plus one entry per
// value of a command's single choice argument (for example "Set theme: Dark").
const human=v=>{let s=String(v).replace(/_/g,' ');return s.charAt(0).toUpperCase()+s.slice(1)};
const LABELS={'3d':'3D view',b2b:'Blade-to-blade',te_detail:'TE cut detail',stl:'STL mesh',curves:'XYZ curves (CSV)',flow_report:'Velocity triangle report',history:'Local history JSON',top:'Axial',iso:'ISO',export_step:'Checked STEP export'};
const label=v=>LABELS[v]||human(v);
function entries(){
 let out=[];
 for(let c of REG.commands){
  if(c.id==='palette_open')continue;
  let s=c.input_schema||{type:'object'},req=s.required||[],props=s.properties||{};
  // Service schemas come from the MCP tools, so they are known only after loading the
  // resolved registry from the server; offline, service commands cannot run anyway.
  if(c.kind==='service'){if(c.input_schema&&!req.length&&!s.minProperties)out.push({c,args:{},text:c.title});continue}
  if(!req.length&&!s.minProperties)out.push({c,args:{},text:c.title});
  let p=req.length===1?req[0]:(!req.length&&s.minProperties?Object.keys(props).find(k=>props[k].enum):null),ps=p&&props[p];
  if(ps&&ps.enum)ps.enum.forEach(v=>out.push({c,args:{[p]:v},text:p==='replicas'?'Show blade sets: '+({'1':'one','2':'two',all:'all'}[v]||v):c.title+': '+label(v)}));
  else if(ps&&ps.type==='boolean')[true,false].forEach(v=>out.push({c,args:{[p]:v},text:c.title+': '+(v?'on':'off')}));
  if(c.id==='working_design_load'&&root.PRESETS)Object.entries(root.PRESETS).forEach(([k,v])=>out.push({c,args:{preset:k},text:'Load example: '+v.name}));
  if(c.id==='layer_select')out.push({c,args:{delta:-1},text:'Previous layer'},{c,args:{delta:1},text:'Next layer'});
 }
 return out.filter(e=>available(e.c.id,e.args));
}
function score(e,q){
 if(!q)return 1;
 let title=e.text.toLowerCase(),hay=[title,e.c.id.replace(/_/g,' '),(e.c.keywords||[]).join(' ').toLowerCase(),(groupTitle[e.c.group]||'').toLowerCase()].join(' | '),words=q.split(/\s+/).filter(Boolean);
 if(!words.every(w=>hay.includes(w)))return 0;
 return (title.startsWith(q)?100:0)+(title.includes(q)?50:0)+words.filter(w=>title.includes(w)).length*10+((e.c.keywords||[]).some(k=>k.toLowerCase()===q)?20:0)+1;
}
const pal={el:null,input:null,list:null,items:[],index:0,back:null};
function paletteRender(){
 let q=pal.input.value.trim().toLowerCase(),all=entries().map(e=>[score(e,q),e]).filter(x=>x[0]>0);
 if(q)all.sort((a,b)=>b[0]-a[0]||a[1].text.localeCompare(b[1].text));
 pal.items=all.slice(0,60).map(x=>x[1]);pal.index=Math.min(pal.index,Math.max(0,pal.items.length-1));
 pal.list.innerHTML='';
 pal.items.forEach((e,i)=>{let li=document.createElement('li');li.id='paletteItem'+i;li.setAttribute('role','option');li.dataset.command=e.c.id;li.dataset.index=i;
  li.setAttribute('aria-selected',i===pal.index?'true':'false');
  let t=document.createElement('span');t.className='palette-title';t.textContent=e.text;li.append(t);
  let m=document.createElement('span');m.className='palette-meta';m.textContent=(e.c.shortcut&&!Object.keys(e.args).length?e.c.shortcut+'  ':'')+(groupTitle[e.c.group]||e.c.group);li.append(m);
  li.addEventListener('mousedown',ev=>ev.preventDefault());li.addEventListener('click',()=>{pal.index=i;paletteRun()});
  pal.list.append(li)});
 if(!pal.items.length){let li=document.createElement('li');li.className='palette-empty';li.textContent='No command matches "'+pal.input.value+'"';pal.list.append(li)}
 pal.input.setAttribute('aria-activedescendant',pal.items.length?'paletteItem'+pal.index:'');
 let sel=pal.list.children[pal.index];if(sel&&sel.scrollIntoView)sel.scrollIntoView({block:'nearest'});
}
function paletteOpen(query){
 if(!pal.el)throw new CommandError('failed','Command search markup is missing');
 if(pal.el.hidden)pal.back=document.activeElement;
 pal.el.hidden=false;pal.input.value=query||'';pal.index=0;paletteRender();pal.input.focus();pal.input.select();
 return{open:true,query:pal.input.value,matches:pal.items.length};
}
function paletteClose(){if(!pal.el||pal.el.hidden)return;pal.el.hidden=true;let b=pal.back;pal.back=null;if(b&&b.focus&&document.contains(b))b.focus()}
function paletteRun(){let e=pal.items[pal.index];if(!e)return;paletteClose();exec(e.c.id,e.args,'palette')}
function paletteSetup(){
 pal.el=document.getElementById('palette');pal.input=document.getElementById('paletteInput');pal.list=document.getElementById('paletteList');
 if(!pal.el)return;
 pal.input.addEventListener('input',()=>{pal.index=0;paletteRender()});
 pal.input.addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();let n=pal.items.length;if(n){pal.index=(pal.index+(e.key==='ArrowDown'?1:n-1))%n;paletteRender()}}
  else if(e.key==='Home'||e.key==='End'){if(pal.items.length){e.preventDefault();pal.index=e.key==='Home'?0:pal.items.length-1;paletteRender()}}
  else if(e.key==='Enter'){e.preventDefault();paletteRun()}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();paletteClose()}
  else if(e.key==='Tab')e.preventDefault();   // focus stays in the search box while it is open
 });
 pal.el.addEventListener('mousedown',e=>{if(e.target===pal.el)paletteClose()});
}
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&(e.key==='k'||e.key==='K')){e.preventDefault();if(pal.el&&!pal.el.hidden)paletteClose();else exec('palette_open',{},'gui')}
},true);

register({palette_open:a=>paletteOpen(a.query)});
const TB={registry:REG,get:id=>byId[id],run,exec,register,alias,legacyActions,available,unavailable,validate:(id,args)=>validate(byId[id].input_schema,args),
 online:ONLINE,state,palette:{open:paletteOpen,close:paletteClose,isOpen:()=>!!(pal.el&&!pal.el.hidden),entries},CommandError};
root.TBCommands=TB;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{paletteSetup();connect()});else{paletteSetup();setTimeout(connect,0)}
})(window);
