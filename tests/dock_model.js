// Node test of the pure dock layout model in web/dock.js. No packages. Run: node tests/dock_model.js
const path=require('path'),assert=require('assert');
const {model:M}=require(path.join(__dirname,'..','web','dock.js'));
const IDS=M.DEFAULT_PANELS;let failed=0;
function test(name,fn){try{fn();console.log('PASS '+name)}catch(e){failed++;console.log('FAIL '+name+': '+e.message)}}
const ok=L=>{const v=M.validate(L,IDS);assert.ok(v.ok,v.errors.join('; '))};
const frozen=L=>JSON.stringify(L);

test('default layout: one tabs node, all six panels, active 3d, valid',()=>{
 const L=M.defaultLayout();ok(L);assert.deepStrictEqual(L.root,{type:'tabs',panels:IDS,active:'3d'});assert.deepStrictEqual(L.closed,[]);assert.deepStrictEqual(M.visible(L),['3d'])});

test('addendum example layout validates',()=>{
 ok({version:1,root:{type:'split',dir:'row',ratio:0.62,a:{type:'tabs',panels:['3d','b2b'],active:'3d'},b:{type:'tabs',panels:['table'],active:'table'}},closed:['te_detail','contour','graph']})});

test('activate sets the active tab and does not mutate the input',()=>{
 const L=M.defaultLayout(),s=frozen(L),N=M.activate(L,'graph');assert.strictEqual(N.root.active,'graph');assert.strictEqual(frozen(L),s);ok(N)});

for(const [zone,dir,first] of [['left','row',true],['right','row',false],['top','col',true],['bottom','col',false]])
 test('dock table to '+zone+' of 3d group -> '+dir+' split, table '+(first?'first':'second'),()=>{
  const N=M.dock(M.defaultLayout(),'table','3d',zone);ok(N);assert.strictEqual(N.root.type,'split');assert.strictEqual(N.root.dir,dir);assert.strictEqual(N.root.ratio,0.5);
  const fresh=first?N.root.a:N.root.b,old=first?N.root.b:N.root.a;assert.deepStrictEqual(fresh,{type:'tabs',panels:['table'],active:'table'});
  assert.ok(!old.panels.includes('table'));assert.strictEqual(old.panels.length,5);assert.deepStrictEqual(M.visible(N).sort(),['3d','table'])});

test('dock center: move a tab into another group at an index (tab-strip insert)',()=>{
 let L=M.dock(M.defaultLayout(),'table','3d','right');L=M.dock(L,'graph','table','center',0);ok(L);
 assert.deepStrictEqual(L.root.b.panels,['graph','table']);assert.strictEqual(L.root.b.active,'graph')});

test('dock center within the same group reorders tabs',()=>{
 const L=M.dock(M.defaultLayout(),'table','3d','center',0);ok(L);assert.deepStrictEqual(L.root.panels,['table','3d','b2b','te_detail','contour','graph']);
 const R=M.dock(M.defaultLayout(),'3d','b2b','center',3);assert.deepStrictEqual(R.root.panels,['b2b','te_detail','3d','contour','graph','table'])});

test('three-way split: row then col inside the right group',()=>{
 let L=M.dock(M.defaultLayout(),'table','3d','right');L=M.dock(L,'graph','table','bottom');ok(L);
 assert.strictEqual(M.splitCount(L),2);assert.strictEqual(L.root.b.type,'split');assert.strictEqual(L.root.b.dir,'col');
 assert.deepStrictEqual(M.groups(L).map(g=>g.path),['a','ba','bb']);assert.deepStrictEqual(M.visible(L),['3d','table','graph'])});

test('moving the only panel of a group out collapses the empty group into its sibling',()=>{
 let L=M.dock(M.defaultLayout(),'table','3d','right');L=M.dock(L,'table','3d','center');ok(L);
 assert.strictEqual(L.root.type,'tabs');assert.strictEqual(M.splitCount(L),0);assert.ok(L.root.panels.includes('table'))});

test('docking a group\'s only panel onto its own edge is a no-op (same object)',()=>{
 const L=M.dock(M.defaultLayout(),'table','3d','right');assert.strictEqual(M.dock(L,'table','table','left'),L)});

test('close moves a panel to closed; open re-adds it as a tab and activates it',()=>{
 let L=M.close(M.defaultLayout(),'contour');ok(L);assert.deepStrictEqual(L.closed,['contour']);assert.ok(!M.openPanels(L).includes('contour'));
 L=M.open(L,'contour');ok(L);assert.deepStrictEqual(L.closed,[]);assert.strictEqual(L.root.active,'contour');assert.strictEqual(L.root.panels.at(-1),'contour')});

