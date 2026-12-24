/* Small offline WebGL renderer; no CDN, package manager or external JS required. */
(function(root){
'use strict';
const {V}=root.BladeGeometry;
const I=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function mul(a,b){let o=Array(16).fill(0);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o}
function look(eye,at){let z=V.unit(V.sub(eye,at)),x=V.unit(V.cross([0,0,1],z)),y=V.cross(z,x);return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-V.dot(x,eye),-V.dot(y,eye),-V.dot(z,eye),1]}
// The fit distance is set for a square view. A view narrower than it is tall sees less across, so move back by height / width.
function fitScale(c){let w=c&&c.clientWidth,h=c&&c.clientHeight;return w&&h?Math.max(1,h/w):1}
function persp(fov,aspect,n,f){let t=1/Math.tan(fov/2);return[t/aspect,0,0,0,0,t,0,0,0,0,(f+n)/(n-f),-1,0,0,2*f*n/(n-f),0]}
function rz(a){let c=Math.cos(a),s=Math.sin(a);return[c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]}
class BladeRenderer{
 constructor(canvas){
  this.canvas=canvas;this.gl=canvas.getContext('webgl',{antialias:true,alpha:true,preserveDrawingBuffer:true});
  if(!this.gl)return new SoftwareBladeRenderer(canvas);
  this.mode='webgl';
  const gl=this.gl;
  const vs=`attribute vec3 aPos;attribute vec3 aNormal;uniform mat4 uVP;uniform mat4 uModel;varying vec3 vNormal;varying vec3 vPos;void main(){vec4 p=uModel*vec4(aPos,1.0);vPos=p.xyz;vNormal=mat3(uModel)*aNormal;gl_Position=uVP*p;}`;
  const fs=`precision mediump float;varying vec3 vNormal;varying vec3 vPos;uniform vec3 uColor;uniform vec3 uEye;uniform float uAlpha;uniform float uLine;void main(){vec3 n=normalize(vNormal),v=normalize(uEye-vPos);if(dot(n,v)<0.0)n=-n;vec3 l=normalize(vec3(-.4,-.6,1.0));float diff=max(dot(n,l),0.0);float rim=pow(1.0-max(dot(n,v),0.0),2.0);float spec=pow(max(dot(n,normalize(l+v)),0.0),40.0);vec3 c=uColor*(.42+.58*diff)+vec3(.20)*spec+vec3(.10,.17,.19)*rim;if(uLine>.5)c=uColor;gl_FragColor=vec4(c,uAlpha);}`;
  const sh=(t,s)=>{let h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));return h};
  this.program=gl.createProgram();gl.attachShader(this.program,sh(gl.VERTEX_SHADER,vs));gl.attachShader(this.program,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(this.program);if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.program));
  this.loc={};for(let x of ['uVP','uModel','uColor','uEye','uAlpha','uLine'])this.loc[x]=gl.getUniformLocation(this.program,x);
  this.aP=gl.getAttribLocation(this.program,'aPos');this.aN=gl.getAttribLocation(this.program,'aNormal');
  this.yaw=-.75;this.pitch=.58;this.distance=260;this.target=[0,0,20];this.objects=[];this.wire=false;
  let drag=null;
  canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey}});
  canvas.addEventListener('pointermove',e=>{if(!drag)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;if(drag.pan){let right=[-Math.sin(this.yaw),Math.cos(this.yaw),0],up=V.cross(this.direction(),right);this.target=V.add(this.target,V.add(V.mul(right,-dx*this.distance/900),V.mul(up,dy*this.distance/900)))}else{this.yaw-=dx*.008;this.pitch=Math.max(-1.48,Math.min(1.48,this.pitch+dy*.008))}this.draw()});
  const stop=()=>drag=null;canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('wheel',e=>{e.preventDefault();this.distance=Math.max(3,Math.min(2e5,this.distance*Math.exp(e.deltaY*.001)));this.draw()},{passive:false});
  canvas.addEventListener('dblclick',()=>this.fit());
  new ResizeObserver(()=>this.draw()).observe(canvas);
 }
 direction(){return[Math.cos(this.yaw)*Math.cos(this.pitch),Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch)]}
 dispose(){let gl=this.gl;for(let o of this.objects){gl.deleteBuffer(o.bp);gl.deleteBuffer(o.bn)}this.objects=[]}
 add(mesh,color,alpha=1,angle=0,lines=false){color=window.TBTheme.rgb(color);let gl=this.gl,bp=gl.createBuffer(),bn=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,bp);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.p),gl.STATIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,bn);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.n||mesh.p.map(()=>0)),gl.STATIC_DRAW);this.objects.push({bp,bn,count:mesh.p.length/3,color,alpha,model:rz(angle),lines})}
 fit(){if(this.bounds){let {radius,zmin,zmax}=this.bounds;this.target=[0,0,(zmin+zmax)/2];this.distance=Math.max(radius*3.4,(zmax-zmin)*3,40)*fitScale(this.canvas)}this.draw()}
 view(which){if(which==='top'){this.pitch=1.48;this.yaw=-Math.PI/2}else if(which==='side'){this.pitch=.005;this.yaw=-Math.PI/2}else{this.pitch=this.isoPitch||.58;this.yaw=-.75}this.fit()}
 draw(){
  let gl=this.gl,c=this.canvas,dpr=Math.min(window.devicePixelRatio||1,2),w=Math.round(c.clientWidth*dpr),h=Math.round(c.clientHeight*dpr);if(!w||!h)return;if(c.width!==w||c.height!==h){c.width=w;c.height=h}gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.useProgram(this.program);
  let eye=V.add(this.target,V.mul(this.direction(),this.distance)),vp=mul(persp(.68,w/h,.05,Math.max(1e5,this.distance*10)),look(eye,this.target));gl.uniformMatrix4fv(this.loc.uVP,false,new Float32Array(vp));gl.uniform3fv(this.loc.uEye,eye);gl.enableVertexAttribArray(this.aP);gl.enableVertexAttribArray(this.aN);
  for(let o of this.objects){gl.depthMask(o.alpha>.95);gl.bindBuffer(gl.ARRAY_BUFFER,o.bp);gl.vertexAttribPointer(this.aP,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,o.bn);gl.vertexAttribPointer(this.aN,3,gl.FLOAT,false,0,0);gl.uniformMatrix4fv(this.loc.uModel,false,new Float32Array(mul(rz(this.spinAngle||0),o.model)));gl.uniform3fv(this.loc.uColor,o.color);gl.uniform1f(this.loc.uAlpha,o.alpha);gl.uniform1f(this.loc.uLine,o.lines?1:0);gl.drawArrays(o.lines?gl.LINES:gl.TRIANGLES,0,o.count)}gl.depthMask(true);
 }
}

