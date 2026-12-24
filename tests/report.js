// Node test of web/report.js: comparison series and the one-file report. No packages. Run: node tests/report.js
const path=require('path'),assert=require('assert');
global.window=global;
require(path.join(__dirname,'..','web','presets.js'));
const B=require(path.join(__dirname,'..','web','geometry.js'));
const H=require(path.join(__dirname,'..','web','hydraulics.js'));
const M=require(path.join(__dirname,'..','web','metrics.js'));
const T=require(path.join(__dirname,'..','web','report.js'));
let failed=0;
function test(name,fn){try{fn();console.log('PASS '+name)}catch(e){failed++;console.log('FAIL '+name+': '+e.message)}}
const clone=x=>JSON.parse(JSON.stringify(x)),dist=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]));
const designs=Object.entries(PRESETS).map(([k,v])=>{let d=clone(v);d.design_point.enabled=true;return[k,d]});
// No preset has edge caps or passage regions: one variant has both, so the cap points and the region sides are tested too.
{let d=clone(PRESETS.centrifugal_compressor);d.design_point.enabled=true;d.edges.le.type='ellipse';d.edges.te.type='ellipse';d.passage_regions=B.regionsDefault(d);B.validate(d);
 if(!B.sample(d,0).le_cap)throw Error('variant has no caps');designs.push(['caps_and_regions',d])}

test('compare overlay: two named series in the graph pane (working and comparison design)',()=>{
 const d=designs.find(x=>x[0]==='radial_pump')[1],c=clone(d);c.beta=c.beta.map(r=>r.map(b=>b-5));
 const span=d.layers[1],sp=[...new Set([0,.25,.5,.75,1,...d.layers])].sort((a,b)=>a-b);
 const gw=M.graph(B.sample(d,0,sp),'beta','u',[span]),gc=M.graph(B.sample(c,0,sp),'beta','u',[span]);
 const pick=r=>r.series.map(s=>({key:s.key||'',data:s.data}));
 const out=T.compareSeries(pick(gw),pick(gc));
 assert.deepStrictEqual(out.map(s=>s.label),['Working design','Comparison design']);
 assert.deepStrictEqual(out.map(s=>s.role),['working','comparison']);
 assert.ok(out[0].data.length>10&&out[0].data.length===out[1].data.length,'both curves have the points');
 const dy=out[0].data.map((p,i)=>p[1]-out[1].data[i][1]);assert.ok(dy.some(x=>Math.abs(x)>1),'the two curves differ');
 // Span quantity: two keys (LE, TE) give two pairs; each label names its key.
 const ew=M.graph(B.sample(d,0,sp),'edges','u',[span]),ec=M.graph(B.sample(c,0,sp),'edges','u',[span]);
 assert.deepStrictEqual(T.compareSeries(pick(ew),pick(ec),k=>k.toUpperCase()+' beta').map(s=>s.label),['Working design, LE beta','Working design, TE beta','Comparison design, LE beta','Comparison design, TE beta'])});

test('compare overlay in a pane: the working curve is renamed, one dashed comparison curve is added',()=>{
 const d=designs.find(x=>x[0]==='radial_pump')[1],c=clone(d);c.beta=c.beta.map(r=>r.map(b=>b-5));
 const sp=[...new Set([0,.25,.5,.75,1,...d.layers])].sort((a,b)=>a-b),gw=M.graph(B.sample(d,0,sp),'beta','u',d.layers),gc=M.graph(B.sample(c,0,sp),'beta','u',d.layers);
 // As the graph pane does it: one series per layer, the selected layer is compared.
 const series=gw.series.map(s=>({data:s.data,color:'s1',label:Math.round(100*s.span)+'% span'})),sel=d.layers[1],k=gw.series.findIndex(s=>s.span===sel);
 const style={color:'s5',width:2,dash:[6,4]};
 T.overlaySeries(series,[{key:sel,series:series[k]}],gc.series.filter(s=>s.span===sel).map(s=>({key:sel,data:s.data})),style);
 assert.strictEqual(series.length,gw.series.length+1,'one curve added');
 assert.strictEqual(series[k].label,'Working design');assert.strictEqual(series[k].color,'s1','the working curve keeps its colour');
 const add=series[series.length-1];assert.strictEqual(add.label,'Comparison design');assert.deepStrictEqual(add.dash,[6,4]);
 assert.deepStrictEqual(add.data,gc.series.find(s=>s.span===sel).data);
 assert.deepStrictEqual(series.filter(s=>/design/.test(s.label)).map(s=>s.label),['Working design','Comparison design'])});

test('report HTML: no http or https link and no outside resource (all presets)',()=>{
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
 for(const [k,d] of designs){const html=T.reportHTML(d,{B,H,title:'Design report',generated:'2026-01-01T00:00:00Z',images:[{title:'Meridional',data_url:png},{title:'Not an image',data_url:'https://example.invalid/a.png'}]});
  assert.ok(!/https?:/i.test(html),k+': the report contains http');
  assert.deepStrictEqual(T.externalRefs(html),[],k+': outside reference');
  assert.ok(!/<script|<link|<iframe|<object|<embed/i.test(html),k+': no script, link or embedded object');
  assert.ok(html.includes('<img alt="Meridional" src="data:image/png;base64,'),k+': the plot image is in the file');
  assert.ok(html.includes('<svg')||/Calculation refused|calculation is off/.test(html),k+': velocity triangles')}
 assert.deepStrictEqual(T.externalRefs('<img src="x.png"><a href="https://a.b">x</a><div style="background:url(y.png)">'),['x.png','https://a.b','y.png']);
 assert.deepStrictEqual(T.externalRefs('<a href="#s">x</a><path marker-end="url(#m)"/>'),[])});

if(failed){console.log(failed+' FAILED');process.exit(1)}console.log('ALL PASS');
