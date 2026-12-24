// Hub / shroud solid parity: the page start shape (web/geometry.js solidDefault) must equal Python wall_solids.default,
// and the page check (solidValidate inside B.validate) must give the same refusal text as Python blade_core.normalize.
// Cases: the 7 presets, each with spline and linear walls, with passage regions, and with the runner cone.
// Run: node tests/solid_parity.js   (Python from PYTHON, else .venv/Scripts/python.exe or .venv/bin/python)
// Exit code 0 = all cases agree within 1e-9 mm.
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process');
const ROOT=path.join(__dirname,'..');
require(path.join(ROOT,'web','presets.js'));
const B=require(path.join(ROOT,'web','geometry.js'));
const TOL=1e-9;
const py=process.env.PYTHON||[path.join(ROOT,'.venv','Scripts','python.exe'),path.join(ROOT,'.venv','bin','python')].find(fs.existsSync)||'python';

function variants(){
 const out=[];
 for(const [id,p] of Object.entries(globalThis.PRESETS)){
  const base=B.clone(p);out.push([id,base]);
  for(const kind of ['spline','linear']){const d=B.clone(p);d.meridional_types={hub:kind,shroud:kind};out.push([id+'-'+kind,d])}
  try{const d=B.clone(p);d.passage_regions=B.regionsDefault(d);
   // Bend the outlet sides a little so the Bezier side path, not a straight line, carries the anchors.
   for(const w of ['hub','shroud']){const s=d.passage_regions.outlet[w];s.controls.unshift(B.V.add(B.regionPoints(d,'outlet',w)[1],[0,w==='hub'?-1:1]))}
   out.push([id+'-regions',d])}catch(e){}
  try{const d=B.clone(p);d.runner_cone=B.coneDefault(d);B.coneValidate(d);out.push([id+'-cone',d])}catch(e){}
 }
 return out;
}
// Page side: start shapes, then edited designs whose refusal texts must match.
const cases=[];
for(const [name,d] of variants()){
 let ok=true;try{B.validate(d)}catch(e){ok=false}
 if(!ok)continue;   // a variant the page refuses for its walls is not a solid case
 for(const wall of ['hub','shroud']){
  const c={name:name+'/'+wall,design:d,wall};
  try{c.js=B.solidDefault(d,wall)}catch(e){c.js_error=e.message}
  cases.push(c);
  if(!c.js)continue;
  const key=wall+'_solid',edits=[];
  edits.push(['as-is',g=>g]);
  edits.push(['axis',g=>{g.segments[0][0]=[g.segments[0][0][0],.2];return g}]);
  edits.push(['passage',g=>{const h=B.merEval(d.hub,d.meridional_types.hub)(.5),s=B.merEval(d.shroud,d.meridional_types.shroud)(.5);g.segments[0][0]=[(h[0]+s[0])/2,(h[1]+s[1])/2];return g}]);
  edits.push(['fields',g=>{g.extra=1;return g}]);
  edits.push(['inlet_t',g=>{g.inlet_t=.5;return g}]);
  edits.push(['disabled',g=>{g.enabled=false;return g}]);
  for(const [tag,fn] of edits){const e={...B.clone(d),[key]:fn(B.clone(c.js))},r={name:name+'/'+wall+'/'+tag,design:e,check:true};
   try{B.validate(e);r.js_ok=true}catch(x){r.js_ok=false;r.js_error=x.message}cases.push(r)}
 }
}
const old={...B.clone(globalThis.PRESETS.radial_pump),runner_solid:{bore_mm:3}};let oldMsg=null;try{B.validate(old)}catch(e){oldMsg=e.message}
cases.push({name:'runner_solid',design:old,check:true,js_ok:oldMsg===null,js_error:oldMsg});
// A disabled hub solid gets only the structure checks: hub on, then off, then a hub wall edit (hub r 30 -> 5 mm) that puts the stored
// profile in the passage is accepted; turning it on again is refused with the normal passage message.
{const d=B.clone(globalThis.PRESETS.axial_pump);d.hub_solid=B.solidDefault(d,'hub');const seq=[];
 seq.push(['on',B.clone(d)]);d.hub_solid.enabled=false;seq.push(['off',B.clone(d)]);
 d.hub=d.hub.map(p=>[p[0],p[1]-25]);seq.push(['off-wall-edit',B.clone(d)]);d.hub_solid.enabled=true;seq.push(['on-again',B.clone(d)]);
 seq.forEach(([tag,e],k)=>{const r={name:'stale-hub/'+tag,design:e,check:true,expect:k<3,expect_error:k<3?null:/^Hub solid: the profile enters the flow passage/};
  try{B.validate(e);r.js_ok=true}catch(x){r.js_ok=false;r.js_error=x.message}cases.push(r)})}