class SoftwareBladeRenderer {
 constructor(canvas){
  this.canvas=canvas;this.ctx=canvas.getContext('2d');this.mode='software';
  this.yaw=-.75;this.pitch=.58;this.distance=260;this.target=[0,0,20];this.objects=[];
  let drag=null;
  canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey}});
  canvas.addEventListener('pointermove',e=>{if(!drag)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;if(drag.pan){let right=[-Math.sin(this.yaw),Math.cos(this.yaw),0],up=V.cross(this.direction(),right);this.target=V.add(this.target,V.add(V.mul(right,-dx*this.distance/900),V.mul(up,dy*this.distance/900)))}else{this.yaw-=dx*.008;this.pitch=Math.max(-1.48,Math.min(1.48,this.pitch+dy*.008))}this.draw()});
  canvas.addEventListener('pointerup',()=>drag=null);canvas.addEventListener('pointercancel',()=>drag=null);canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('wheel',e=>{e.preventDefault();this.distance=Math.max(3,Math.min(2e5,this.distance*Math.exp(e.deltaY*.001)));this.draw()},{passive:false});canvas.addEventListener('dblclick',()=>this.fit());
  new ResizeObserver(()=>this.draw()).observe(canvas);
 }
 direction(){return[Math.cos(this.yaw)*Math.cos(this.pitch),Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch)]}
 dispose(){this.objects=[]}
 add(mesh,color,alpha=1,angle=0,lines=false){color=window.TBTheme.rgb(color);this.objects.push({mesh,color,alpha,angle,lines})}
 fit(){if(this.bounds){let {radius,zmin,zmax}=this.bounds;this.target=[0,0,(zmin+zmax)/2];this.distance=Math.max(radius*3.4,(zmax-zmin)*3,40)*fitScale(this.canvas)}this.draw()}
 view(which){if(which==='top'){this.pitch=1.48;this.yaw=-Math.PI/2}else if(which==='side'){this.pitch=.005;this.yaw=-Math.PI/2}else{this.pitch=this.isoPitch||.58;this.yaw=-.75}this.fit()}
 draw(){
  let canvas=this.canvas,c=this.ctx,w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(window.devicePixelRatio||1,1.5);if(!w||!h)return;
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
  let dir=this.direction(),eye=V.add(this.target,V.mul(dir,this.distance)),right=V.unit(V.cross([0,0,1],dir)),up=V.cross(dir,right),scale=h/2/Math.tan(.34),light=V.unit([-.4,-.6,1]),items=[];
  const project=p=>{let q=V.sub(p,eye),z=-V.dot(q,dir);return[w/2+V.dot(q,right)*scale/z,h/2-V.dot(q,up)*scale/z,z]};
  for(let obj of this.objects){let {mesh,color,alpha,angle,lines}=obj,co=Math.cos(angle+(this.spinAngle||0)),si=Math.sin(angle+(this.spinAngle||0)),rot=p=>[co*p[0]-si*p[1],si*p[0]+co*p[1],p[2]],step=lines?6:9;
   for(let i=0;i<mesh.p.length;i+=step){let points=[];for(let j=0;j<step;j+=3)points.push(project(rot(mesh.p.slice(i+j,i+j+3))));if(points.some(p=>p[2]<=.1))continue;let shade=1;
    if(!lines){let normal=rot(mesh.n.slice(i,i+3));if(V.dot(normal,dir)<0)normal=V.mul(normal,-1);shade=.45+.55*Math.max(0,V.dot(normal,light))}
    items.push({points,depth:points.reduce((s,p)=>s+p[2],0)/points.length,alpha,lines,fill:'rgb('+color.map(x=>Math.min(255,Math.round(255*x*shade))).join(',')+')'});
   }
  }
  items.sort((a,b)=>b.depth-a.depth);
  for(let item of items){c.globalAlpha=item.alpha;c.beginPath();item.points.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.strokeStyle=item.fill;if(item.lines){c.lineWidth=.65;c.stroke()}else{c.closePath();c.fillStyle=item.fill;c.fill();c.lineWidth=.4;c.stroke()}}
  c.globalAlpha=1;
 }
}
root.BladeRenderer=BladeRenderer;
/* Spin: the model turns about +Z at a fixed display rate; spinDir +1 = +theta. All renderers share it.
   spinVisible() is asked every frame; when it answers false the spin stops and onSpinStop() runs. */