test('open into a chosen group; open of an open panel only activates; activate of a closed panel opens it',()=>{
 let L=M.close(M.dock(M.defaultLayout(),'table','3d','right'),'graph');L=M.open(L,'graph','table');assert.deepStrictEqual(L.root.b.panels,['table','graph']);
 const A=M.open(L,'b2b');assert.strictEqual(A.root.a.active,'b2b');assert.strictEqual(M.groups(A).length,2);
 const C=M.activate(M.close(L,'graph'),'graph');ok(C);assert.ok(M.visible(C).includes('graph'))});

test('closing the active tab activates another tab of the group',()=>{
 const L=M.close(M.defaultLayout(),'3d');ok(L);assert.strictEqual(L.root.active,'b2b')});

test('closing the last panel of a split group collapses the split',()=>{
 const L=M.close(M.dock(M.defaultLayout(),'table','3d','right'),'table');ok(L);assert.strictEqual(L.root.type,'tabs');assert.deepStrictEqual(L.closed,['table'])});

test('the last open panel never disappears (close returns the same layout)',()=>{
 let L=M.defaultLayout();for(const id of IDS.slice(1))L=M.close(L,id);ok(L);assert.deepStrictEqual(M.openPanels(L),['3d']);
 const again=M.close(L,'3d');assert.strictEqual(again,L);assert.deepStrictEqual(M.openPanels(again),['3d'])});

test('each id appears exactly once after a random sequence of 500 operations',()=>{
 let seed=7;const rnd=n=>{seed=(seed*1103515245+12345)%2147483648;return seed%n};let L=M.defaultLayout();
 for(let i=0;i<500;i++){const p=IDS[rnd(6)],q=IDS[rnd(6)],op=rnd(5);
  try{L=op===0?M.close(L,p):op===1?M.open(L,p):op===2?M.activate(L,p):op===3?M.dock(L,p,q,M.ZONES[rnd(5)],rnd(4)):(M.splits(L).length?M.resize(L,M.splits(L)[0].path,rnd(100)/100):L)}
  catch(e){if(e.code!=='dock_invalid')throw e}ok(L);assert.ok(M.openPanels(L).length>=1);assert.ok(M.splitCount(L)<=4)}});

test('split limit: a fifth split is rejected with code dock_invalid',()=>{
 let L=M.defaultLayout();L=M.dock(L,'b2b','3d','right');L=M.dock(L,'te_detail','b2b','bottom');L=M.dock(L,'contour','3d','bottom');L=M.dock(L,'graph','te_detail','right');
 ok(L);assert.strictEqual(M.splitCount(L),4);assert.throws(()=>M.dock(L,'table','3d','left'),e=>e.code==='dock_invalid');
 assert.strictEqual(M.splitCount(M.dock(L,'table','3d','center')),4)});

test('resize clamps the ratio to 0.15..0.85 and rejects a bad path',()=>{
 const L=M.dock(M.defaultLayout(),'table','3d','right');assert.strictEqual(M.resize(L,'',0.99).root.ratio,0.85);assert.strictEqual(M.resize(L,'',0.01).root.ratio,0.15);
 assert.strictEqual(M.resize(L,'',0.62).root.ratio,0.62);assert.throws(()=>M.resize(L,'a',0.5),e=>e.code==='dock_invalid')});

test('invalid arguments throw dock_invalid (unknown panel, bad zone, closed target)',()=>{
 const L=M.close(M.defaultLayout(),'graph');assert.throws(()=>M.dock(L,'nope','3d','left'),e=>e.code==='dock_invalid');
 assert.throws(()=>M.dock(L,'table','3d','middle'),e=>e.code==='dock_invalid');assert.throws(()=>M.dock(L,'table','graph','left'),e=>e.code==='dock_invalid');
 assert.throws(()=>M.activate(L,'x'),e=>e.code==='dock_invalid')});

test('reset returns the default layout',()=>{assert.deepStrictEqual(M.reset(IDS),M.defaultLayout())});

test('round trip: serialise -> parse gives an identical, valid layout',()=>{
 let L=M.dock(M.dock(M.close(M.defaultLayout(),'contour'),'table','3d','right'),'graph','table','top');L=M.resize(L,'',0.62);
 const text=M.serialize(L),back=M.parse(text,IDS);ok(back);assert.deepStrictEqual(back,L);assert.strictEqual(M.serialize(back),text)});

