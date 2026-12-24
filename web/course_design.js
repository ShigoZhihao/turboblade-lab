/* The pump that the course designs: from flow rate, head and speed to a complete design of this tool, in one pass of simple 1-D rules.
   Chapters 1 to 4, 6, 7, 9 and 10 use it, so the reader meets the same machine and the same numbers again.
   The rules are first estimates for a radial pump with water and no swirl at the inlet. They are not a proof of performance. SI units; angles in degrees.
   Signs as in the tool: beta from the meridional direction, positive toward +theta, so a pump blade that leans backward has a negative beta. */
(function(root){'use strict';
const C=root.TBCourse,L=C.lib,{G,PRESETS,TAU,RAD,DEG,lerp,clamp}=L,g=9.80665,NU=.35;
// Ranges of the specific speed n_q, read from a chart (about 15 % uncertain): [from, to].
const RANGE={radial:[10,65],mixed:[65,140],axial:[140,340],pelton:[0,15],francis:[15,130],propeller:[185,330]};
const START={Q:.02,H:12,n:1450,eta:.8,psi:.5,phi2:.1,eye:1,Z:6,inc:2,tmax:4,slip:true,bulge:0};
// Specific speed in the metric form n sqrt(Q) / H^0.75, with rpm, m3/s and m.
const nq=(Q,H,n)=>n*Math.sqrt(Q)/H**.75;
// Eye radius with the smallest relative speed at the shroud: minimum of (omega r)^2 + (Q / (pi r^2 k))^2, k = 1 - (hub / shroud)^2.
const bestEye=(Q,n,nu=NU)=>{const w=TAU*n/60,k=1-nu*nu;return(2*Q*Q/(Math.PI**2*k*k*w*w))**(1/6)};
// Wiesner's slip: the flow leaves the blades with Cu2 = U2 (1 - slip) + Cm2 tan(beta2), slip = sqrt(cos beta2) / Z^0.7.
const slip=(beta2,Z)=>Math.sqrt(Math.cos(beta2*RAD))/Z**.7;
function pump(o={}){
 const p=Object.assign({},START,o),w=TAU*p.n/60,gH=g*p.H,U2=Math.sqrt(gH/p.psi),r2=U2/w,r1s=bestEye(p.Q,p.n)*p.eye,r1h=NU*r1s,A1=Math.PI*(r1s*r1s-r1h*r1h),Cm2=p.phi2*U2,Cu2=gH/(p.eta*U2);
 const t1=.35*p.tmax/1000,t2=.35*p.tmax/1000,spans=[0,.5,1],radii=spans.map(v=>lerp(r1h,r1s,v));
 let b1=radii.map(()=>-45),b2=-60,open1=1,open2=1,Cm1=0;
 // The blade angles need the open area, and the open area needs the blade angles: repeat until both agree.
 for(let k=0;k<60;k++){
  open1=clamp(1-p.Z*t1/(TAU*radii[1]*Math.cos(b1[1]*RAD)),.3,1);open2=clamp(1-p.Z*t2/(TAU*r2*Math.cos(b2*RAD)),.3,1);
  Cm1=p.Q/(A1*open1);b1=radii.map(r=>-(Math.atan(w*r/Cm1)*DEG-p.inc));
  b2=lerp(b2,clamp(Math.atan((Cu2-U2*(1-(p.slip?slip(b2,p.Z):0)))/Cm2)*DEG,-80,80),.6);
 }
 const width=p.Q/(TAU*r2*Cm2*open2),le=radii.map((r,i)=>tri(w*r,Cm1,0,b1[i])),te=tri(U2,Cm2,Cu2,b2);
 return{in:p,nq:nq(p.Q,p.H,p.n),omega:w,U2,r2,r1s,r1h,A1,b2:width,Cm1,Cm2,Cu2,open:[open1,open2],slip:p.slip?slip(b2,p.Z):0,beta1:b1,beta2:b2,le,te,slowdown:te.W/le[2].W,work:U2*Cu2,power:1000*p.Q*U2*Cu2,design:()=>design(p,{r2,r1s,r1h,width,b1,b2,open1,open2})};
}
// One velocity triangle: speeds in m/s, flow angle beta and metal angle in degrees.
const tri=(U,Cm,Cu,metal)=>({U,Cm,Cu,Wu:Cu-U,C:Math.hypot(Cu,Cm),W:Math.hypot(Cu-U,Cm),alpha:Math.atan2(Cu,Cm)*DEG,beta:Math.atan2(Cu-U,Cm)*DEG,metal});
// The same machine as a design of the tool, in mm. It passes BladeGeometry.validate or throws.
function design(p,q){
 const d=G.clone(G.normalize(PRESETS.radial_pump)),mm=1000,h=q.r1h*mm,s=q.r1s*mm,R=q.r2*mm,b=q.width*mm,zs=.95*s,zh=zs+b;
 d.name='Course pump';d.blade_count=p.Z;
 d.hub=[[0,h],[.45*zh,h],[zh,lerp(h,R,.48)],[zh,R]];d.shroud=[[0,s],[.26*zs,s],[zs,lerp(s,R,.25)],[zs,R]];
 d.beta=q.b1.map(a=>d.stations.map(u=>clamp(lerp(a,q.b2,u)+p.bulge*4*u*(1-u),-80,80)));
 d.thickness=[1.1,1,.85].map(k=>[.35,.9,1,.7,.35].map(x=>Math.max(.02,k*x*p.tmax)));
 Object.assign(d.design_point,{enabled:true,example_only:true,flow_m3s:p.Q,speed_rpm:p.n,head_m:p.H,eta_h:p.eta,closure:'pump_inlet_swirl',open_area_fraction:[clamp(q.open1,.1,1),clamp(q.open2,.1,1)]});
 G.validate(d);return d;
}
// Solidity of the middle sheet: true blade length along the centre line (mm), divided by the distance between two blades at mid length.
const solidity=d=>{const q=L.rowAt(d,.5);let len=0;for(let i=1;i<q.mer.length;i++)len+=Math.hypot(q.m[i]-q.m[i-1],(q.mer[i][1]+q.mer[i-1][1])/2*(q.theta[i]-q.theta[i-1]));
 const s=TAU*q.mer[Math.floor(q.mer.length/2)][1]/d.blade_count;return{L:len,s,sigma:len/s}};
Object.assign(L,{D:{START,RANGE,NU,g,nq,bestEye,slip,pump,tri,solidity}});
if(typeof module!=='undefined')module.exports=L.D;
})(typeof window!=='undefined'?window:globalThis);
