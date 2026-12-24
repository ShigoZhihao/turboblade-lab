// Node test of the pure page-frame model in web/frame.js. No packages. Run: node tests/frame_model.js
const path=require('path'),assert=require('assert');
const {model:M}=require(path.join(__dirname,'..','web','frame.js'));
let failed=0;
function test(name,fn){try{fn();console.log('PASS '+name)}catch(e){failed++;console.log('FAIL '+name+': '+e.message)}}
const snap=x=>JSON.stringify(x);

test('defaults: rail open, no stored widths, all weights 1',()=>{
 const s=M.defaults();assert.strictEqual(s.version,1);assert.strictEqual(s.rail,'open');
 assert.deepStrictEqual(s.widths,{rail:null,inspector:null,views:null});
 assert.deepStrictEqual(s.weights,{trianglePane:1,meridionalPane:1,anglePane:1,thicknessPane:1})});

test('normalize: good data survives, bad fields return to defaults',()=>{
 const good={version:1,rail:'collapsed',widths:{rail:200,inspector:300.4,views:null},weights:{trianglePane:2,meridionalPane:1,anglePane:.5,thicknessPane:1}};
 const n=M.normalize(good);assert.strictEqual(n.rail,'collapsed');assert.deepStrictEqual(n.widths,{rail:200,inspector:300,views:null});assert.strictEqual(n.weights.trianglePane,2);assert.strictEqual(n.weights.anglePane,.5);
 const bad=M.normalize({version:1,rail:'wide',widths:{rail:10,inspector:'x',views:5000},weights:{trianglePane:99,meridionalPane:NaN,anglePane:0,thicknessPane:null}});
 assert.deepStrictEqual(bad,M.defaults())});

test('normalize: wrong shape, wrong version, broken JSON text',()=>{
 for(const x of [null,undefined,42,[],'{oops','{"version":2}',{version:2,rail:'collapsed'}])assert.deepStrictEqual(M.normalize(x),M.defaults());
 assert.strictEqual(M.normalize(JSON.stringify({version:1,rail:'collapsed'})).rail,'collapsed')});

test('the frame_set schema in web/commands.json has the same limits as the model',()=>{
 const reg=JSON.parse(require('fs').readFileSync(path.join(__dirname,'..','web','commands.json'),'utf8'));
 const s=reg.commands.find(c=>c.id==='frame_set').input_schema,p=s.properties;
 assert.strictEqual(s.minProperties,1);assert.deepStrictEqual(p.rail.enum,['open','collapsed']);
 for(const k of M.COLUMNS)assert.deepStrictEqual([p.widths.properties[k].minimum,p.widths.properties[k].maximum],M.LIMITS[k],k);
 assert.deepStrictEqual(Object.keys(p.widths.properties).sort(),[...M.COLUMNS].sort());
 assert.deepStrictEqual(Object.keys(p.weights.properties).sort(),Object.keys(M.PANE_NAMES).sort());
 for(const k in M.PANE_NAMES)assert.deepStrictEqual([p.weights.properties[k].minimum,p.weights.properties[k].maximum],[M.W_MIN,M.W_MAX],k)});

test('apply: reset first, then fields; input is not mutated',()=>{
 const s=M.apply(M.defaults(),{widths:{inspector:400},weights:{angle:2}}),before=snap(s);
 const t=M.apply(s,{reset:true,rail:'collapsed'});assert.strictEqual(snap(s),before);
 assert.strictEqual(t.rail,'collapsed');assert.deepStrictEqual(t.widths,M.defaults().widths);assert.strictEqual(t.weights.anglePane,1);
 assert.strictEqual(s.widths.inspector,400);assert.strictEqual(s.weights.anglePane,2)});