const SPIN_RATE=2*Math.PI/8; // rad/s, one turn in 8 s (a display rate, not the design speed)
const Spin={
 setSpin(on,dir){if(dir)this.spinDir=dir<0?-1:1;if(!this.spinDir)this.spinDir=1;this.spinAngle=this.spinAngle||0;on=!!on;if(on===!!this.spinning){this.draw();return}this.spinning=on;
  if(!on){cancelAnimationFrame(this.spinFrame);this.draw();return}
  let last=performance.now();const tick=t=>{if(!this.spinning)return;if(this.spinVisible&&!this.spinVisible()){this.spinning=false;if(this.onSpinStop)this.onSpinStop();return}
   this.spinAngle+=this.spinDir*SPIN_RATE*Math.max(0,Math.min(.1,(t-last)/1000));last=t;this.draw();this.spinFrame=requestAnimationFrame(tick)};
  this.spinFrame=requestAnimationFrame(tick)}
};
Object.assign(BladeRenderer.prototype,Spin);Object.assign(SoftwareBladeRenderer.prototype,Spin);

/* Closed-solid mesh pieces for the metal view. Each patch is an indexed grid with its own smooth normals,
   so edges between patches stay sharp. ref(j,i) is a vector out of the solid at that vertex; the winding
   (and so the normal) is flipped when the normals point against it. wrap joins the last column to the first. */
