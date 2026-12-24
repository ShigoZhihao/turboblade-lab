// Execute the real theme module with a deterministic localStorage adapter and the palette from docs/UI_THEME.json.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),src=fs.readFileSync('web/theme.js','utf8'),palette=JSON.parse(fs.readFileSync('docs/UI_THEME.json','utf8'));
const store={};
function boot(throwStorage=false){const win={TB_PALETTE:palette,dispatchEvent:()=>{}};
 const doc={documentElement:{dataset:{},style:{}},getElementById:()=>null};const c={window:win,document:doc,Event:function(n){this.type=n},localStorage:{getItem:k=>{if(throwStorage)throw Error('restricted');return store[k]},setItem:(k,v)=>{if(throwStorage)throw Error('restricted');store[k]=v}}};vm.createContext(c);vm.runInContext(src,c);return{theme:win.TBTheme,doc}}
let a=boot();assert.equal(a.theme.preference(),'light');assert.equal(a.theme.mode(),'light');assert.equal(a.doc.documentElement.dataset.theme,'light');
assert.equal(a.theme.color('accent'),'#B5330F');assert.equal(a.theme.color('s2'),'#18699A');assert.equal(a.theme.color('#123456'),'#123456');
a.theme.set('dark');let b=boot();assert.equal(b.theme.mode(),'dark');assert.equal(b.theme.color('accent'),'#F27A3A');assert.deepEqual(Array.from(b.theme.rgb([.62,.63,.64])),[.62,.63,.64]);
b.theme.set('light');assert.equal(boot().theme.mode(),'light');
assert.throws(()=>b.theme.set('system'),/light or dark/);store['turboblade.ui.theme.v1']='system';assert.equal(boot().theme.mode(),'light');
a=boot(true);assert.equal(a.theme.mode(),'light');a.theme.set('dark');assert.equal(a.theme.mode(),'dark');assert.throws(()=>a.theme.set('unknown'));
console.log(JSON.stringify({passed:true,cases:['light by default on first start','role colours from the palette','persist dark','persist light','system rejected and old stored system falls back to light','blocked storage fallback','invalid preference rejected'],test_kind:'deterministic storage adapter; not live browser persistence'}));
