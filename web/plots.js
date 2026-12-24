(function(root){'use strict';
const NONE={};
class Plot {
 constructor(canvas,options={}){
  this.canvas=canvas;canvas.tbPlot=this;this.ctx=canvas.getContext('2d');this.options=options;this.series=[];this.zoomed=false;this.dragMode='free';this.handles=[];this.drag=null;
  canvas.addEventListener('pointerdown',e=>{
   let p=this.local(e),h=this.nearest(p,10);
   if(e.button===0&&h&&options.start){canvas.setPointerCapture(e.pointerId);this.drag={handle:h,start:p};options.start(h)}
   else if(e.button===2||e.shiftKey){canvas.setPointerCapture(e.pointerId);this.drag={pan:true,start:p,bounds:[...this.bounds],moved:false}}
  });
  canvas.addEventListener('pointermove',e=>{
   let p=this.local(e),d=this.drag;
   if(!d){let h=this.handles.find(h=>Math.hypot(h.px-p[0],h.py-p[1])<9);canvas.style.cursor=h?'crosshair':'default';
    // Hover readout: the plot shows the coordinates under the cursor, or the exact location of the point under it.
    if(this.opts?.readout&&this.bounds){this.hover={v:this.inverse(...p),h:this.nearest(p,9)};if(!this.hoverFrame)this.hoverFrame=requestAnimationFrame(()=>{this.hoverFrame=0;this.redraw()})}return}
   if(d.pan){let dx=(this.opts?.flipX?-1:1)*(p[0]-d.start[0]),dy=(this.opts?.flipY?-1:1)*(p[1]-d.start[1]),b=d.bounds;this.bounds=[b[0]-dx/this.plotW*(b[1]-b[0]),b[1]-dx/this.plotW*(b[1]-b[0]),b[2]+dy/this.plotH*(b[3]-b[2]),b[3]+dy/this.plotH*(b[3]-b[2])];d.moved=Math.abs(dx)+Math.abs(dy)>3;this.zoomed=true;this.redraw()}
   else if(options.move){let v=this.inverse(...p);if(this.dragMode==='horizontal')v[1]=d.handle.y;if(this.dragMode==='vertical')v[0]=d.handle.x;options.move(d.handle,v)}
  });
  canvas.addEventListener('pointerup',e=>{let d=this.drag;this.drag=null;if(d&&!d.pan&&options.end)options.end();if(d&&d.pan)this.suppressContext=d.moved});
  canvas.addEventListener('pointerleave',()=>{if(this.hover){this.hover=null;this.redraw()}});
  canvas.addEventListener('pointercancel',()=>{this.drag=null;if(options.cancel)options.cancel()});
  canvas.addEventListener('wheel',e=>{
   e.preventDefault();if(!this.bounds)return;let xy=this.inverseScaled(...this.local(e)),f=Math.exp(e.deltaY*.001),b=this.bounds;this.bounds=[xy[0]+(b[0]-xy[0])*f,xy[0]+(b[1]-xy[0])*f,xy[1]+(b[2]-xy[1])*f,xy[1]+(b[3]-xy[1])*f];this.zoomed=true;this.redraw();
  },{passive:false});
  canvas.addEventListener('dblclick',e=>{if(options.dblclick&&this.bounds&&options.dblclick(this.inverse(...this.local(e)),this.local(e)))return;this.fit()});
  canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(!this.suppressContext&&options.context)options.context(e);this.suppressContext=false});
  new ResizeObserver(()=>this.redraw()).observe(canvas);
 }
 // Closest handle within r px (handles of near points may overlap).
 nearest(p,r){let best=null,bd=r;for(let h of this.handles){let q=Math.hypot(h.px-p[0],h.py-p[1]);if(q<bd){bd=q;best=h}}return best}
 local(e){let b=this.canvas.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top]}
 // Axis scales: opts.logX / logY plot log10 of the value (values <= 0 are not drawn); opts.flipX / flipY reverse an axis.
 // The bounds hold scaled values; point() takes data values and inverse() returns data values.
 point(x,y){let b=this.bounds,o=this.opts||NONE;if(o.logX)x=x>0?Math.log10(x):NaN;if(o.logY)y=y>0?Math.log10(y):NaN;let fx=(x-b[0])/(b[1]-b[0]),fy=(b[3]-y)/(b[3]-b[2]);if(o.flipX)fx=1-fx;if(o.flipY)fy=1-fy;return[this.left+fx*this.plotW,this.top+fy*this.plotH]}
 inverseScaled(x,y){let b=this.bounds,o=this.opts||NONE,fx=(x-this.left)/this.plotW,fy=(y-this.top)/this.plotH;if(o.flipX)fx=1-fx;if(o.flipY)fy=1-fy;return[b[0]+fx*(b[1]-b[0]),b[3]-fy*(b[3]-b[2])]}
 inverse(x,y){let o=this.opts||NONE,v=this.inverseScaled(x,y);return[o.logX?10**v[0]:v[0],o.logY?10**v[1]:v[1]]}
 // The points that redraw() draws, in data values: finite, and positive on a log axis. Unnamed series get a number.
 exportRows(){let o=this.opts||NONE;return this.series.flatMap((s,k)=>s.data.filter(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&(!o.logX||x>0)&&(!o.logY||y>0)).map(([x,y])=>({series:s.label||'series '+(k+1),x,y})))}
 fit(){this.zoomed=false;this.redraw()}
 set(series,opts={}){this.series=series;this.opts=opts;this.redraw()}
 redraw(){
  let T=window.TBTheme,tk=T.tokens();let c=this.canvas,ctx=this.ctx,w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;let dpr=Math.min(devicePixelRatio||1,2);if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle=this.opts?.background||tk.plot;ctx.fillRect(0,0,w,h);this.left=52;this.top=24;this.plotW=Math.max(30,w-76);this.plotH=Math.max(30,h-61);
  // Legend layout first: entries wrap to more rows when the canvas is narrow, and the plot moves down by the extra rows.
  ctx.font='10px Arial,Helvetica';let lx0=Math.max(this.left+4,ctx.measureText(this.opts?.ylabel||'').width+28),lx=lx0,ly=10,legend=[];
  for(let s of this.series.filter(s=>s.label)){let lw=20+ctx.measureText(s.label).width;if(lx>lx0&&lx+lw>w-6){lx=lx0;ly+=14}legend.push({s,label:s.label,x:lx,y:ly,w:lw});lx+=lw+14}
  let extra=Math.max(0,ly-10);this.top+=extra;this.plotH=Math.max(30,h-61-extra);this.legend=legend.map(({label,x,y,w})=>({label,x,y,w}));c.tbPlot=this;
  if(!this.series.length)return;
  let o=this.opts||NONE;
  if((!this.zoomed&&!this.drag)||!this.bounds){let pts=this.series.flatMap(s=>s.data);if(o.logX||o.logY)pts=pts.map(([x,y])=>[o.logX?(x>0?Math.log10(x):NaN):x,o.logY?(y>0?Math.log10(y):NaN):y]);pts=pts.filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));if(!pts.length)return;let xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),a=Math.min(...xs),b=Math.max(...xs),d=Math.min(...ys),e=Math.max(...ys),dx=b-a||1,dy=e-d||1;this.bounds=[a-.055*dx,b+.055*dx,d-.13*dy,e+.13*dy];if(this.opts?.equal){let sx=(this.bounds[1]-this.bounds[0])/this.plotW,sy=(this.bounds[3]-this.bounds[2])/this.plotH,sc=Math.max(sx,sy),mx=(a+b)/2,my=(d+e)/2;this.bounds=[mx-sc*this.plotW/2,mx+sc*this.plotW/2,my-sc*this.plotH/2,my+sc*this.plotH/2]}}
  let b=this.bounds;ctx.font='10px Arial,Helvetica';ctx.lineWidth=.7;ctx.textBaseline='middle';
  const format=x=>Math.abs(x)>=1000?x.toFixed(0):Math.abs(x)>=10?x.toFixed(1):Math.abs(x)>=1?x.toFixed(2):x.toFixed(3),tick=(v,log)=>log?String(Number((10**v).toPrecision(3))):format(v);
  for(let i=0;i<=5;i++){let x=this.left+this.plotW*i/5,y=this.top+this.plotH*i/5;ctx.strokeStyle=tk.grid;ctx.beginPath();ctx.moveTo(x,this.top);ctx.lineTo(x,this.top+this.plotH);ctx.moveTo(this.left,y);ctx.lineTo(this.left+this.plotW,y);ctx.stroke();ctx.fillStyle=tk.muted;ctx.textAlign='center';ctx.fillText(tick(b[0]+(b[1]-b[0])*(o.flipX?5-i:i)/5,o.logX),x,this.top+this.plotH+12);ctx.textAlign='right';ctx.fillText(tick(b[3]-(b[3]-b[2])*(o.flipY?5-i:i)/5,o.logY),this.left-6,y)}
  ctx.strokeStyle=tk.border;ctx.strokeRect(this.left,this.top,this.plotW,this.plotH);ctx.fillStyle=tk.ink;ctx.textAlign='center';ctx.fillText(this.opts?.xlabel||'',this.left+this.plotW/2,h-6);ctx.textAlign='left';ctx.fillText(this.opts?.ylabel||'',8,10);
  this.handles=[];ctx.save();ctx.beginPath();ctx.rect(this.left-5,this.top-5,this.plotW+10,this.plotH+10);ctx.clip();
  // A point that cannot be drawn (not finite, or <= 0 on a log axis) breaks the line.
  for(let s of this.series){if(!s.data.length)continue;ctx.beginPath();let pen=false;s.data.forEach(p=>{let q=this.point(...p);if(!Number.isFinite(q[0])||!Number.isFinite(q[1])){pen=false;return}pen?ctx.lineTo(...q):ctx.moveTo(...q);pen=true});ctx.strokeStyle=T.color(s.color||'s1');ctx.lineWidth=s.width||1.7;ctx.setLineDash(s.dash||[]);if(s.fill){ctx.closePath();ctx.fillStyle=T.color(s.fill);ctx.globalAlpha=s.fillAlpha??1;ctx.fill();ctx.globalAlpha=1}if(s.line!==false)ctx.stroke();ctx.setLineDash([]);
   if(s.points)for(let i=0;i<s.data.length;i++){let p=s.data[i],q=this.point(...p);if(!Number.isFinite(q[0])||!Number.isFinite(q[1]))continue;ctx.fillStyle=tk.handle;ctx.strokeStyle=T.color(s.color||'s1');ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(q[0],q[1],s.radius||3.5,0,2*Math.PI);ctx.fill();ctx.stroke();if(s.handles?.[i])this.handles.push({...s.handles[i],x:p[0],y:p[1],px:q[0],py:q[1]})}
  }
  if(this.opts?.custom)this.opts.custom(ctx,this);ctx.restore();
  this.readoutText='';if(this.opts?.readout&&this.hover){let t=this.opts.readout(this.hover.v,this.hover.h);if(t){this.readoutText=t;ctx.font='11px Arial,Helvetica';let tw=ctx.measureText(t).width+12,x=this.left+this.plotW-tw-4,y=this.top+this.plotH-22;ctx.fillStyle=tk.plot;ctx.fillRect(x,y,tw,18);ctx.strokeStyle=tk.border;ctx.lineWidth=1;ctx.strokeRect(x,y,tw,18);ctx.fillStyle=tk.ink;ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(t,x+6,y+9)}}
  // Legend: a short line sample (with the series dash) and the label in text colour, so the series do not rely on colour alone.
  ctx.font='10px Arial,Helvetica';ctx.textAlign='left';for(let {s,x,y} of legend){ctx.strokeStyle=T.color(s.color||'s1');ctx.lineWidth=Math.min(2.2,s.width||1.7);ctx.setLineDash(s.dash||[]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+16,y);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=tk.ink;ctx.fillText(s.label,x+20,y)}
 }
}
root.TBPlot=Plot;
})(window);
