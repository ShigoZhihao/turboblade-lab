// 3D view cut planes and display groups (web/renderer.js), without a browser.
// Checks: (a) the axial plane cuts the side away from `keep` at z_mm, in the normalised frame of the metal renderer;
// (b) the meridional plane holds the +Z axis, cuts the half toward theta and stays fixed in the view frame while the
// runner spins; (c) a polyline that crosses a plane ends at the crossing point; (d) a patch added with a colour value
// keeps it per vertex and the other patches stay steel (-1); (e) see-through parts become one mesh with one index
// range per colour, drawn in rank order; (f) the style paints the coloured groups and keeps the steel for the others,
// and the export-preview tint wins over the paint; (g) clip and axis reach the style.
// Run: node tests/view3d_clip.js   Exit code 0 = all checks pass.
'use strict';
const path=require('path'),assert=require('assert');
const ROOT=path.join(__dirname,'..');
globalThis.window=globalThis;
globalThis.BladeGeometry=require(path.join(ROOT,'web','geometry.js'));
globalThis.document={documentElement:{dataset:{theme:'light'}}};
globalThis.performance=globalThis.performance||{now:()=>Date.now()};
globalThis.TBRender={util:{computeNormals:(P,I)=>new Float32Array(P.length)}};
require(path.join(ROOT,'web','renderer.js'));
const {planes,polyline}=window.MetalClip,TOL=1e-12;
let passed=0;const ok=(name)=>{passed++;console.log('PASS',name)};
const f=(q,p)=>q[0]*p[0]+q[1]*p[1]+q[2]*p[2]+q[3];
const near=(a,b,t=TOL)=>Math.abs(a-b)<=t;

// (a) axial: S = 50 mm, zc = 20 mm, cut at z = 30 mm. Normalised z of a point at z mm is (z - zc) / S.
{const S=50,zc=20,nz=z=>[0,0,(z-zc)/S];
 let [q]=planes({axial:{z:30,keep:'below'}},S,zc,0);
 assert(f(q,nz(31))>0&&f(q,nz(29))<0&&near(f(q,nz(30)),0),'axial keep below');
 [q]=planes({axial:{z:30,keep:'above'}},S,zc,0);
 assert(f(q,nz(31))<0&&f(q,nz(29))>0,'axial keep above');
 assert.strictEqual(planes(null,S,zc,0).length,0);assert.strictEqual(planes({axial:null,meridional:null},S,zc,0).length,0);
 ok('a_axial')}

// (b) meridional, theta = 30 deg in the view frame, spin 50 deg. A model point p is at Rz(spin) p in the view frame.
{const th=30*Math.PI/180,spin=50*Math.PI/180,rz=(a,p)=>[Math.cos(a)*p[0]-Math.sin(a)*p[1],Math.sin(a)*p[0]+Math.cos(a)*p[1],p[2]];
 const [q]=planes({meridional:{theta:th}},40,5,spin),model=view=>rz(-spin,view);
 assert(f(q,model([Math.cos(th),Math.sin(th),0.3]))>0,'the half toward theta is cut');
 assert(f(q,model([-Math.cos(th),-Math.sin(th),-0.2]))<0,'the other half stays');
 assert(near(f(q,model([-Math.sin(th),Math.cos(th),0.7])),0,1e-12)&&near(f(q,[0,0,5]),0),'the plane holds the axis');
 // Fixed in the view frame: the same view point is cut for every spin angle.
 for(let s of [0,1,2.5,-4]){const [qs]=planes({meridional:{theta:th}},40,5,s);assert(f(qs,rz(-s,[Math.cos(th),Math.sin(th),0]))>0)}
 assert.strictEqual(planes({axial:{z:0,keep:'below'},meridional:{theta:0}},1,0,0).length,2);
 ok('b_meridional')}

// (c) polylines: z from -1 to 1 cut at z = 0 (keep below) ends at the crossing; out-in-out keeps the middle part.
{const q=[0,0,1,0],line=[[0,0,-1],[0,0,-.5],[0,0,.5],[0,0,1]];
 let runs=polyline(line,[q]);assert.strictEqual(runs.length,1);assert.deepStrictEqual(runs[0].slice(0,2),line.slice(0,2));assert(near(runs[0][2][2],0));
 runs=polyline([[1,0,1],[1,0,-1],[2,0,-1],[2,0,1]],[q]);assert.strictEqual(runs.length,1);
 assert(near(runs[0][0][2],0)&&near(runs[0][0][0],1)&&near(runs[0].at(-1)[2],0)&&near(runs[0].at(-1)[0],2));
 assert.strictEqual(polyline([[0,0,1],[0,0,2]],[q]).length,0);
 assert.deepStrictEqual(polyline(line,[]),[line]);
 runs=polyline([[-1,0,-1],[1,0,-1],[1,0,1]],[q,[1,0,0,0]]);// both planes: keep z <= 0 and x <= 0
 assert.strictEqual(runs.length,1);assert(runs[0].every(p=>p[2]<=1e-12&&p[0]<=1e-12));
 ok('c_polyline')}