function patch(grid,ref,wrap){
 let nr=grid.length,nc=grid[0].length,P=new Float32Array(nr*nc*3),I=[];
 grid.forEach((row,j)=>row.forEach((p,i)=>P.set(p,(j*nc+i)*3)));
 for(let j=0;j<nr-1;j++)for(let i=0;i<(wrap?nc:nc-1);i++){let a=j*nc+i,b=j*nc+(i+1)%nc;I.push(a,a+nc,b+nc,a,b+nc,b)}
 I=new Uint32Array(I);let N=root.TBRender.util.computeNormals(P,I),s=0;
 for(let j=0;j<nr;j++)for(let i=0;i<nc;i++){let r=ref(j,i),k=(j*nc+i)*3;s+=N[k]*r[0]+N[k+1]*r[1]+N[k+2]*r[2]}
 if(s<0){for(let k=0;k<I.length;k+=3){let t=I[k+1];I[k+1]=I[k+2];I[k+2]=t}for(let k=0;k<N.length;k++)N[k]=-N[k]}
 return{P,N,I};
}
// Thin flat blade faces (hub and shroud ends, square LE / TE) get a normal tilt in MetalMesh.add.
const lifted=p=>(p.lift=.6,p);
const pick=(n,step)=>{let a=[];for(let i=0;i<n;i+=step)a.push(i);if(a.at(-1)!==n-1)a.push(n-1);return a};
// One blade from the sampled geometry g (BladeGeometry.sample): pressure and suction sides, rounded edges as one
// smooth loop when both edge caps exist, flat end faces at hub and shroud. step > 1 thins the grid (quick preview).
function bladePatches(g,step=1){
 let sg=root.BladeGeometry.surfaceGrids(g),rows=pick(sg[0].length,step),cols=pick(sg[0][0].length,step),
  plus=rows.map(j=>cols.map(i=>sg[0][j][i])),minus=rows.map(j=>cols.map(i=>sg[1][j][i])),nr=plus.length,nc=cols.length,out=[];
 const side=(a,b)=>(j,i)=>V.sub(a[j][i],b[j][i]);
 if(g.le_cap&&g.te_cap){
  let ring=plus.map((row,j)=>row.slice().reverse().concat(minus[j].slice(1,-1)));
  out.push(patch(ring,(j,i)=>i<nc?V.sub(plus[j][nc-1-i],minus[j][nc-1-i]):V.sub(minus[j][i-nc+1],plus[j][i-nc+1]),true));
 }else{
  out.push(patch(plus,side(plus,minus)),patch(minus,side(minus,plus)));
  if(!g.le_cap)out.push(lifted(patch(plus.map((r,j)=>[r[0],minus[j][0]]),j=>V.sub(plus[j][0],plus[j][1]))));
  if(!g.te_cap)out.push(lifted(patch(plus.map((r,j)=>[r.at(-1),minus[j].at(-1)]),j=>V.sub(plus[j].at(-1),plus[j].at(-2)))));
 }
 out.push(lifted(patch([plus[0],minus[0]],(j,i)=>V.sub(plus[0][i],plus[1][i]))),lifted(patch([plus[nr-1],minus[nr-1]],(j,i)=>V.sub(plus[nr-1][i],plus[nr-2][i]))));
 return out;
}
// A hub or shroud wall: the meridional curve f (u -> [z, r]) revolved about +Z, given a thickness th (mm) on the side
// away from the other wall fo, and closed at both ends.
function wallPatches(f,fo,th,step=1){
 let us=Array.from({length:Math.ceil(40/step)+1},(_,k,a)=>k/Math.ceil(40/step)),M=step>1?40:72,ts=Array.from({length:M},(_,k)=>k*2*Math.PI/M);
 let prof=us.map(u=>{let p=f(u),q=fo(u),n=[p[0]-q[0],p[1]-q[1]],l=Math.hypot(n[0],n[1])||1;n=[n[0]/l,n[1]/l];return{p,n,b:[p[0]+n[0]*th,Math.max(0,p[1]+n[1]*th)]}});
 const ring=zr=>ts.map(t=>[zr[1]*Math.cos(t),zr[1]*Math.sin(t),zr[0]]),dir=(v,t)=>[v[1]*Math.cos(t),v[1]*Math.sin(t),v[0]];
 const tan=k=>{let a=prof[Math.max(0,k-1)].p,b=prof[Math.min(prof.length-1,k+1)].p;return[b[0]-a[0],b[1]-a[1]]},L=prof.length-1;
 return[patch(prof.map(x=>ring(x.p)),(j,i)=>V.mul(dir(prof[j].n,ts[i]),-1),true),patch(prof.map(x=>ring(x.b)),(j,i)=>dir(prof[j].n,ts[i]),true),
  patch([ring(prof[0].p),ring(prof[0].b)],(j,i)=>V.mul(dir(tan(0),ts[i]),-1),true),patch([ring(prof[L].p),ring(prof[L].b)],(j,i)=>dir(tan(L),ts[i]),true)];
}
// Triangle soup (for example the re-imported STEP preview) welded to an indexed mesh with smooth normals.
function soupPatch(p){let key=new Map(),P=[],I=[];for(let k=0;k<p.length;k+=3){let s=p[k].toFixed(4)+','+p[k+1].toFixed(4)+','+p[k+2].toFixed(4),i=key.get(s);if(i===undefined){i=P.length/3;key.set(s,i);P.push(p[k],p[k+1],p[k+2])}I.push(i)}
 P=new Float32Array(P);I=new Uint32Array(I);return{P,N:root.TBRender.util.computeNormals(P,I),I}}
