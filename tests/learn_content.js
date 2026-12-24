// Content check for web/learn.js: run `node tests/learn_content.js`.
// Every term has both texts, ids are unique, every figure label maps to a term of that figure,
// every term of a figure appears in it, and the convention sentences are present.
const L=require('../web/learn.js');
const presets=require('../turboblade/presets.json');
let fails=0,checks=0;
const ok=(c,msg)=>{checks++;if(!c){fails++;console.log('FAIL',msg)}};

const ids=L.TERMS.map(t=>t.id);
ok(new Set(ids).size===ids.length,'term ids are unique');
for(const t of L.TERMS){
 for(const k of ['id','figure','label','title','what','why','step'])ok(typeof t[k]==='string'&&t[k].trim().length>0,`${t.id}.${k} is empty`);
 ok(L.FIGURES.some(f=>f.id===t.figure),`${t.id}: unknown figure ${t.figure}`);
 ok(['design_point','meridional','blade_angle','thickness','blade_count','check','export'].includes(t.step),`${t.id}: step ${t.step} is not a step_open value`);
 ok(/^[A-Za-z0-9_]{1,40}$/.test(t.id),`${t.id}: id does not match learn_open term pattern`);
}
ok(JSON.stringify(L.FIGURES.map(f=>f.id))==='["meridional","blade_to_blade","triangles"]','figure ids match learn_open enum');
const plan={meridional:['axis','hub','shroud','le','te','b0','r1','r2','span','m'],blade_to_blade:['beta','theta','t','pitch','throat'],
 triangles:['U','C','W','Cm','Cu','flow_beta','incidence']};
for(const [fig,list] of Object.entries(plan))for(const id of list)ok(L.TERMS.some(t=>t.id===id&&t.figure===fig),`plan term ${fig}/${id} missing`);

// figure labels map to terms, for the example (turbine) and for every preset
const designs=[['example',null],...Object.entries(presets)];
for(const [name,d] of designs){
 const M=L.model(d),machine=M.machine;
 for(const f of L.FIGURES){
  const svg=L.svg(f.id,M),found=[...new Set([...svg.matchAll(/data-t="([^"]+)"/g)].map(m=>m[1]))];
  const want=L.TERMS.filter(t=>t.figure===f.id&&t.machines.includes(machine)).map(t=>t.id);
  for(const id of found)ok(want.includes(id),`${name}/${f.id}: label ${id} has no term`);
  for(const id of want)ok(found.includes(id),`${name}/${f.id}: term ${id} not in figure`);
  ok(!/NaN|undefined|Infinity/.test(svg),`${name}/${f.id}: bad number in SVG`);
  // every <text> sits inside a term group or a base group
  const stripped=svg.replace(/<g data-t="[^"]+"[^>]*>[\s\S]*?<\/g>/g,'').replace(/<g class="base">[\s\S]*?<\/g>/g,'');
  ok(!/<text/.test(stripped),`${name}/${f.id}: a label is outside any term or base group`);
 }
}
// example numbers: values from the app's own model (BladeHydraulics/BladeGeometry on radial_turbine)
const E=L.model();
ok(E.machine==='turbine'&&Math.abs(E.b-17)<1e-9&&E.r1.mid===80,'example b0 17 mm, r1 80 mm');
ok(Math.abs(E.betaLE-40)<1e-9&&Math.abs(E.betaTE+60)<1e-9,'example metal beta +40 at LE, -60 at TE');
ok(Math.abs(E.wrap+22.08)<0.5,'example wrap close to the app value -22.08 deg ('+E.wrap.toFixed(2)+')');
ok(Math.abs(L.EXAMPLE_FLOW.le.beta-L.EXAMPLE_FLOW.le.metal+74.77)<0.01,'example incidence -74.77 deg');
ok(L.model(presets.radial_pump).machine==='pump'&&L.svg('meridional',L.model(presets.radial_pump)).includes('data-t="b2"'),'pump shows b2');

// required convention statements
const text=(L.CONVENTIONS.join(' ')+' '+L.TERMS.map(t=>t.what+' '+t.why).join(' ')).replace(/\s+/g,' ');
const need=[[/Lengths are in mm/,'lengths mm'],[/The axis is \+Z/,'+Z axis'],[/β is signed from the meridional tangent toward \+θ/,'beta sign'],
 [/dθ\/dm = tan\(β\)\/r/,'dtheta/dm'],[/C = U \+ W/,'C = U + W'],[/Incidence = flow β − metal β/,'incidence'],
 [/E = U·Cu at TE − U·Cu at LE/,'Euler work'],[/Cm = Q \/ effective area/,'Cm'],
 [/Not modelled: slip, cavitation, losses/,'not modelled'],[/throat flow/,'throat flow not modelled'],
 [/b0 is the height of the guide vanes/,'b0 definition'],[/large-radius side is the outlet, and its width is b2/,'pump b2'],
 [/measured camber to camber/,'pitch camber to camber'],[/shortest distance from one blade.s trailing edge to the neighbouring blade/,'throat definition']];
for(const [re,name] of need)ok(re.test(text),'missing statement: '+name);
ok(!/[　-鿿＀-￯]/.test(text+JSON.stringify(L.TERMS)),'no CJK characters');

console.log(`learn_content: ${checks-fails}/${checks} checks passed`);
process.exit(fails?1:0);