test('setWidth clamps to the limits, rounds, and null restores the default',()=>{
 let s=M.defaults();
 assert.strictEqual(M.setWidth(s,'inspector',5).widths.inspector,220);assert.strictEqual(M.setWidth(s,'inspector',9999).widths.inspector,600);
 assert.strictEqual(M.setWidth(s,'rail',100).widths.rail,150);assert.strictEqual(M.setWidth(s,'rail',500).widths.rail,360);
 assert.strictEqual(M.setWidth(s,'views',100).widths.views,280);assert.strictEqual(M.setWidth(s,'views',2000).widths.views,1000);
 assert.strictEqual(M.setWidth(s,'views',400.6).widths.views,401);
 s=M.setWidth(s,'views',500);assert.strictEqual(M.setWidth(s,'views',null).widths.views,null);
 assert.throws(()=>M.setWidth(s,'dock',300))});

test('weights are limited to 0.2..5',()=>{
 const s=M.setWeights(M.defaults(),{trianglePane:0,meridionalPane:50,anglePane:2.5});
 assert.strictEqual(s.weights.trianglePane,.2);assert.strictEqual(s.weights.meridionalPane,5);assert.strictEqual(s.weights.anglePane,2.5);assert.strictEqual(s.weights.thicknessPane,1)});

test('resizePanes keeps the joint grow of the pair and respects the emphasis multiplier',()=>{
 const s=M.defaults(),mult={meridionalPane:1.45},a='trianglePane',b='meridionalPane';
 const G=1+1.45,n=M.resizePanes(s,a,b,.5,mult);
 assert.ok(Math.abs(n.weights[a]*1+n.weights[b]*1.45-G)<1e-9);assert.ok(Math.abs(n.weights[a]-n.weights[b]*1.45)<1e-9);
 assert.strictEqual(n.weights.anglePane,1);assert.strictEqual(snap(s),snap(M.defaults()));
 assert.ok(Math.abs(M.share(n,a,b,mult)-.5)<1e-9)});

test('resizePanes clamps at the weight limits',()=>{
 const s=M.defaults(),lo=M.resizePanes(s,'trianglePane','meridionalPane',0),hi=M.resizePanes(s,'trianglePane','meridionalPane',1);
 assert.ok(lo.weights.trianglePane>=.2-1e-9&&hi.weights.meridionalPane>=.2-1e-9);
 assert.ok(Math.abs(lo.weights.trianglePane-.2)<1e-9&&Math.abs(lo.weights.meridionalPane-1.8)<1e-9);
 assert.ok(Math.abs(hi.weights.trianglePane-1.8)<1e-9&&Math.abs(hi.weights.meridionalPane-.2)<1e-9)});

test('fit: wide window gives the default widths and the rest to the dock',()=>{
 const f=M.fit(M.defaults(),1920);assert.strictEqual(f.rail,184);assert.strictEqual(f.inspector,307);assert.strictEqual(f.views,461);assert.strictEqual(f.dock,1920-184-307-461)});

test('fit: dragged widths are used as stored',()=>{
 const s=M.apply(M.defaults(),{widths:{rail:200,inspector:300,views:500}});
 assert.deepStrictEqual(M.fit(s,1920),{rail:200,inspector:300,views:500,dock:920})});

test('fit: narrow window shrinks the columns in proportion and keeps their minimums',()=>{
 const s=M.apply(M.defaults(),{widths:{rail:360,inspector:600,views:1000}});
 const f=M.fit(s,1400);assert.ok(f.dock>=319&&f.dock<=321,'dock '+f.dock);
 assert.ok(f.rail>=150&&f.inspector>=220&&f.views>=280);assert.ok(f.rail<360&&f.inspector<600&&f.views<1000);
 const small=M.fit(s,800);assert.deepStrictEqual([small.rail,small.inspector,small.views],[150,220,280]);
 assert.strictEqual(snap(s),snap(M.apply(M.defaults(),{widths:{rail:360,inspector:600,views:1000}})))});

test('fit: collapsed rail is fixed at 44 px whatever is stored',()=>{
 const s=M.apply(M.defaults(),{rail:'collapsed',widths:{rail:300}});
 assert.strictEqual(M.fit(s,1920).rail,44);assert.strictEqual(M.fit(s,500).rail,44);
 assert.strictEqual(M.fit(M.setRail(s,'open'),1920).rail,300)});

if(failed){console.log(failed+' FAILED');process.exit(1)}
console.log('ALL PASS');