// Collects patches, each copied at a rotation angle about +Z, into one mesh (mm).
class MetalMesh{
 constructor(){this.P=[];this.N=[];this.I=[];this.lines=[];this.points=[];this.T=null}
 // pt.lift > 0 tilts the normals toward +Z: thin faces that face sideways (blade end faces) then reflect the
 // overhead light of the studio environment instead of the dark floor. t >= 0 is the colour value of the
 // patch (style ramp, as in addBody); t < 0 keeps the steel colour.
 add(pt,angle=0,t=-1){let c=Math.cos(angle),s=Math.sin(angle),o=this.P.length/3,P=pt.P,N=pt.N,up=pt.lift||0;
  for(let k=0;k<P.length;k+=3){let x=c*N[k]-s*N[k+1],y=s*N[k]+c*N[k+1],z=N[k+2]+up,l=up?Math.hypot(x,y,z)||1:1;this.P.push(c*P[k]-s*P[k+1],s*P[k]+c*P[k+1],P[k+2]);this.N.push(x/l,y/l,z/l)}for(let i=0;i<pt.I.length;i++)this.I.push(pt.I[i]+o);
  if(t>=0&&!this.T)this.T=[];if(this.T){while(this.T.length<o)this.T.push(-1);while(this.T.length<this.P.length/3)this.T.push(t)}}
 // One indexed body (positions and indices in mm) with smooth normals and a colour value t per vertex:
 // t < 0 draws in the style hubColor, t >= 0 in the style ramp (TBRender ramp mode).
 addBody(positions,indices,t){let o=this.P.length/3,P=Float32Array.from(positions),I=Uint32Array.from(indices),N=root.TBRender.util.computeNormals(P,I);
  if(!this.T)this.T=[];this.pad();for(let k=0;k<P.length;k++){this.P.push(P[k]);this.N.push(N[k])}for(let i=0;i<I.length;i++)this.I.push(I[i]+o);for(let k=0;k<P.length/3;k++)this.T.push(t)}
 // A see-through part (for example the translucent shroud): a MetalMesh drawn blended over this one. color [r,g,b,a]
 // or null (the style glass colour); patches with the same colour share a part. Parts are drawn by rank, low first.
 glassPart(color=null,rank=0){let key=color?color.join():'',list=this.glassParts||(this.glassParts=[]),p=list.find(q=>q.key===key);
  if(!p){p={key,color,rank,mesh:new MetalMesh()};list.push(p)}return p.mesh}
 // Points (for example the sampled blade surface points) drawn as dots over the metal, rotated by angle.
 addPoints(pts,color,angle=0){let c=Math.cos(angle),s=Math.sin(angle);this.points.push({pts:pts.map(p=>[c*p[0]-s*p[1],s*p[0]+c*p[1],p[2]]),color})}
 pad(){if(this.T)while(this.T.length<this.P.length/3)this.T.push(-1)}
 // Polylines (camber, wire) drawn over the metal: grid rows and columns, rotated by angle.
 addGrid(grid,color,angle=0,alpha=1){let c=Math.cos(angle),s=Math.sin(angle),r=p=>[c*p[0]-s*p[1],s*p[0]+c*p[1],p[2]];for(let row of grid)this.lines.push({pts:row.map(r),color,alpha});for(let i=0;i<grid[0].length;i++)this.lines.push({pts:grid.map(row=>r(row[i])),color,alpha})}
}