// Python side.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'solid-parity-')),inp=path.join(tmp,'cases.json');
fs.writeFileSync(inp,JSON.stringify(cases.map(c=>({design:c.design,wall:c.wall||null,check:!!c.check}))));
const script=[
 'import json,sys',
 'sys.path.insert(0,sys.argv[2])',
 'from turboblade import blade_core as core, wall_solids as ws, runner_solid as rs',
 'out=[]',
 'for c in json.load(open(sys.argv[1])):',
 '    r={}',
 '    try:',
 '        if c["check"]:core.normalize(c["design"]);r["ok"]=True',
 '        else:r["default"]=ws.default(c["design"],c["wall"])',
 '    except core.DesignError as e:r["ok"]=False;r["error"]=str(e)',
 '    out.append(r)',
 'print(json.dumps({"cases":out,"hub_solid_refusal":rs.HUB_SOLID_REFUSAL}))',
].join('\n');
const pyfile=path.join(tmp,'py_side.py');fs.writeFileSync(pyfile,script);
const res=cp.spawnSync(py,[pyfile,inp,ROOT],{cwd:ROOT,encoding:'utf8',maxBuffer:1<<28,timeout:600000});
fs.rmSync(tmp,{recursive:true,force:true});
if(res.status!==0){console.error('Python side failed:\n'+(res.stderr||res.error));process.exit(2)}
const pyRes=JSON.parse(res.stdout),pyOut=pyRes.cases;

let fail=0,starts=0,checks=0,maxDiff=0;
const bad=(c,msg)=>{fail++;console.log('FAIL '+c.name+': '+msg)};
cases.forEach((c,i)=>{const p=pyOut[i];
 if(c.check){checks++;
  if(c.expect!==undefined&&(c.js_ok!==c.expect||(c.expect_error&&!c.expect_error.test(c.js_error||''))))return bad(c,'page '+(c.js_ok?'accepts':'refuses ('+c.js_error+')')+', expected '+(c.expect?'accept':'the passage refusal'));
  if(p.ok!==c.js_ok)return bad(c,'page '+(c.js_ok?'accepts':'refuses ('+c.js_error+')')+', Python '+(p.ok?'accepts':'refuses ('+p.error+')'));
  if(!p.ok&&p.error!==c.js_error)return bad(c,'refusal text differs:\n  page:   '+c.js_error+'\n  Python: '+p.error);
  return}
 starts++;
 if(c.js_error||p.error!==undefined){if(c.js_error!==p.error)bad(c,'start shape refusal differs: page '+c.js_error+' | Python '+p.error);return}
 const a=c.js,b=p.default;
 if(a.enabled!==b.enabled||a.inlet_t!==b.inlet_t||a.outlet_t!==b.outlet_t||a.segments.length!==b.segments.length||a.segments.some((s,k)=>s.length!==b.segments[k].length))
  return bad(c,'structure differs: '+JSON.stringify(a).slice(0,200)+' | '+JSON.stringify(b).slice(0,200));
 a.segments.forEach((s,k)=>s.forEach((q,j)=>q.forEach((x,m)=>{maxDiff=Math.max(maxDiff,Math.abs(x-b.segments[k][j][m]))})));
});
// The hub solid refusal is shown by the page (solidGuard) and raised by the Python export; the texts must be equal.
if(pyRes.hub_solid_refusal!==B.HUB_SOLID_REFUSAL){fail++;console.log('FAIL HUB_SOLID_REFUSAL differs:\n  page:   '+B.HUB_SOLID_REFUSAL+'\n  Python: '+pyRes.hub_solid_refusal)}
if(maxDiff>TOL){fail++;console.log('FAIL start shape points differ by '+maxDiff.toExponential(2)+' mm (limit 1e-9 mm)')}
const refused=cases.filter(c=>!c.check&&c.js_error).map(c=>c.name);
console.log('start shapes: '+starts+' (refused on both sides: '+refused.length+(refused.length?' - '+refused.join(', '):'')+')');
console.log('checked designs: '+checks+'; largest point difference '+maxDiff.toExponential(2)+' mm');
console.log(fail?'FAIL: '+fail+' case(s) differ':'PASS: page and Python agree');
process.exit(fail?1:0);