// One square patch (2 triangles, 4 vertices).
const square=(z)=>({P:[0,0,z,1,0,z,1,1,z,0,1,z],N:[0,0,1,0,0,1,0,0,1,0,0,1],I:[0,1,2,0,2,3]});

// (d) colour values per vertex.
{const m=new window.MetalMesh();m.add(square(0));assert.strictEqual(m.T,null,'no colour value until a group has one');
 m.add(square(1),0,.5);m.add(square(2));
 assert.deepStrictEqual(m.T,[-1,-1,-1,-1,.5,.5,.5,.5,-1,-1,-1,-1]);
 ok('d_colour_values')}

// A metal renderer on a stub canvas and a stub TBRender that keeps what it is given.
function renderer(){const got={};const R={gl:null,setMesh:x=>got.mesh=x,setGlass:x=>got.glass=x,draw:(v,s)=>got.style=s};
 const r=Object.create(window.MetalBladeRenderer.prototype);Object.assign(r,{canvas:{clientWidth:100,clientHeight:100},R,S:1,zc:0,lines:[],points:[],spinAngle:0,spinDir:1,stats:{},render:'shaded',yaw:-.75,pitch:.58,distance:260,target:[0,0,0]});
 return [r,got]}

// (e) see-through parts by colour, in rank order, as index ranges of one mesh.
{const m=new window.MetalMesh(),shroud=[.6,.6,.6,.3],blue=[0,0,1,.5];
 m.add(square(0));
 m.glassPart(shroud,3).add(square(5));m.glassPart(blue,1).add(square(3));m.glassPart(blue,1).add(square(4));m.glassPart(null,0).add(square(6));
 assert.strictEqual(m.glassParts.length,3,'same colour, same part');
 const [r,got]=renderer();r.apply(m,false);
 const g=got.glass;assert.deepStrictEqual(g.ranges.map(x=>x.color),[null,blue,shroud],'rank order');
 assert.deepStrictEqual(g.ranges.map(x=>[x.first,x.count]),[[0,6],[6,12],[18,6]]);
 assert.strictEqual(g.indices.length,24);assert.strictEqual(r.stats.glass_parts,3);
 // the vertices of each range belong to its own squares: z of part "blue" is 3 or 4 (normalised with S and zc of the whole)
 const z=k=>Math.round((g.positions[3*k+2]*r.S+r.zc)*1e6)/1e6,zs=a=>[...new Set(Array.from(g.indices.slice(a.first,a.first+a.count),z))].sort();
 assert.deepStrictEqual(zs(g.ranges[1]),[3,4]);assert.deepStrictEqual(zs(g.ranges[2]),[5]);
 ok('e_glass_parts')}

// (f) paint and tint; (g) clip and axis in the style.
{const [r]=renderer(),red=[1,0,0];
 let s=r.style();assert.strictEqual(s.mode,'metal');assert.strictEqual(s.clip,undefined);assert.strictEqual(s.axis,false);
 r.paint=[null,null,red,null];s=r.style();
 assert.strictEqual(s.mode,'ramp');assert.deepStrictEqual(s.hubColor,s.base);assert.deepStrictEqual(s.ramp[2],red);
 assert.deepStrictEqual(s.ramp[0],s.base);assert.deepStrictEqual(s.ramp[3],s.base);assert.strictEqual(s.ramp.length,5);
 r.tint={fluid:[0,1,0],solid:[.5,.5,.5]};s=r.style();assert.deepStrictEqual(s.hubColor,[.5,.5,.5],'the preview tint wins');
 r.tint=null;r.paint=[null,null,null,null];assert.strictEqual(r.style().mode,'metal');
 r.clip={axial:{z:1,keep:'below'},meridional:null};r.axis=true;s=r.style();
 assert.strictEqual(s.clip.length,1);assert.strictEqual(s.axis,true);assert.strictEqual(s.axisColor.length,4);
 ok('f_g_style')}

console.log(passed+' checks passed');