/* Metal view: TBRender (web/metal.js) draws the runner as one steel part with soft shadow and baked ambient occlusion.
   Camera fields match BladeRenderer (yaw, pitch, distance and target in mm), so commands and tests read the same state.
   TBRender is orthographic and expects a runner radius near 1: positions are divided by S (largest radius, mm) and
   shifted so the middle axial position is at z = 0. The zoom matches the perspective view at the target distance. */
const TAN=Math.tan(.34);
/* Cut planes. clip = {axial: {z (mm), keep: 'below' | 'above'} | null, meridional: {theta (rad)} | null} is fixed in the view
   frame: the runner turns under it while it spins. The meridional plane holds the +Z axis and cuts away the half toward theta.
   clipPlanes gives each plane as [a,b,c,d] in the frame of the TBRender positions (x/S, y/S, (z-zc)/S, before the spin);
   a point p is cut away where a*p[0]+b*p[1]+c*p[2]+d > 0. */
function clipPlanes(clip,S,zc,spin){let out=[];if(!clip)return out;
 if(clip.axial){let s=clip.axial.keep==='above'?-1:1;out.push([0,0,s,s*(zc-clip.axial.z)/S])}
 if(clip.meridional){let a=clip.meridional.theta-(spin||0);out.push([Math.cos(a),Math.sin(a),0,0])}
 return out}
const planeSide=(q,p)=>q[0]*p[0]+q[1]*p[1]+q[2]*p[2]+q[3];
// The parts of a polyline that no plane cuts away; a segment that crosses a plane ends at the crossing point.
function clipPolyline(pts,planes){let runs=[pts];
 for(let q of planes){let next=[];for(let poly of runs){let run=[];
   for(let i=0;i<poly.length;i++){let p=poly[i],fp=planeSide(q,p);
    if(i>0){let a=poly[i-1],fa=planeSide(q,a);if((fa>0)!==(fp>0)){let t=fa/(fa-fp);run.push(a.map((x,k)=>x+t*(p[k]-x)));if(fp>0){next.push(run);run=[]}}}
    if(fp<=0)run.push(p)}
   next.push(run)}
  runs=next.filter(r=>r.length>1)}
 return runs}