test('validate rejects bad layouts instead of repairing them',()=>{
 const bad=[null,{},{version:2,root:{type:'tabs',panels:IDS,active:'3d'},closed:[]},
  {version:1,root:{type:'tabs',panels:['3d','3d','b2b','te_detail','contour','graph','table'],active:'3d'},closed:[]},
  {version:1,root:{type:'tabs',panels:['3d'],active:'3d'},closed:[]},
  {version:1,root:{type:'split',dir:'row',ratio:0.95,a:{type:'tabs',panels:['3d'],active:'3d'},b:{type:'tabs',panels:['b2b','te_detail','contour','graph','table'],active:'b2b'}},closed:[]},
  {version:1,root:{type:'tabs',panels:[],active:null},closed:IDS}];
 for(const b of bad)assert.strictEqual(M.validate(b,IDS).ok,false,JSON.stringify(b))});

const repairs=[
 ['not JSON',"{oops",L=>assert.deepStrictEqual(L,M.defaultLayout())],
 ['wrong version',{version:9,root:{type:'tabs',panels:['3d'],active:'3d'}},L=>assert.deepStrictEqual(L,M.defaultLayout())],
 ['unknown ids dropped, missing ids moved to closed',{version:1,root:{type:'tabs',panels:['3d','ghost','table'],active:'ghost'},closed:['alien']},
  L=>{assert.deepStrictEqual(L.root,{type:'tabs',panels:['3d','table'],active:'3d'});assert.deepStrictEqual(L.closed,['b2b','te_detail','contour','graph'])}],
 ['duplicate ids kept once (first occurrence)',{version:1,root:{type:'split',dir:'row',ratio:0.5,a:{type:'tabs',panels:['3d','table'],active:'table'},b:{type:'tabs',panels:['table','b2b'],active:'table'}},closed:[]},
  L=>{assert.deepStrictEqual(L.root.a.panels,['3d','table']);assert.deepStrictEqual(L.root.b,{type:'tabs',panels:['b2b'],active:'b2b'})}],
 ['ratio clamped, NaN ratio and bad dir defaulted',{version:1,root:{type:'split',dir:'diag',ratio:5,a:{type:'tabs',panels:['3d'],active:'3d'},b:{type:'split',dir:'col',ratio:'x',a:{type:'tabs',panels:['b2b'],active:'b2b'},b:{type:'tabs',panels:['table'],active:'table'}}}},
  L=>{assert.strictEqual(L.root.ratio,0.85);assert.strictEqual(L.root.dir,'row');assert.strictEqual(L.root.b.ratio,0.5);assert.strictEqual(L.root.b.dir,'col')}],
 ['empty tabs collapse into the sibling',{version:1,root:{type:'split',dir:'row',ratio:0.3,a:{type:'tabs',panels:[],active:null},b:{type:'tabs',panels:['3d','b2b'],active:'b2b'}},closed:[]},
  L=>assert.deepStrictEqual(L.root,{type:'tabs',panels:['3d','b2b'],active:'b2b'})],
 ['no panel left in the tree -> 3d is opened',{version:1,root:{type:'tabs',panels:['ghost'],active:'ghost'},closed:IDS},
  L=>{assert.deepStrictEqual(L.root,{type:'tabs',panels:['3d'],active:'3d'});assert.strictEqual(L.closed.length,5)}],
 ['root missing or wrong type',{version:1,root:'tabs',closed:[]},L=>assert.deepStrictEqual(M.openPanels(L),['3d'])],
 ['more than 4 splits are merged back to 4',{version:1,root:(()=>{let n={type:'tabs',panels:['table'],active:'table'};for(const id of ['graph','contour','te_detail','b2b','3d'])n={type:'split',dir:'row',ratio:0.5,a:{type:'tabs',panels:[id],active:id},b:n};return n})(),closed:[]},
  L=>{assert.strictEqual(M.splitCount(L),4);assert.strictEqual(M.openPanels(L).length,6)}],
 ['panels field not an array, active not a member',{version:1,root:{type:'split',dir:'col',ratio:0.4,a:{type:'tabs',panels:'3d',active:'3d'},b:{type:'tabs',panels:['graph',7,null],active:'3d'}}},
  L=>{assert.deepStrictEqual(L.root,{type:'tabs',panels:['graph'],active:'graph'})}],
];
for(const [name,input,check] of repairs)test('repair: '+name,()=>{const L=M.repair(input,IDS);ok(L);check(L)});

test('repair of a valid layout returns an equal layout',()=>{const L=M.dock(M.defaultLayout(),'table','3d','right');assert.deepStrictEqual(M.repair(L,IDS),L)});

console.log(failed?('FAILED '+failed):'ALL PASS');process.exit(failed?1:0);