function bindOrbit(r,canvas){
 let drag=null;
 canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey}});
 canvas.addEventListener('pointermove',e=>{if(!drag)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;if(drag.pan){let right=[-Math.sin(r.yaw),Math.cos(r.yaw),0],up=V.cross(r.direction(),right);r.target=V.add(r.target,V.add(V.mul(right,-dx*r.distance/900),V.mul(up,dy*r.distance/900)))}else{r.yaw-=dx*.008;r.pitch=Math.max(-1.48,Math.min(1.48,r.pitch+dy*.008))}r.draw()});
 const stop=()=>drag=null;canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('wheel',e=>{e.preventDefault();r.distance=Math.max(3,Math.min(2e5,r.distance*Math.exp(e.deltaY*.001)));r.draw()},{passive:false});
 canvas.addEventListener('dblclick',()=>r.fit());
 new ResizeObserver(()=>r.draw()).observe(canvas);
}
class MetalBladeRenderer{
 constructor(canvas,R){this.canvas=canvas;this.R=R;this.mode='metal';this.yaw=-.75;this.pitch=.58;this.distance=260;this.target=[0,0,20];this.objects=[];this.gl=R.gl;this.S=1;this.zc=0;this.lines=[];this.spinAngle=0;this.spinDir=1;this.stats={};this.render='shaded';bindOrbit(this,canvas)}
 direction(){return[Math.cos(this.yaw)*Math.cos(this.pitch),Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch)]}
 dispose(){}
 add(){} // the metal view takes whole meshes through setSource
 fit(){if(this.bounds){let {radius,zmin,zmax}=this.bounds;this.target=[0,0,(zmin+zmax)/2];this.distance=Math.max(radius*3.4,(zmax-zmin)*3,40)*fitScale(this.canvas)}this.draw()}
 view(which){if(which==='top'){this.pitch=1.48;this.yaw=-Math.PI/2}else if(which==='side'){this.pitch=.005;this.yaw=-Math.PI/2}else{this.pitch=this.isoPitch||.58;this.yaw=-.75}this.fit()}
 // build(step) returns a MetalMesh. While changes come faster than 250 ms apart, a thinned mesh (step 2) is shown,
 // and the full mesh is built and baked 250 ms after the last change.
 setSource(build){this.build=build;let now=performance.now(),busy=now-(this.lastSource||-1e9)<250;this.lastSource=now;clearTimeout(this.bakeTimer);
  if(busy){this.apply(build(2),true);this.bakeTimer=setTimeout(()=>{this.bakeTimer=0;this.apply(this.build(1),false);this.draw()},250)}else this.apply(build(1),false)}
 apply(m,quick){let glass=null,ranges=[];
  // The see-through parts become one mesh; each part keeps its index range and colour, in rank order.
  if(m.glassParts){glass=new MetalMesh();for(let q of m.glassParts.slice().sort((a,b)=>a.rank-b.rank)){let first=glass.I.length;glass.add(q.mesh);ranges.push({first,count:glass.I.length-first,color:q.color})}}
  let P=m.P,n=P.length/3,G=glass?glass.P:[],S=1e-9,zmin=Infinity,zmax=-Infinity;for(let Q of [P,G])for(let k=0;k<Q.length;k+=3){S=Math.max(S,Math.hypot(Q[k],Q[k+1]));zmin=Math.min(zmin,Q[k+2]);zmax=Math.max(zmax,Q[k+2])}
  if(n||G.length){this.S=S;this.zc=(zmin+zmax)/2}const u=p=>[p[0]/this.S,p[1]/this.S,(p[2]-this.zc)/this.S];
  let pos=new Float32Array(P.length);for(let k=0;k<P.length;k+=3)pos.set(u([P[k],P[k+1],P[k+2]]),k);
  let t0=performance.now();this.R.setMesh(n?{positions:pos,normals:new Float32Array(m.N),indices:new Uint32Array(m.I),t:m.T&&m.T.length===n?new Float32Array(m.T):undefined}:null);
  let gp=new Float32Array(G.length);for(let k=0;k<G.length;k+=3)gp.set(u([G[k],G[k+1],G[k+2]]),k);if(this.R.setGlass)this.R.setGlass(G.length?{positions:gp,normals:new Float32Array(glass.N),indices:new Uint32Array(glass.I),ranges}:null);
  this.lines=m.lines.map(l=>({pts:l.pts.map(u),color:l.color,alpha:l.alpha}));this.points=m.points.map(q=>({pts:q.pts.map(u),color:q.color}));
  this.stats={vertices:n,triangles:m.I.length/3,glass_triangles:glass?glass.I.length/3:0,glass_parts:ranges.length,points:this.points.reduce((s,q)=>s+q.pts.length,0),bake_ms:Math.round(performance.now()-t0),quick:!!quick}}
 cam(){let h=this.canvas.clientHeight||1,zoom=h/2/(this.distance*TAN)*this.S,a=-this.yaw-Math.PI/2,el=this.pitch,T=[this.target[0]/this.S,this.target[1]/this.S,(this.target[2]-this.zc)/this.S],
  xs=T[0]*Math.cos(a)-T[1]*Math.sin(a),yp=T[0]*Math.sin(a)+T[1]*Math.cos(a);return{yaw:a+(this.spinAngle||0),yawCam:a,el,zoom,px:-xs*zoom,py:(yp*Math.sin(el)+T[2]*Math.cos(el))*zoom}}
 // tint {fluid, solid, ramp?, glass?} (export preview): ramp mode, solid bodies (t < 0) in hubColor, other bodies by ramp(t);
 // glass [r,g,b,a] colours the see-through part (translucent preview bodies).
 // paint (design view): up to 4 colours [r,g,b] or null; a patch added with t = 0, .25, .5, .75 takes colour 0..3, the others stay steel.
 // clip (see clipPlanes) and axis (the +Z axis line) apply to both views.
 style(){let dark=document.documentElement.dataset.theme==='dark',t=this.tint,s={mode:'metal',lighting:'camera',render:this.render,wireColor:dark?[.78,.81,.86,1]:[.22,.24,.28,1],base:[.62,.63,.64],roughness:.32,bg:null,shadow:true,axis:!!this.axis,
  axisColor:dark?[.78,.81,.86,.9]:[.25,.27,.3,.9],glass:dark?[.8,.84,.9,.26]:[.62,.66,.72,.3],arrows:this.spinning?{dir:this.spinDir,color:dark?[.86,.9,1,.5]:[.42,.55,.78,.38]}:null};
  let planes=clipPlanes(this.clip,this.S,this.zc,this.spinAngle);if(planes.length)s.clip=planes;
  if(t)Object.assign(s,{mode:'ramp',hubColor:t.solid,ramp:t.ramp||[t.fluid,t.fluid,t.fluid,t.fluid,t.fluid],roughness:.5},t.glass?{glass:t.glass}:{});
  else if(this.paint&&this.paint.some(Boolean)){let p=[0,1,2,3].map(i=>this.paint[i]||s.base);Object.assign(s,{mode:'ramp',hubColor:s.base,ramp:[...p,p[3]]})}
  return s}
 draw(){if(!this.canvas.clientWidth||!this.canvas.clientHeight)return;this.R.draw(this.cam(),this.style());this.drawLines()}
 // Camber and wire lines and points on a 2D canvas over the WebGL canvas, same orthographic projection, no depth test.
 // The cut planes remove them as they remove the surfaces.
 drawLines(){let L=this.lines,Q=this.points||[],o=this.overlay,c=this.canvas;if(!L.length&&!Q.length){if(o)o.style.display='none';return}
  if(!o){o=this.overlay=document.createElement('canvas');o.className='metallines';o.setAttribute('aria-hidden','true');o.style.cssText='position:absolute;pointer-events:none'}
  if(o.parentElement!==c.parentElement||o.previousElementSibling!==c)c.after(o);
  let w=c.clientWidth,h=c.clientHeight,dpr=Math.min(window.devicePixelRatio||1,2),v=this.cam(),ca=Math.cos(v.yaw),sa=Math.sin(v.yaw),se=Math.sin(v.el),ce=Math.cos(v.el);
  Object.assign(o.style,{display:'',left:c.offsetLeft+'px',top:c.offsetTop+'px',width:w+'px',height:h+'px'});if(o.width!==Math.round(w*dpr))o.width=Math.round(w*dpr);if(o.height!==Math.round(h*dpr))o.height=Math.round(h*dpr);
  let x=o.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);x.lineWidth=.8;
  const sxy=p=>{let X=p[0]*ca-p[1]*sa,Y=p[0]*sa+p[1]*ca;return[w/2+v.px+X*v.zoom,h/2+v.py-(Y*se+p[2]*ce)*v.zoom]},planes=clipPlanes(this.clip,this.S,this.zc,this.spinAngle);
  for(let ln of L){x.strokeStyle=ln.color;x.globalAlpha=ln.alpha;x.beginPath();for(let run of planes.length?clipPolyline(ln.pts,planes):[ln.pts])run.forEach((p,i)=>{let [sx,sy]=sxy(p);i?x.lineTo(sx,sy):x.moveTo(sx,sy)});x.stroke()}x.globalAlpha=1;
  for(let q of Q){x.fillStyle=q.color;for(let p of q.pts){if(planes.some(pl=>planeSide(pl,p)>0))continue;let [sx,sy]=sxy(p);x.fillRect(sx-1.25,sy-1.25,2.5,2.5)}}}
}
Object.assign(MetalBladeRenderer.prototype,Spin);
// The metal view when TBRender can start, else the basic WebGL or 2D renderer. ?render=basic forces the basic one.
function createBladeRenderer(canvas){
 let basic=/[?&]render=basic(&|$)/.test(root.location?root.location.search:'');
 if(!basic&&root.TBRender){let R=null;try{R=root.TBRender.create(canvas,{antialias:true})}catch(e){R=null}if(R)return new MetalBladeRenderer(canvas,R)}
 return new BladeRenderer(canvas);
}
root.MetalMesh=MetalMesh;root.MetalParts={patch,bladePatches,wallPatches,soupPatch};root.MetalClip={planes:clipPlanes,polyline:clipPolyline};root.MetalBladeRenderer=MetalBladeRenderer;root.createBladeRenderer=createBladeRenderer;
})(window);
